# -*- coding: utf-8 -*-
"""
Exports a compact, self-contained standalone dictionary & KanjiVG stroke dataset
into public/data/ so the Android APK and iOS App work 100% offline on any phone
without needing a backend server!
"""

import json
import os
import sqlite3
import sys
import time

sys.stdout.reconfigure(encoding="utf-8")

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DB_PATH = os.path.join(BASE_DIR, "data", "kotobamm.db")
OUT_DIR = os.path.join(BASE_DIR, "public", "data")
os.makedirs(OUT_DIR, exist_ok=True)


def export_bundle():
    t0 = time.time()
    conn = sqlite3.connect(DB_PATH)

    # 1. Export all JLPT N5-N1 words + all Common words (~26,000+ entries) with full senses!
    print("Exporting standalone mobile words...")
    rows = conn.execute(
        """
        SELECT id, kanji_primary, kana_primary, romaji, is_common, jlpt, pitch,
               pos_primary, summary_mm, summary_en, data_json
        FROM words
        WHERE jlpt IS NOT NULL OR is_common = 1
        ORDER BY is_common DESC, COALESCE(jlpt, 0) DESC, id ASC
        LIMIT 26000
        """
    ).fetchall()

    words_out = []
    for r in rows:
        parsed = json.loads(r[10])
        # Keep senses compact (up to 4 senses, 2 examples per sense) for mobile speed
        compact_senses = []
        for s in (parsed.get("senses") or [])[:4]:
            compact_senses.append({
                "pos": s.get("pos") or [],
                "posMm": s.get("posMm") or [],
                "misc": s.get("misc") or [],
                "glossEn": (s.get("glossEn") or [])[:4],
                "glossMm": (s.get("glossMm") or [])[:4],
                "usageMm": s.get("usageMm") or "",
                "examples": (s.get("examples") or [])[:2],
            })

        words_out.append({
            "id": r[0],
            "kanji": r[1],
            "kana": r[2],
            "romaji": r[3],
            "isCommon": bool(r[4]),
            "jlpt": r[5],
            "pitch": r[6],
            "posPrimary": json.loads(r[7] or "[]"),
            "summaryMm": r[8] or "",
            "summaryEn": r[9] or "",
            "kanjiForms": (parsed.get("kanji") or [])[:3],
            "kanaForms": (parsed.get("kana") or [])[:3],
            "defsJp": (parsed.get("defsJp") or [])[:4],
            "senses": compact_senses,
        })

    words_path = os.path.join(OUT_DIR, "mobile-words.json")
    with open(words_path, "w", encoding="utf-8") as f:
        json.dump(words_out, f, ensure_ascii=False, separators=(",", ":"))
    print(f"  Saved {len(words_out):,} words ({os.path.getsize(words_path)/1024/1024:.2f} MB)")

    # 2. Export all JLPT / Joyo / Common Kanji + Kana with KanjiVG Stroke Paths!
    print("Exporting standalone Kanji & Stroke Vectors...")
    k_rows = conn.execute(
        """
        SELECT literal, stroke_count, grade, jlpt, freq,
               onyomi, kunyomi, nanori, meanings_en, meanings_mm, radicals, strokes_json
        FROM kanji
        WHERE jlpt IS NOT NULL
           OR grade IS NOT NULL
           OR freq IS NOT NULL
           OR (literal >= 'ぁ' AND literal <= 'ん')
           OR (literal >= 'ァ' AND literal <= 'ン')
        ORDER BY COALESCE(jlpt, 0) DESC, COALESCE(freq, 9999) ASC
        LIMIT 3200
        """
    ).fetchall()

    kanji_out = []
    for kr in k_rows:
        kanji_out.append({
            "literal": kr[0],
            "strokeCount": kr[1],
            "grade": kr[2],
            "jlpt": kr[3],
            "freq": kr[4],
            "onyomi": json.loads(kr[5] or "[]"),
            "kunyomi": json.loads(kr[6] or "[]"),
            "nanori": json.loads(kr[7] or "[]")[:4],
            "meaningsEn": json.loads(kr[8] or "[]")[:5],
            "meaningsMm": json.loads(kr[9] or "[]")[:5],
            "radicals": json.loads(kr[10] or "[]"),
            "strokes": json.loads(kr[11]) if kr[11] else [],
        })

    kanji_path = os.path.join(OUT_DIR, "mobile-kanji.json")
    with open(kanji_path, "w", encoding="utf-8") as f:
        json.dump(kanji_out, f, ensure_ascii=False, separators=(",", ":"))
    print(f"  Saved {len(kanji_out):,} kanji/kana with strokes ({os.path.getsize(kanji_path)/1024/1024:.2f} MB)")

    # 3. Export Radicals & Parallel Sentences
    rad_rows = conn.execute(
        "SELECT radical, stroke_count, kanji_list FROM radicals ORDER BY stroke_count ASC"
    ).fetchall()
    rads_out = [
        {"radical": r[0], "strokeCount": r[1], "kanji": json.loads(r[2])}
        for r in rad_rows
    ]
    with open(os.path.join(OUT_DIR, "mobile-radicals.json"), "w", encoding="utf-8") as f:
        json.dump(rads_out, f, ensure_ascii=False, separators=(",", ":"))

    sent_rows = conn.execute("SELECT jp, mm, en, source FROM sentences").fetchall()
    sents_out = [
        {"jp": s[0], "mm": s[1], "en": s[2] or "", "source": s[3]}
        for s in sent_rows
    ]
    with open(os.path.join(OUT_DIR, "mobile-sentences.json"), "w", encoding="utf-8") as f:
        json.dump(sents_out, f, ensure_ascii=False, separators=(",", ":"))

    conn.close()
    print(f"Done in {time.time()-t0:.1f}s!")


if __name__ == "__main__":
    export_bundle()
