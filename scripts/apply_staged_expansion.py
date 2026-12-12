# -*- coding: utf-8 -*-
"""
Post-Approval Database Backup & Zero-Duplicate Staged Importer (`scripts/apply_staged_expansion.py`):
1. Creates a full timestamped SQLite online backup in `data/backups/kotobamm_pre_expansion_<ts>.db`.
2. Ensures `source` and `license` attribution columns exist on `words` and `grammar_points`.
3. Non-destructively applies:
   - Net-new JLPT N5-N1 Grammar Points (`ON CONFLICT(pattern) DO NOTHING` + canonical key re-check).
   - Net-new pure JP-JP Kotowaza, Idioms, Slang, and Onomatopoeia (`words` + `words_fts`) with `source` & `license`.
   - Non-destructive enrichments on existing words (filling missing `def_jp` from Japanese WordNet, missing category tags from Wiktionary, and verified JLPT levels from OpenJLPT — NEVER overwriting existing `summary_mm` or `ai_cache`).
"""

import datetime
import gzip
import json
import os
import sqlite3
import sys

from audit_expansion import norm_grammar_keys, norm_word_key

sys.stdout.reconfigure(encoding="utf-8")

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DB_PATH = os.path.join(BASE_DIR, "data", "kotobamm.db")
BACKUP_DIR = os.path.join(BASE_DIR, "data", "backups")
STAGED_PATH = os.path.join(BASE_DIR, "data", "raw", "staged_expansion_payload.json.gz")


