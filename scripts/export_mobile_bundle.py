# -*- coding: utf-8 -*-
"""
Exports a compact, Pure Japanese-to-Japanese (国語辞典) + Direct JP-MM standalone dictionary
& KanjiVG stroke dataset into public/data/ for Android APK & iOS offline operation.
Zero English glosses or English-bridged guesses included!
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

    print("Exporting standalone Pure JP-JP + Admin/AI Pre-translated mobile words...")
    rows = conn.execute(
        """
        SELECT w.id, w.kanji_primary, w.kana_primary, w.romaji, w.is_common, w.jlpt, w.pitch,
               w.pos_primary, w.summary_mm, w.def_jp, w.data_json, a.enriched_json,
               COALESCE(w.categories, '')
        FROM words w
        LEFT JOIN ai_cache a ON a.word_id = w.id
        WHERE w.jlpt IS NOT NULL OR w.is_common = 1 OR a.word_id IS NOT NULL OR COALESCE(w.categories, '') != ''
        ORDER BY CASE WHEN w.jlpt IS NOT NULL THEN 0 WHEN COALESCE(w.categories, '') != '' THEN 1 WHEN w.is_common = 1 THEN 2 ELSE 3 END,
                 CASE WHEN a.word_id IS NOT NULL THEN 0 ELSE 1 END,
                 COALESCE(w.jlpt, 0) DESC, w.id ASC
        LIMIT 38000
        """
    ).fetchall()

    words_out = []
    for r in rows:
        parsed = json.loads(r[10])
        ai_enriched = json.loads(r[11]) if r[11] else None
        compact_senses = []
        for s in (parsed.get("senses") or [])[:4]:
            compact_senses.append({
                "pos": s.get("pos") or [],
                "posMm": s.get("posMm") or [],
                "misc": s.get("misc") or [],
                "glossEn": [],
                "glossMm": (s.get("glossMm") or [])[:4],
                "usageMm": s.get("usageMm") or "",
                "examples": (s.get("examples") or [])[:2],
            })

        entry = {
            "id": r[0],
            "kanji": r[1],
            "kana": r[2],
            "romaji": r[3],
            "isCommon": bool(r[4]),
            "jlpt": r[5],
            "pitch": r[6],
            "posPrimary": json.loads(r[7] or "[]"),
            "summaryMm": r[8] or (ai_enriched.get("summaryMm") if ai_enriched else "") or "",
            "summaryEn": "",
            "defJp": r[9] or "",
            "kanjiForms": (parsed.get("kanji") or [])[:3],
            "kanaForms": (parsed.get("kana") or [])[:3],
            "defsJp": (parsed.get("defsJp") or [])[:8],
            "wiktExamples": (parsed.get("wiktExamples") or [])[:6],
            "senses": compact_senses,
            "categories": [c for c in (r[12] or "").split(",") if c],
        }
        if ai_enriched:
            # Keep mobile JSON fast & well under GitHub 100MB APK cap even at 35k+ words
            ai_compact = dict(ai_enriched)
            if isinstance(ai_compact.get("examples"), list):
                ai_compact["examples"] = ai_compact["examples"][:6]
            entry["aiEnriched"] = ai_compact
        words_out.append(entry)

    words_path = os.path.join(OUT_DIR, "mobile-words.json")
    with open(words_path, "w", encoding="utf-8") as f:
        json.dump(words_out, f, ensure_ascii=False, separators=(",", ":"))
    print(f"  Saved {len(words_out):,} words ({os.path.getsize(words_path)/1024/1024:.2f} MB)")

    print("Exporting standalone Kanji & Stroke Vectors...")
    k_rows = conn.execute(
        """
        SELECT literal, stroke_count, grade, jlpt, freq,
               onyomi, kunyomi, nanori, meanings_mm, radicals, strokes_json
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
            "meaningsEn": [],
            "meaningsMm": json.loads(kr[8] or "[]")[:5],
            "radicals": json.loads(kr[9] or "[]"),
            "strokes": json.loads(kr[10]) if kr[10] else [],
        })

    kanji_path = os.path.join(OUT_DIR, "mobile-kanji.json")
    with open(kanji_path, "w", encoding="utf-8") as f:
        json.dump(kanji_out, f, ensure_ascii=False, separators=(",", ":"))
    print(f"  Saved {len(kanji_out):,} kanji/kana with strokes ({os.path.getsize(kanji_path)/1024/1024:.2f} MB)")

    rad_rows = conn.execute(
        "SELECT radical, stroke_count, kanji_list FROM radicals ORDER BY stroke_count ASC"
    ).fetchall()
    rads_out = [
        {"radical": r[0], "strokeCount": r[1], "kanji": json.loads(r[2])}
        for r in rad_rows
    ]
    with open(os.path.join(OUT_DIR, "mobile-radicals.json"), "w", encoding="utf-8") as f:
        json.dump(rads_out, f, ensure_ascii=False, separators=(",", ":"))

    sent_rows = conn.execute("SELECT jp, mm, source FROM sentences LIMIT 25000").fetchall()
    sents_out = [
        {"jp": s[0], "mm": s[1], "source": s[2]}
        for s in sent_rows
    ]
    with open(os.path.join(OUT_DIR, "mobile-sentences.json"), "w", encoding="utf-8") as f:
        json.dump(sents_out, f, ensure_ascii=False, separators=(",", ":"))

    try:
        g_rows = conn.execute(
            """
            SELECT id, pattern, kana, jlpt, formation_jp, meaning_mm, explanation_mm, nuance_jp, examples_json
            FROM grammar_points
            ORDER BY jlpt DESC, id ASC
            """
        ).fetchall()
        grammar_out = [
            {
                "id": g[0],
                "pattern": g[1],
                "kana": g[2] or "",
                "jlpt": g[3],
                "formationJp": g[4] or "",
                "meaningMm": g[5] or "",
                "explanationMm": g[6] or "",
                "nuanceJp": g[7] or "",
                "examples": json.loads(g[8] or "[]"),
            }
            for g in g_rows
        ]
        with open(os.path.join(OUT_DIR, "mobile-grammar.json"), "w", encoding="utf-8") as f:
            json.dump(grammar_out, f, ensure_ascii=False, separators=(",", ":"))
        print(f"  Saved {len(grammar_out):,} JLPT grammar points")
    except Exception as e:
        print(f"  Skipped grammar export: {e}")

    conn.close()
    print(f"Done in {time.time()-t0:.1f}s!")


if __name__ == "__main__":
    export_bundle()
