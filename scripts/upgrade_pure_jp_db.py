# -*- coding: utf-8 -*-
"""
Upgrades data/kotobamm.db to a 100% Pure Japanese-to-Japanese (日本語ウィクショナリー 国語辞典)
+ Direct Japanese-to-Myanmar architecture:
  - Extracts up to 8 JP-JP definitions & up to 8 native JP example sentences per word
    from data/raw/ja-extract.jsonl.gz (Japanese Wiktionary)
  - Removes ALL English-bridged (eng_myan.db / JMdict English) glosses so zero inaccurate
    English-pivot translations remain
  - Keeps ONLY pure direct JP->MM curated meanings (curated_mm_data.py) and native JP-MM
    TALPCo parallel sentences
  - Rebuilds FTS5 & regenerates compact standalone mobile JSON bundles
"""

import gzip
import json
import os
import re
import sqlite3
import sys
import time

sys.stdout.reconfigure(encoding="utf-8")

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(BASE_DIR, "scripts"))
from curated_mm_data import CURATED_WORDS  # noqa: E402

DB_PATH = os.path.join(BASE_DIR, "data", "kotobamm.db")
JA_WIKT_PATH = os.path.join(BASE_DIR, "data", "raw", "ja-extract.jsonl.gz")

REF_ONLY_RE = re.compile(r"^(?:→|⇒|＝|=|参照|類義語|対義語|同義語|「.+」の(?:別表記|異体字|古形|略))")


def clean_jp_text(txt: str) -> str:
    txt = re.sub(r"\s+", " ", (txt or "")).strip()
    txt = re.sub(r"\[\d+\]", "", txt).strip()
    return txt


def load_jawiktionary():
    print(f"[1/4] Parsing Japanese Wiktionary (日本語ウィクショナリー): {JA_WIKT_PATH}")
    t0 = time.time()
    defs_map: dict[str, list[str]] = {}
    ex_map: dict[str, list[str]] = {}

    with gzip.open(JA_WIKT_PATH, "rt", encoding="utf-8") as f:
        for line in f:
            try:
                obj = json.loads(line)
            except Exception:
                continue
            if obj.get("lang_code") != "ja":
                continue
            w = (obj.get("word") or "").strip()
            if not w:
                continue

            d_list = defs_map.setdefault(w, [])
            e_list = ex_map.setdefault(w, [])

            for s in obj.get("senses") or []:
                for g in s.get("glosses") or []:
                    g_clean = clean_jp_text(g)
                    if (
                        len(g_clean) >= 3
                        and len(g_clean) <= 220
                        and not REF_ONLY_RE.match(g_clean)
                        and g_clean not in d_list
                        and len(d_list) < 8
                    ):
                        d_list.append(g_clean)
                for ex in s.get("examples") or []:
                    ex_txt = clean_jp_text(ex.get("text") or "")
                    if (
                        8 <= len(ex_txt) <= 110
                        and "http" not in ex_txt
                        and ex_txt not in e_list
                        and len(e_list) < 8
                    ):
                        e_list.append(ex_txt)

    print(
        f"  Loaded {len(defs_map):,} JP-JP headwords & {sum(len(v) for v in ex_map.values()):,} native Wiktionary examples in {time.time()-t0:.1f}s"
    )
    return defs_map, ex_map