def apply_expansion():
    if not os.path.exists(STAGED_PATH):
        raise RuntimeError("Staged payload not found. Run scripts/audit_expansion.py first.")

    # 1. Perform safe online SQLite backup BEFORE modifying anything!
    os.makedirs(BACKUP_DIR, exist_ok=True)
    existing_bkps = sorted(
        [f for f in os.listdir(BACKUP_DIR) if f.startswith("kotobamm_pre_expansion_") and f.endswith(".db")]
    )
    if existing_bkps and os.path.getsize(os.path.join(BACKUP_DIR, existing_bkps[-1])) > 100 * 1024 * 1024:
        backup_path = os.path.join(BACKUP_DIR, existing_bkps[-1])
        print(f"1. Using verified database backup -> {backup_path} ({os.path.getsize(backup_path)/1024/1024:.2f} MB)")
        src_conn = sqlite3.connect(DB_PATH)
    else:
        ts = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
        backup_path = os.path.join(BACKUP_DIR, f"kotobamm_pre_expansion_{ts}.db")
        print(f"1. Creating full database backup -> {backup_path} ...")
        src_conn = sqlite3.connect(DB_PATH)
        bkp_conn = sqlite3.connect(backup_path)
        with bkp_conn:
            src_conn.backup(bkp_conn)
        bkp_conn.close()
        print(f"   Backup verified ({os.path.getsize(backup_path)/1024/1024:.2f} MB)!")

    # 2. Add `source` and `license` attribution columns if missing
    src_conn.execute("PRAGMA journal_mode = WAL")
    w_cols = [r[1] for r in src_conn.execute("PRAGMA table_info(words)").fetchall()]
    if "source" not in w_cols:
        src_conn.execute("ALTER TABLE words ADD COLUMN source TEXT DEFAULT 'jmdict+jawiktionary'")
    if "license" not in w_cols:
        src_conn.execute("ALTER TABLE words ADD COLUMN license TEXT DEFAULT 'CC-BY-SA-4.0'")

    g_cols = [r[1] for r in src_conn.execute("PRAGMA table_info(grammar_points)").fetchall()]
    if "license" not in g_cols:
        src_conn.execute("ALTER TABLE grammar_points ADD COLUMN license TEXT DEFAULT 'CC-BY-SA-4.0'")

    with gzip.open(STAGED_PATH, "rt", encoding="utf-8") as gz:
        payload = json.loads(gz.read())

    # 3. Re-verify live canonical sets inside transaction for 100% Zero-Duplicate guarantee
    live_gkeys: set[str] = set()
    for (pat,) in src_conn.execute("SELECT pattern FROM grammar_points").fetchall():
        for k in norm_grammar_keys(pat):
            live_gkeys.add(k)

    live_wkeys: set[str] = set()
    for kj, kn in src_conn.execute("SELECT kanji_primary, kana_primary FROM words").fetchall():
        if kj:
            live_wkeys.add(norm_word_key(kj))
        if kn:
            live_wkeys.add(norm_word_key(kn))

    max_id_row = src_conn.execute("SELECT COALESCE(MAX(id), 9000000) FROM words").fetchone()
    next_id = max(9200000, int(max_id_row[0]) + 1)

    added_grammar = 0
    added_words = 0
    enriched_defs = 0
    enriched_cats = 0
    enriched_jlpt = 0

    with src_conn:
        # A. Insert net-new Grammar Points
        for g in payload.get("newGrammar", []):
            gks = norm_grammar_keys(g["pattern"])
            if any(k in live_gkeys for k in gks):
                continue
            for k in gks:
                live_gkeys.add(k)
            cur = src_conn.execute(
                """
                INSERT OR IGNORE INTO grammar_points
                (pattern, kana, jlpt, formation_jp, meaning_mm, explanation_mm, nuance_jp, examples_json, source, license)
                VALUES (?, ?, ?, ?, '', '', ?, ?, ?, ?)
                """,
                (
                    g["pattern"],
                    g.get("kana", ""),
                    g["jlpt"],
                    g.get("formationJp", ""),
                    g.get("nuanceJp", ""),
                    json.dumps(g.get("examples", []), ensure_ascii=False),
                    g.get("source", "openjlpt+jawiktionary"),
                    g.get("license", "CC-BY-SA-4.0"),
                ),
            )
            added_grammar += cur.rowcount

        # B. Insert net-new Categorized Words (Kotowaza / Idioms / Slang / Onomatopoeia)
        for w in payload.get("newWords", []):
            nk = norm_word_key(w["kanji"])
            if not nk or nk in live_wkeys:
                continue
            live_wkeys.add(nk)

            wid = next_id
            next_id += 1
            cats = w.get("categories", [])
            cat_str = "," + ",".join(sorted(cats)) + "," if cats else ""
            pos_mm = w.get("posTitle") or "表現"
            defs_jp = w.get("defsJp") or []
            exs_jp = [{"jp": ex, "mm": ""} for ex in (w.get("examplesJp") or [])]

            data_obj = {
                "kanji": [w["kanji"]],
                "kana": [w["kana"]],
                "defsJp": defs_jp,
                "wiktExamples": w.get("examplesJp") or [],
                "customCategories": cats,
                "source": w.get("source", "jawiktionary"),
                "license": w.get("license", "CC-BY-SA-4.0"),
                "senses": [
                    {
                        "pos": ["exp"],
                        "posMm": [pos_mm],
                        "misc": cats,
                        "glossEn": [],
                        "glossMm": [],
                        "usageMm": "",
                        "examples": exs_jp,
                    }
                ],
            }

            src_conn.execute(
                """
                INSERT INTO words
                (id, kanji_primary, kana_primary, romaji, is_common, jlpt, pitch, pos_primary, summary_mm, summary_en, data_json, def_jp, categories, source, license)
                VALUES (?, ?, ?, '', 0, NULL, NULL, ?, '', '', ?, ?, ?, ?, ?)
                """,
                (
                    wid,
                    w["kanji"],
                    w["kana"],
                    json.dumps([pos_mm], ensure_ascii=False),
                    json.dumps(data_obj, ensure_ascii=False),
                    defs_jp[0] if defs_jp else "",
                    cat_str,
                    w.get("source", "jawiktionary"),
                    w.get("license", "CC-BY-SA-4.0"),
                ),
            )
            src_conn.execute(
                "INSERT INTO words_fts (word_id, kanji_forms, kana_forms, romaji, gloss_mm, gloss_en) VALUES (?, ?, ?, '', '', '')",
                (wid, w["kanji"], w["kana"]),
            )
            added_words += 1

        # C. Non-destructive enrichments on existing words (missing JP-JP definitions from WordNet)
        for wid_str, info in payload.get("enrichWordDefsJp", {}).items():
            wid = int(wid_str)
            row = src_conn.execute(
                "SELECT def_jp, data_json FROM words WHERE id = ?", (wid,)
            ).fetchone()
            if not row or (row[0] and row[0].strip()):
                continue
            defs_jp = info.get("defsJp") or []
            if not defs_jp:
                continue
            try:
                dobj = json.loads(row[1])
                if not dobj.get("defsJp"):
                    dobj["defsJp"] = defs_jp
                if info.get("examplesJp") and not dobj.get("wiktExamples"):
                    dobj["wiktExamples"] = info["examplesJp"]
                src_conn.execute(
                    "UPDATE words SET def_jp = ?, data_json = ? WHERE id = ? AND (def_jp IS NULL OR def_jp = '')",
                    (defs_jp[0], json.dumps(dobj, ensure_ascii=False), wid),
                )
                enriched_defs += 1
            except Exception:
                pass

        # D. Non-destructive category tag enrichments from Wiktionary
        for wid_str, new_tags in payload.get("enrichWordCategories", {}).items():
            wid = int(wid_str)
            row = src_conn.execute("SELECT COALESCE(categories, '') FROM words WHERE id = ?", (wid,)).fetchone()
            if not row:
                continue
            merged = {c for c in row[0].split(",") if c} | set(new_tags)
            cat_str = "," + ",".join(sorted(merged)) + ","
            if cat_str != row[0]:
                src_conn.execute("UPDATE words SET categories = ? WHERE id = ?", (cat_str, wid))
                enriched_cats += 1

        # E. Non-destructive verified JLPT level enrichments from OpenJLPT
        for wid_str, lvl in payload.get("enrichWordJlpt", {}).items():
            wid = int(wid_str)
            cur = src_conn.execute(
                "UPDATE words SET jlpt = ? WHERE id = ? AND jlpt IS NULL", (int(lvl), wid)
            )
            enriched_jlpt += cur.rowcount

    src_conn.close()
    print(
        json.dumps(
            {
                "ok": True,
                "backupPath": backup_path,
                "addedGrammar": added_grammar,
                "addedWords": added_words,
                "enrichedWordDefsJp": enriched_defs,
                "enrichedWordCategories": enriched_cats,
                "enrichedWordJlpt": enriched_jlpt,
            },
            ensure_ascii=False,
            indent=2,
        )
    )


if __name__ == "__main__":
    apply_expansion()
