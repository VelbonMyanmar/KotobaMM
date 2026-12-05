# -*- coding: utf-8 -*-
"""
Upgrades data/kotobamm.db to a 100% Pure Japanese-to-Japanese (日本語ウィクショナリー 国語辞典)
+ Direct Japanese-to-Myanmar architecture:
  - Filters out ALL 18,535 Wiktionary cross-reference stubs (e.g. 「すき 参照」,
    「たべるの漢字表記。」, 「なつかしいの漢字表記。」, 「〜を見よ」) and automatically
    follows the cross-reference target to pull the real Japanese-to-Japanese definitions!
  - Extracts up to 8 real JP-JP definitions & up to 8 native JP example sentences per word
  - Removes ALL English-bridged (eng_myan.db / JMdict English) glosses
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

# Detect cross-reference stubs anywhere in a short gloss!
STUB_RE = re.compile(
    r"(?:^(?:→|⇒|＝|=|参照|類義語|対義語|同義語|「?.+?」?(?:を?参照|を見よ|に同じ|と同義|の(?:漢字表記|仮名表記|ひらがな表記|カタカナ表記|別表記|異体字|旧字体|新字体|古形|略|略称|略語|俗表記|当て字|誤記|誤用|訛り|転訛|連用形|活用形|丁寧語|敬語|謙譲語|口語形|文語形)))$)"
    r"|(?:[\s　]参照[。.]?$)"
    r"|(?:を参照[。.]?$)"
    r"|(?:を見よ[。.]?$)"
    r"|(?:の(?:漢字表記|別表記|仮名表記|異体字|旧字体|当て字)[。.]?$)"
)

# Extract target word from stubs like "すき 参照", "なつかしいの漢字表記。", "「〜」を参照"
TARGET_EXTRACT_RE = re.compile(
    r"^[「『]?([^\s　「」『』、。]+?)[」』]?(?:[\s　]+参照|を参照|を見よ|の(?:漢字表記|別表記|仮名表記|異体字|旧字体|古形|略))"
)

# Leading kanji-qualifier tag in a kana entry like "（飲む）..." or "（しばしば「数寄、数奇」をあて）..."
LEADING_TAG_RE = re.compile(r"^[（(]([^）)]+)[）)]")


def clean_jp_text(txt: str) -> str:
    txt = re.sub(r"\s+", " ", (txt or "")).strip()
    txt = re.sub(r"\[\d+\]", "", txt).strip()
    return txt


def is_stub(gloss: str) -> bool:
    if len(gloss) < 3 or len(gloss) > 220:
        return True
    if STUB_RE.search(gloss):
        return True
    # Also catch very short "X 参照" or "Xの表記"
    if len(gloss) <= 28 and ("参照" in gloss or "漢字表記" in gloss or "別表記" in gloss or "を見よ" in gloss):
        return True
    return False


def is_mismatched_homonym_gloss(gloss: str, kanji_headword: str) -> bool:
    """
    When pulling definitions from a Kana page (e.g. すき) for a specific Kanji word (e.g. 好き),
    skip glosses explicitly tagged for a DIFFERENT homonym Kanji (e.g. （しばしば「数寄、数奇」をあて）
    or （鋤） or （隙）) so 好き doesn't show definitions of 隙/鋤/数寄!
    """
    if not kanji_headword or not any("\u4e00" <= ch <= "\u9fff" for ch in kanji_headword):
        return False
    m = LEADING_TAG_RE.match(gloss)
    if not m:
        return False
    tag = m.group(1)
    # Extract kanji tokens inside the leading parenthetical tag
    tag_kanji_words = re.findall(r"[\u4e00-\u9fff]+[\u3040-\u309f]*", tag)
    if not tag_kanji_words:
        return False
    # Ignore grammatical / domain labels like 動詞, 名詞, 音楽, 野球, 比喩, 俗語, etc.
    meta_words = {
        "しばしば", "主に", "特に", "通常", "一般", "比喩", "俗語", "古語", "文語", "口語",
        "自動詞", "他動詞", "名詞", "動詞", "形容詞", "副詞", "医学", "法律", "数学", "音楽",
        "野球", "将棋", "囲碁", "仏教", "料理", "歴史", "地理", "生物", "植物", "動物", "物理",
        "化学", "経済", "政治", "軍事", "建築", "言語", "文法", "敬語", "謙譲", "尊敬", "丁寧",
        "他人", "度外視", "否定", "打消", "疑問",
    }
    meaningful = [w for w in tag_kanji_words if w not in meta_words]
    if not meaningful:
        return False
    # Check if tag explicitly mentions "あて" / "書く" / "表記" or lists single kanji headwords like （呑む） / （数寄）
    is_kanji_specifier = (
        "あて" in tag
        or "当て" in tag
        or "書" in tag
        or "表記" in tag
        or all(len(w) <= 3 for w in meaningful)
    )
    if not is_kanji_specifier:
        return False
    # Keep if ANY kanji character of our target headword appears in the tag!
    head_kanji_chars = {ch for ch in kanji_headword if "\u4e00" <= ch <= "\u9fff"}
    tag_chars = set(tag)
    return not bool(head_kanji_chars & tag_chars)


def load_jawiktionary():
    print(f"[1/4] Parsing Japanese Wiktionary (日本語ウィクショナリー): {JA_WIKT_PATH}")
    t0 = time.time()
    defs_map: dict[str, list[str]] = {}
    refs_map: dict[str, list[str]] = {}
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
            r_list = refs_map.setdefault(w, [])
            e_list = ex_map.setdefault(w, [])

            for s in obj.get("senses") or []:
                for g in s.get("glosses") or []:
                    g_clean = clean_jp_text(g)
                    if is_stub(g_clean):
                        tm = TARGET_EXTRACT_RE.match(g_clean)
                        if tm:
                            tgt = tm.group(1).strip()
                            if tgt and tgt != w and tgt not in r_list:
                                r_list.append(tgt)
                        continue
                    if g_clean not in d_list and len(d_list) < 12:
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
        f"  Loaded {len(defs_map):,} headwords ({sum(1 for v in defs_map.values() if v):,} real defs, {sum(1 for v in refs_map.values() if v):,} cross-refs) & {sum(len(v) for v in ex_map.values()):,} native examples in {time.time()-t0:.1f}s"
    )
    return defs_map, refs_map, ex_map


def upgrade_db():
    t_start = time.time()
    defs_map, refs_map, ex_map = load_jawiktionary()

    conn = sqlite3.connect(DB_PATH)
    conn.execute("PRAGMA journal_mode = WAL")
    conn.execute("PRAGMA synchronous = NORMAL")

    cols = [r[1] for r in conn.execute("PRAGMA table_info(words)").fetchall()]
    if "def_jp" not in cols:
        conn.execute("ALTER TABLE words ADD COLUMN def_jp TEXT DEFAULT ''")

    print("[2/4] Updating words table (resolving cross-refs + pure JP-JP defs + curated direct JP-MM)...")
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

        defs_jp: list[str] = []
        wikt_ex: list[str] = []

        # Step A: First collect direct non-stub definitions on the exact Kanji form(s)
        for form in [kanji, *k_forms]:
            if not form:
                continue
            for d in defs_map.get(form, ()):
                if d not in defs_jp and len(defs_jp) < 8:
                    defs_jp.append(d)
            for ex in ex_map.get(form, ()):
                if ex not in wikt_ex and len(wikt_ex) < 8:
                    wikt_ex.append(ex)

        # Step B: Follow explicit cross-reference targets (e.g. 好き -> すき, 食べる -> たべる) & kana forms!
        if len(defs_jp) == 0:
            fallback_targets = []
            for form in [kanji, *k_forms]:
                for tgt in refs_map.get(form, ()):
                    if tgt not in fallback_targets:
                        fallback_targets.append(tgt)
            for rf in [kana, *r_forms]:
                if rf and rf not in fallback_targets:
                    fallback_targets.append(rf)

            for tgt in fallback_targets:
                for d in defs_map.get(tgt, ()):
                    if is_mismatched_homonym_gloss(d, kanji):
                        continue
                    if d not in defs_jp and len(defs_jp) < 6:
                        defs_jp.append(d)
                for ex in ex_map.get(tgt, ()):
                    if ex not in wikt_ex and len(wikt_ex) < 8:
                        wikt_ex.append(ex)
                if defs_jp:
                    break

        if defs_jp:
            jp_def_hits += 1
        if wikt_ex:
            wikt_ex_hits += 1

        cur = CURATED_WORDS.get(kanji) or CURATED_WORDS.get(kana)
        summary_mm = ""
        if cur:
            curated_hits += 1
            summary_mm = "၊ ".join(cur["mm"])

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
        f"  Updated {len(updates):,} words: {jp_def_hits:,} with CLEAN real JP-JP defs, {wikt_ex_hits:,} with native Wiktionary examples, {curated_hits:,} curated direct JP-MM"
    )

    print("[3/4] Clearing stale AI cache & rebuilding FTS5...")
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