def upgrade_db():
    t_start = time.time()
    defs_map, ex_map = load_jawiktionary()

    conn = sqlite3.connect(DB_PATH)
    conn.execute("PRAGMA journal_mode = WAL")
    conn.execute("PRAGMA synchronous = NORMAL")

    # Ensure def_jp column exists
    cols = [r[1] for r in conn.execute("PRAGMA table_info(words)").fetchall()]
    if "def_jp" not in cols:
        conn.execute("ALTER TABLE words ADD COLUMN def_jp TEXT DEFAULT ''")

    print("[2/4] Updating words table (pure JP-JP definitions + curated direct JP-MM only)...")
    rows = conn.execute(
        "SELECT id, kanji_primary, kana_primary, data_json FROM words"
    ).fetchall()

    updates = []
    jp_def_hits = 0
    wikt_ex_hits = 0
    curated_hits = 0

    for wid, kanji, kana, dj in rows:
        parsed = json.loads(dj)
        k_forms = parsed.get("kanji") or [kanji]
        r_forms = parsed.get("kana") or [kana]

        # Collect JP-JP definitions & native Wiktionary examples across headword & kana forms
        defs_jp: list[str] = []
        wikt_ex: list[str] = []
        for form in [kanji, *k_forms, kana, *r_forms]:
            if not form:
                continue
            for d in defs_map.get(form, ()):
                if d not in defs_jp and len(defs_jp) < 8:
                    defs_jp.append(d)
            for ex in ex_map.get(form, ()):
                if ex not in wikt_ex and len(wikt_ex) < 8:
                    wikt_ex.append(ex)
            if len(defs_jp) >= 8 and len(wikt_ex) >= 6:
                break

        if not defs_jp and parsed.get("defsJp"):
            defs_jp = [clean_jp_text(x) for x in parsed["defsJp"] if clean_jp_text(x)][:8]

        if defs_jp:
            jp_def_hits += 1
        if wikt_ex:
            wikt_ex_hits += 1

        # Keep ONLY hand-verified direct JP->MM from CURATED_WORDS (ZERO eng_myan.db!)
        cur = CURATED_WORDS.get(kanji) or CURATED_WORDS.get(kana)
        summary_mm = ""
        if cur:
            curated_hits += 1
            summary_mm = "၊ ".join(cur["mm"])

        # Clean senses: keep POS & Japanese Tatoeba sentences only (strip English & eng_myan.db)
        new_senses = []
        for idx, s in enumerate(parsed.get("senses") or []):
            clean_ex = []
            for ex in s.get("examples") or []:
                jp_txt = clean_jp_text(ex.get("jp") or "")
                if jp_txt:
                    clean_ex.append({"jp": jp_txt, "mm": ""})
            new_senses.append({
                "pos": s.get("pos") or [],
                "posMm": s.get("posMm") or [],
                "misc": s.get("misc") or [],
                "glossEn": [],
                "glossMm": cur["mm"] if (cur and idx == 0) else [],
                "usageMm": cur.get("usage", "") if (cur and idx == 0) else "",
                "examples": clean_ex,
            })

        parsed["defsJp"] = defs_jp
        parsed["wiktExamples"] = wikt_ex
        parsed["senses"] = new_senses

        def_jp_preview = defs_jp[0] if defs_jp else ""
        updates.append((summary_mm, "", def_jp_preview, json.dumps(parsed, ensure_ascii=False), wid))

    conn.executemany(
        "UPDATE words SET summary_mm = ?, summary_en = ?, def_jp = ?, data_json = ? WHERE id = ?",
        updates,
    )

    print(
        f"  Updated {len(updates):,} words: {jp_def_hits:,} with JP-JP defs, {wikt_ex_hits:,} with native Wiktionary examples, {curated_hits:,} curated direct JP-MM"
    )

    # Clear English & English-bridged Kanji glosses and stale AI cache
    print("[3/4] Clearing English-bridged Kanji glosses, stale AI cache, and rebuilding FTS5...")
    conn.execute("UPDATE kanji SET meanings_en = '[]', meanings_mm = '[]'")
    conn.execute("UPDATE sentences SET en = ''")
    conn.execute("DELETE FROM ai_cache")

    conn.execute("DELETE FROM words_fts")
    conn.execute(
        """
        INSERT INTO words_fts (word_id, kanji_forms, kana_forms, romaji, gloss_mm, gloss_en)
        SELECT id, kanji_primary, kana_primary, romaji, summary_mm, def_jp
        FROM words
        """
    )
    conn.commit()
    conn.close()

    print("[4/4] Exporting refreshed Pure JP-JP mobile standalone JSON bundles...")
    import export_mobile_bundle  # noqa: E402
    export_mobile_bundle.export_bundle()
    print(f"\nALL DONE in {time.time()-t_start:.1f}s!")


if __name__ == "__main__":
    upgrade_db()
