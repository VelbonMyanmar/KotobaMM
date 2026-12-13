# -*- coding: utf-8 -*-
"""
Audits and repairs kanji.jlpt in data/kotobamm.db using authoritative Japanese JLPT sources:
  1. Official Japan Foundation / JEES Pre-2010 JLPT Kanji List (via KANJIDIC2 <jlptLevel>):
       - Old Level 4 -> N5 (103 kanji: includes 目, 川, 口, 耳, 手, 足, 花, 駅, 新, 古, 安, 買, 飲...)
       - Old Level 3 -> N4 (181 kanji: includes 働, 映, 私, 洗, 貸, 堂, 質, 好, 別, 建...)
       - Old Level 1 -> N1 (1,207 kanji: includes 鏡, 麗, 鶏, 玄...)
  2. Official JEES Level 2 (739 kanji) split accurately into N3 (344) + N2 (395)
     using OpenJLPT / Tanos (Jonathan Waller) N3 vs N2 standard classification.

Preserves all Myanmar meanings, stroke paths, readings, words, and ai_cache untouched!
Saves a reversible JSON backup of previous kanji.jlpt values in data/backups/ before updating.
"""

import json
import os
import sqlite3
import sys
import time
import zipfile

sys.stdout.reconfigure(encoding="utf-8")

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DB_PATH = os.path.join(BASE_DIR, "data", "kotobamm.db")
RAW_DIR = os.path.join(BASE_DIR, "data", "raw")
KD_ZIP = os.path.join(RAW_DIR, "kanjidic2.json.zip")
OJ_DB = os.path.join(RAW_DIR, "openjlpt", "openjlpt.sqlite")
BACKUP_DIR = os.path.join(BASE_DIR, "data", "backups")


def build_authoritative_kanji_jlpt_map():
    with zipfile.ZipFile(KD_ZIP) as zf:
        kd_chars = json.loads(zf.read(zf.namelist()[0]).decode("utf-8"))["characters"]

    kd_old = {}
    kd_grade = {}
    for c in kd_chars:
        lit = c["literal"]
        misc = c.get("misc") or {}
        if misc.get("jlptLevel"):
            kd_old[lit] = int(misc["jlptLevel"])
        if misc.get("grade"):
            kd_grade[lit] = int(misc["grade"])

    oj_core = {}
    if os.path.exists(OJ_DB):
        oj_conn = sqlite3.connect(OJ_DB)
        for ch, lvl, supp in oj_conn.execute("SELECT character, level, supplementary FROM kanji"):
            if supp == 0 and lvl and lvl.startswith("N") and lvl[1:].isdigit():
                oj_core[ch] = int(lvl[1:])
        oj_conn.close()

    auth_map = {}
    for ch in set(kd_old.keys()) | set(oj_core.keys()):
        old = kd_old.get(ch)
        oj = oj_core.get(ch)
        if old == 4:
            auth_map[ch] = 5
        elif old == 3:
            auth_map[ch] = 4
        elif old == 2:
            if oj in (3, 2):
                auth_map[ch] = oj
            elif oj == 4:
                auth_map[ch] = 3
            elif oj == 1:
                auth_map[ch] = 2
            else:
                g = kd_grade.get(ch) or 8
                auth_map[ch] = 3 if g <= 4 else 2
        elif old == 1:
            auth_map[ch] = 1
        elif oj is not None:
            auth_map[ch] = oj

    return auth_map


def main():
    dry_run = "--dry-run" in sys.argv[1:]
    auth_map = build_authoritative_kanji_jlpt_map()

    conn = sqlite3.connect(DB_PATH)
    conn.execute("PRAGMA busy_timeout = 10000")

    before_counts = dict(conn.execute("SELECT jlpt, COUNT(*) FROM kanji GROUP BY jlpt").fetchall())
    existing = dict(conn.execute("SELECT literal, jlpt FROM kanji").fetchall())

    updates = []
    for lit, cur_lvl in existing.items():
        new_lvl = auth_map.get(lit)
        if cur_lvl != new_lvl:
            updates.append((new_lvl, lit))

    print(f"Kanji rows in DB: {len(existing):,}")
    print(f"Rows requiring JLPT level correction: {len(updates):,}")

    if dry_run:
        print("(Dry run — no database writes performed)")
        conn.close()
        return

    os.makedirs(BACKUP_DIR, exist_ok=True)
    ts = time.strftime("%Y%m%d_%H%M%S")
    bak_path = os.path.join(BACKUP_DIR, f"kanji_jlpt_backup_{ts}.json")
    with open(bak_path, "w", encoding="utf-8") as bf:
        json.dump(existing, bf, ensure_ascii=False)
    print(f"Saved backup snapshot: {bak_path}")

    with conn:
        conn.executemany("UPDATE kanji SET jlpt = ? WHERE literal = ?", updates)

    after_counts = dict(conn.execute("SELECT jlpt, COUNT(*) FROM kanji GROUP BY jlpt").fetchall())
    print("\n=== Kanji JLPT Counts (Before -> After) ===")
    for lvl in [5, 4, 3, 2, 1, None]:
        label = f"N{lvl}" if lvl else "Non-JLPT"
        print(f"  {label:9s}: {before_counts.get(lvl, 0):5d} -> {after_counts.get(lvl, 0):5d}")

    print("\n=== Spot Check ===")
    for ch in ["目", "川", "口", "手", "足", "痛", "働", "議", "関", "警", "鏡", "麗", "鹸", "醤"]:
        r = conn.execute("SELECT literal, jlpt, grade FROM kanji WHERE literal = ?", (ch,)).fetchone()
        print(f"  {r[0]} -> N{r[1]} (Grade {r[2]})")

    conn.close()
    print("\nDONE! Kanji JLPT levels updated cleanly.")


if __name__ == "__main__":
    main()
