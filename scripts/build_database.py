# -*- coding: utf-8 -*-
"""
KotobaMM Master Database Builder v2
Adds:
  - Japanese Monolingual Definitions (jawiktionary Kaikki dump -> exact Takoboto 'Definitions'!)
  - Enhanced English->Myanmar Morphological Stemmer (mobilization->mobilize, proclamation->proclaim, etc.)
"""

import csv
import gzip
import json
import os
import re
import sqlite3
import sys
import time
import zipfile
from collections import defaultdict

sys.stdout.reconfigure(encoding="utf-8")

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(BASE_DIR, "scripts"))

from curated_mm_data import (
    CURATED_SENTENCES,
    CURATED_WORDS,
    MISC_USAGE_MM,
    POS_USAGE_MM,
)

RAW_DIR = os.path.join(BASE_DIR, "data", "raw")
OUT_DB = os.path.join(BASE_DIR, "data", "kotobamm.db")

DIGRAPH_ROM = {
    "きゃ": "kya", "きゅ": "kyu", "きょ": "kyo",
    "しゃ": "sha", "しゅ": "shu", "しょ": "sho",
    "ちゃ": "cha", "ちゅ": "chu", "ちょ": "cho",
    "にゃ": "nya", "にゅ": "nyu", "にょ": "nyo",
    "ひゃ": "hya", "ひゅ": "hyu", "ひょ": "hyo",
    "みゃ": "mya", "みゅ": "myu", "みょ": "myo",
    "りゃ": "rya", "りゅ": "ryu", "りょ": "ryo",
    "ぎゃ": "gya", "ぎゅ": "gyu", "ぎょ": "gyo",
    "じゃ": "ja",  "じゅ": "ju",  "じょ": "jo",
    "ぢゃ": "ja",  "ぢゅ": "ju",  "ぢょ": "jo",
    "びゃ": "bya", "びゅ": "byu", "びょ": "byo",
    "ぴゃ": "pya", "ぴゅ": "pyu", "ぴょ": "pyo",
    "てぃ": "ti",  "でぃ": "di",  "ふぁ": "fa",
    "ふぃ": "fi",  "ふぇ": "fe",  "ふぉ": "fo",
    "しぇ": "she", "ちぇ": "che", "じぇ": "je",
}
MONO_ROM = {
    "あ": "a", "い": "i", "う": "u", "え": "e", "お": "o",
    "か": "ka", "き": "ki", "く": "ku", "け": "ke", "こ": "ko",
    "さ": "sa", "し": "shi", "す": "su", "せ": "se", "そ": "so",
    "た": "ta", "ち": "chi", "つ": "tsu", "て": "te", "と": "to",
    "な": "na", "に": "ni", "ぬ": "nu", "ね": "ne", "の": "no",
    "は": "ha", "ひ": "hi", "ふ": "fu", "へ": "he", "ほ": "ho",
    "ま": "ma", "み": "mi", "む": "mu", "め": "me", "も": "mo",
    "や": "ya", "ゆ": "yu", "よ": "yo",
    "ら": "ra", "り": "ri", "る": "ru", "れ": "re", "ろ": "ro",
    "わ": "wa", "ゐ": "wi", "ゑ": "we", "を": "o", "ん": "n",
    "が": "ga", "ぎ": "gi", "ぐ": "gu", "げ": "ge", "ご": "go",
    "ざ": "za", "じ": "ji", "ず": "zu", "ぜ": "ze", "ぞ": "zo",
    "だ": "da", "ぢ": "ji", "づ": "zu", "で": "de", "ど": "do",
    "ば": "ba", "び": "bi", "ぶ": "bu", "べ": "be", "ぼ": "bo",
    "ぱ": "pa", "ぴ": "pi", "ぷ": "pu", "ぺ": "pe", "ぽ": "po",
    "ぁ": "a", "ぃ": "i", "ぅ": "u", "ぇ": "e", "ぉ": "o",
    "ゃ": "ya", "ゅ": "yu", "ょ": "yo",
}


def kata_to_hira(s: str) -> str:
    out = []
    for ch in s:
        code = ord(ch)
        if 0x30A1 <= code <= 0x30F6:
            out.append(chr(code - 0x60))
        else:
            out.append(ch)
    return "".join(out)


def kana_to_romaji(kana: str) -> str:
    h = kata_to_hira(kana)
    res = []
    i = 0
    n = len(h)
    while i < n:
        ch = h[i]
        if ch == "っ":
            nxt = DIGRAPH_ROM.get(h[i + 1 : i + 3]) or MONO_ROM.get(h[i + 1 : i + 2], "")
            if nxt.startswith("ch"):
                res.append("t")
            elif nxt:
                res.append(nxt[0])
            i += 1
            continue
        if ch == "ー":
            if res and res[-1][-1:] in "aiueo":
                res.append(res[-1][-1:])
            i += 1
            continue
        two = h[i : i + 2]
        if len(two) == 2 and two in DIGRAPH_ROM:
            res.append(DIGRAPH_ROM[two])
            i += 2
            continue
        if ch in MONO_ROM:
            res.append(MONO_ROM[ch])
        else:
            res.append(kana[i])
        i += 1
    return "".join(res)


# --- 1. Official English -> Myanmar Lexicon + Morphological Stemmer ---
MM_CHUNK_RE = re.compile(r"[\u1000-\u109F]+(?:[\s၊/-]+[\u1000-\u109F]+)*")
FIRST_P_RE = re.compile(r"^\s*<p>.*?</p>", re.S | re.I)
TAG_RE = re.compile(r"<[^>]+>")
SUP_RE = re.compile(r"<sup>.*?</sup>", re.S | re.I)
MM_NUM_ONLY = re.compile(r"^[၀-၉။\s]+$")
SINGLE_BULLET = set(["က", "ခ", "ဂ", "ဃ", "င", "စ", "ဆ", "ဇ", "ဈ", "ည", "ဋ", "ဌ"])


def extract_clean_mm_glosses(html_def: str, max_items: int = 4) -> list[str]:
    body = FIRST_P_RE.sub("", html_def, count=1)
    body = SUP_RE.sub("", body)
    text = TAG_RE.sub(" ", body)
    results = []
    for m in MM_CHUNK_RE.finditer(text):
        seg = m.group(0).strip(" ၊။-")
        if not seg or MM_NUM_ONLY.match(seg) or seg in SINGLE_BULLET:
            continue
        for part in seg.split("။"):
            p = part.strip(" ၊-")
            if not p or MM_NUM_ONLY.match(p) or p in SINGLE_BULLET:
                continue
            if len(p) > 75 or p in ("စသည်", "အတိုကောက်"):
                continue
            if p not in results:
                results.append(p)
                if len(results) >= max_items:
                    return results
    return results


def load_eng_myan_lexicon():
    t0 = time.time()
    print("[1/8] Loading Official English-Myanmar Unicode Dictionary...")
    conn = sqlite3.connect(os.path.join(RAW_DIR, "eng_myan.db"))
    lex = defaultdict(lambda: defaultdict(list))
    rows = conn.execute("SELECT word, stripword, title, definition FROM dictionary").fetchall()
    conn.close()

    for word, stripword, title, definition in rows:
        mm_list = extract_clean_mm_glosses(definition, max_items=3)
        if not mm_list:
            continue
        t_low = (title or "").lower()
        pos_bucket = "any"
        if " adj" in t_low:
            pos_bucket = "adj"
        elif " adv" in t_low:
            pos_bucket = "adv"
        elif " v" in t_low:
            pos_bucket = "v"
        elif " n" in t_low:
            pos_bucket = "n"

        for key in set(filter(None, [(word or "").lower().strip(), (stripword or "").lower().strip()])):
            for g in mm_list:
                if g not in lex[key][pos_bucket] and len(lex[key][pos_bucket]) < 4:
                    lex[key][pos_bucket].append(g)
                if g not in lex[key]["any"] and len(lex[key]["any"]) < 4:
                    lex[key]["any"].append(g)

    print(f"  Loaded {len(lex):,} English->Myanmar headwords in {time.time()-t0:.1f}s")
    return lex


def english_stem_candidates(word: str) -> list[str]:
    """Generates English morphological base forms (e.g. mobilization->mobilize, proclamation->proclaim)."""
    w = word.strip().lower()
    if len(w) < 4:
        return [w]
    cands = [w]
    # British -> American spelling
    if "our" in w:
        cands.append(w.replace("our", "or"))
    if w.endswith("ise"):
        cands.append(w[:-3] + "ize")
    if w.endswith("isation"):
        cands.extend([w[:-7] + "ize", w[:-7] + "ise"])
    if w.endswith("ization"):
        cands.extend([w[:-7] + "ize", w[:-7] + "ise"])
    if w.endswith("clamation"):
        cands.append(w[:-9] + "claim")
    if w.endswith("nation"):
        cands.extend([w[:-6] + "nate", w[:-5], w[:-3] + "e"])
    if w.endswith("ation"):
        cands.extend([w[:-5] + "ate", w[:-5] + "e", w[:-5]])
    if w.endswith("ition"):
        cands.extend([w[:-5] + "e", w[:-5]])
    if w.endswith("ment") and len(w) > 6:
        cands.extend([w[:-4], w[:-4] + "e"])
    if w.endswith("ness") and len(w) > 6:
        base = w[:-4]
        cands.append("y" if base.endswith("i") else base)
        if base.endswith("i"):
            cands.append(base[:-1] + "y")
    if w.endswith("ally") and len(w) > 6:
        cands.append(w[:-4] + "al")
    if w.endswith("ily") and len(w) > 5:
        cands.append(w[:-3] + "y")
    if w.endswith("ly") and len(w) > 5:
        cands.extend([w[:-2], w[:-2] + "e"])
    if w.endswith("ing") and len(w) > 5:
        cands.extend([w[:-3], w[:-3] + "e"])
        if len(w) > 6 and w[-4] == w[-5]:
            cands.append(w[:-4])
    if w.endswith("ies") and len(w) > 5:
        cands.append(w[:-3] + "y")
    if w.endswith("ed") and len(w) > 4:
        cands.extend([w[:-2], w[:-1]])
    if w.endswith("es") and len(w) > 4:
        cands.extend([w[:-2], w[:-1]])
    if w.endswith("s") and not w.endswith("ss") and len(w) > 4:
        cands.append(w[:-1])
    return list(dict.fromkeys(cands))


PAREN_RE = re.compile(r"\([^)]*\)")
STOP_MODIFIERS = {"to", "a", "an", "the", "of", "in", "on", "for", "with", "by", "at", "be", "being", "make", "making"}


def lookup_mm_for_glosses(glosses_en: list[str], pos_codes: list[str], lex) -> list[str]:
    target_pos = "any"
    for p in pos_codes:
        if p.startswith("v"):
            target_pos = "v"
            break
        if p.startswith("adj"):
            target_pos = "adj"
            break
        if p.startswith("adv"):
            target_pos = "adv"
            break
        if p in ("n", "pn", "vs"):
            target_pos = "n"
            break

    found = []
    # Pass 1: Direct phrase + morphological stem lookup
    for raw_g in glosses_en:
        clean = PAREN_RE.sub("", raw_g).strip().lower()
        for prefix in ("to ", "a ", "an ", "the ", "be "):
            if clean.startswith(prefix):
                clean = clean[len(prefix) :].strip()

        for cand in english_stem_candidates(clean):
            if cand and cand in lex:
                bucket = lex[cand].get(target_pos) or lex[cand].get("any") or []
                for item in bucket[:2]:
                    if item not in found:
                        found.append(item)
                        if len(found) >= 4:
                            return found
                if found:
                    break

    # Pass 2: Multi-word phrase headword fallback (e.g. "official announcement" -> head noun "announcement" -> "announce")
    if not found:
        for raw_g in glosses_en[:2]:
            clean = PAREN_RE.sub("", raw_g).strip().lower()
            words = [w.strip(" ,;/-") for w in clean.split() if w.strip(" ,;/-") not in STOP_MODIFIERS]
            if 2 <= len(words) <= 3:
                # Check last word (English head noun) or first content verb
                head_cands = english_stem_candidates(words[-1]) + english_stem_candidates(words[0])
                for cand in head_cands:
                    if cand in lex:
                        bucket = lex[cand].get(target_pos) or lex[cand].get("any") or []
                        for item in bucket[:2]:
                            if item not in found:
                                found.append(item)
                        if found:
                            return found[:3]

    return found


# --- 2. Load Japanese Monolingual Definitions (jawiktionary Kaikki dump) ---
KANJI_HYOKI_RE = re.compile(r"の漢字表記。?$")


def load_ja_monolingual_defs():
    gz_path = os.path.join(RAW_DIR, "ja-extract.jsonl.gz")
    if not os.path.exists(gz_path):
        print("[2/8] ja-extract.jsonl.gz not found, skipping monolingual defs")
        return {}, {}

    t0 = time.time()
    print("[2/8] Loading Japanese monolingual Definitions (jawiktionary)...")
    defs_map = defaultdict(list)
    wikt_mm_map = defaultdict(list)

    with gzip.open(gz_path, "rt", encoding="utf-8") as f:
        for line in f:
            try:
                obj = json.loads(line)
            except Exception:
                continue
            if obj.get("lang_code") != "ja":
                continue
            word = (obj.get("word") or "").strip()
            if not word:
                continue

            # Check Burmese translations in Wiktionary if present
            for tr in obj.get("translations") or []:
                if tr.get("code") == "my" and tr.get("word"):
                    mw = tr["word"].strip()
                    if mw and mw not in wikt_mm_map[word]:
                        wikt_mm_map[word].append(mw)

            for s in obj.get("senses") or []:
                if "no-gloss" in (s.get("tags") or []):
                    continue
                if s.get("form_of"):
                    continue
                for g in s.get("glosses") or []:
                    gt = g.strip()
                    if not gt or KANJI_HYOKI_RE.search(gt) or len(gt) < 4:
                        continue
                    if gt not in defs_map[word] and len(defs_map[word]) < 4:
                        defs_map[word].append(gt)

    print(
        f"  Loaded Japanese monolingual definitions for {len(defs_map):,} entries "
        f"(& {len(wikt_mm_map):,} direct Burmese Wiktionary entries) in {time.time()-t0:.1f}s"
    )
    return defs_map, wikt_mm_map


# --- 3. Load Pitch Accents (Kanjium) ---
def load_pitch_accents():
    print("[3/8] Loading Kanjium pitch accents...")
    accents = {}
    fpath = os.path.join(RAW_DIR, "accents.txt")
    with open(fpath, encoding="utf-8") as f:
        for line in f:
            parts = line.rstrip("\n").split("\t")
            if len(parts) >= 3:
                kanji_or_kana, kana, acc = parts[0], parts[1], parts[2]
                clean_acc = ",".join(re.findall(r"\d+", acc))
                if clean_acc:
                    accents[(kanji_or_kana, kana)] = clean_acc
                    if ("", kana) not in accents:
                        accents[("", kana)] = clean_acc
    print(f"  Loaded {len(accents):,} pitch accent entries")
    return accents


# --- 4. Load JLPT Vocabulary & Kanji Levels ---
def load_jlpt_maps():
    print("[4/8] Loading JLPT N5-N1 levels...")
    word_jlpt = {}
    kanji_jlpt_inferred = {}
    fpath = os.path.join(RAW_DIR, "jlpt_all.csv")
    with open(fpath, encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for row in reader:
            expr = (row.get("expression") or "").strip()
            read = (row.get("reading") or "").strip()
            tags = row.get("tags") or ""
            levels = [int(x) for x in re.findall(r"JLPT_N?([1-5])", tags)]
            if not levels:
                continue
            lvl = max(levels)
            for key in [(expr, read), (expr, "")]:
                if key not in word_jlpt or lvl > word_jlpt[key]:
                    word_jlpt[key] = lvl
            for ch in expr:
                if "\u4e00" <= ch <= "\u9fff":
                    if ch not in kanji_jlpt_inferred or lvl > kanji_jlpt_inferred[ch]:
                        kanji_jlpt_inferred[ch] = lvl
    return word_jlpt, kanji_jlpt_inferred


# --- 5. Parse KanjiVG Stroke Paths ---
KANJI_BLOCK_RE = re.compile(r'<kanji id="kvg:kanji_([0-9a-fA-F]{5})">(.*?)</kanji>', re.S)
PATH_TAG_RE = re.compile(r"<path\b([^>]*)/?>")
ATTR_D_RE = re.compile(r'\bd="([^"]+)"')
ATTR_TYPE_RE = re.compile(r'\bkvg:type="([^"]+)"')
MOVE_COORD_RE = re.compile(r"[Mm]\s*(-?\d+(?:\.\d+)?)[,\s]+(-?\d+(?:\.\d+)?)")


def load_kanjivg_strokes():
    print("[5/8] Parsing KanjiVG SVG stroke paths...")
    with gzip.open(os.path.join(RAW_DIR, "kanjivg.xml.gz"), "rt", encoding="utf-8") as f:
        xml_text = f.read()

    strokes_map = {}
    for m in KANJI_BLOCK_RE.finditer(xml_text):
        ch = chr(int(m.group(1), 16))
        paths = []
        for pm in PATH_TAG_RE.finditer(m.group(2)):
            attrs = pm.group(1)
            dm = ATTR_D_RE.search(attrs)
            if not dm:
                continue
            d_val = dm.group(1)
            tm = ATTR_TYPE_RE.search(attrs)
            mm = MOVE_COORD_RE.search(d_val)
            num_pos = [round(float(mm.group(1)), 1), round(float(mm.group(2)), 1)] if mm else [10, 10]
            paths.append({"d": d_val, "t": tm.group(1) if tm else "", "p": num_pos})
        if paths:
            strokes_map[ch] = paths
    return strokes_map


# --- 6. Load TALPCo Parallel Sentences ---
def load_parallel_sentences():
    print("[6/8] Loading TALPCo Japanese-Myanmar parallel corpus...")
    jp_map = {}
    with open(os.path.join(RAW_DIR, "talpco_jpn.txt"), encoding="utf-8") as f:
        for line in f:
            parts = line.strip().split("\t", 1)
            if len(parts) == 2:
                jp_map[parts[0]] = parts[1].replace(" ", "")

    sentences = [(jp, mm, en, "curated") for jp, mm, en in CURATED_SENTENCES]
    with open(os.path.join(RAW_DIR, "talpco_myn.txt"), encoding="utf-8") as f:
        for line in f:
            parts = line.strip().split("\t", 1)
            if len(parts) == 2 and parts[0] in jp_map:
                sentences.append((jp_map[parts[0]], parts[1].strip(), "", "talpco"))
    return sentences


def build_database():
    t_start = time.time()
    lex = load_eng_myan_lexicon()
    ja_defs_map, wikt_mm_map = load_ja_monolingual_defs()
    accents = load_pitch_accents()
    word_jlpt, kanji_jlpt_inferred = load_jlpt_maps()
    strokes_map = load_kanjivg_strokes()
    parallel_sentences = load_parallel_sentences()

    if os.path.exists(OUT_DB):
        os.remove(OUT_DB)

    conn = sqlite3.connect(OUT_DB)
    conn.execute("PRAGMA journal_mode = WAL")
    conn.execute("PRAGMA synchronous = NORMAL")
    conn.execute("PRAGMA temp_store = MEMORY")
    conn.execute("PRAGMA cache_size = -128000")

    conn.executescript(
        """
        CREATE TABLE words (
            id INTEGER PRIMARY KEY,
            kanji_primary TEXT NOT NULL,
            kana_primary TEXT NOT NULL,
            romaji TEXT NOT NULL,
            is_common INTEGER NOT NULL DEFAULT 0,
            jlpt INTEGER,
            pitch TEXT,
            pos_primary TEXT,
            summary_mm TEXT,
            summary_en TEXT,
            data_json TEXT NOT NULL
        );

        CREATE VIRTUAL TABLE words_fts USING fts5(
            word_id UNINDEXED,
            kanji_forms,
            kana_forms,
            romaji,
            gloss_mm,
            gloss_en,
            tokenize='unicode61'
        );

        CREATE TABLE kanji (
            literal TEXT PRIMARY KEY,
            stroke_count INTEGER NOT NULL,
            grade INTEGER,
            jlpt INTEGER,
            freq INTEGER,
            onyomi TEXT NOT NULL,
            kunyomi TEXT NOT NULL,
            nanori TEXT NOT NULL,
            meanings_en TEXT NOT NULL,
            meanings_mm TEXT NOT NULL,
            radicals TEXT NOT NULL,
            strokes_json TEXT
        );

        CREATE TABLE radicals (
            radical TEXT PRIMARY KEY,
            stroke_count INTEGER NOT NULL,
            kanji_list TEXT NOT NULL
        );

        CREATE TABLE sentences (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            jp TEXT NOT NULL,
            mm TEXT NOT NULL,
            en TEXT,
            source TEXT NOT NULL
        );

        CREATE TABLE ai_cache (
            word_id INTEGER PRIMARY KEY,
            enriched_json TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        """
    )

    conn.executemany(
        "INSERT INTO sentences (jp, mm, en, source) VALUES (?, ?, ?, ?)",
        parallel_sentences,
    )

    print("[7/8] Building Kanji & Radicals tables...")
    with zipfile.ZipFile(os.path.join(RAW_DIR, "kradfile.json.zip")) as zf:
        krad_data = json.loads(zf.read(zf.namelist()[0]).decode("utf-8"))["kanji"]

    with zipfile.ZipFile(os.path.join(RAW_DIR, "radkfile.json.zip")) as zf:
        radk_data = json.loads(zf.read(zf.namelist()[0]).decode("utf-8"))["radicals"]

    rad_rows = [
        (rad_char, int(rinfo.get("strokeCount") or 1), json.dumps(rinfo.get("kanji") or [], ensure_ascii=False))
        for rad_char, rinfo in radk_data.items()
    ]
    conn.executemany("INSERT INTO radicals VALUES (?, ?, ?)", rad_rows)

    with zipfile.ZipFile(os.path.join(RAW_DIR, "kanjidic2.json.zip")) as zf:
        kd_chars = json.loads(zf.read(zf.namelist()[0]).decode("utf-8"))["characters"]

    kanji_rows = []
    seen_kanji = set()
    old_jlpt_to_new = {4: 5, 3: 4, 2: 2, 1: 1}
    # Load authoritative OpenJLPT N3/N2 split if present (never infer Kanji JLPT from vocab!)
    oj_core = {}
    oj_path = os.path.join(RAW_DIR, "openjlpt", "openjlpt.sqlite")
    if os.path.exists(oj_path):
        oj_conn = sqlite3.connect(oj_path)
        for ch, lvl, supp in oj_conn.execute("SELECT character, level, supplementary FROM kanji"):
            if supp == 0 and lvl and lvl.startswith("N") and lvl[1:].isdigit():
                oj_core[ch] = int(lvl[1:])
        oj_conn.close()

    for ch_obj in kd_chars:
        lit = ch_obj["literal"]
        seen_kanji.add(lit)
        misc = ch_obj.get("misc") or {}
        stroke_count = int((misc.get("strokeCounts") or [1])[0])
        grade = misc.get("grade")
        freq = misc.get("frequency")
        old_j = misc.get("jlptLevel")
        if old_j == 4:
            jlpt = 5
        elif old_j == 3:
            jlpt = 4
        elif old_j == 2:
            oj = oj_core.get(lit)
            jlpt = oj if oj in (3, 2) else (3 if (grade or 8) <= 4 else 2)
        elif old_j == 1:
            jlpt = 1
        else:
            jlpt = oj_core.get(lit)

        rm = ch_obj.get("readingMeaning") or {}
        onyomi, kunyomi, meanings_en = [], [], []
        for g in rm.get("groups") or []:
            for r in g.get("readings") or []:
                if r["type"] == "ja_on":
                    onyomi.append(r["value"])
                elif r["type"] == "ja_kun":
                    kunyomi.append(r["value"])
            for m in g.get("meanings") or []:
                if m.get("lang", "en") == "en":
                    meanings_en.append(m["value"])
        nanori = rm.get("nanori") or []
        meanings_mm = wikt_mm_map.get(lit) or lookup_mm_for_glosses(meanings_en, ["n"], lex)
        rad_list = krad_data.get(lit) or []
        st_paths = strokes_map.get(lit)

        kanji_rows.append((
            lit,
            stroke_count,
            grade,
            jlpt,
            freq,
            json.dumps(onyomi, ensure_ascii=False),
            json.dumps(kunyomi, ensure_ascii=False),
            json.dumps(nanori, ensure_ascii=False),
            json.dumps(meanings_en, ensure_ascii=False),
            json.dumps(meanings_mm, ensure_ascii=False),
            json.dumps(rad_list, ensure_ascii=False),
            json.dumps(st_paths, ensure_ascii=False) if st_paths else None,
        ))

    for ch, st_paths in strokes_map.items():
        if ch not in seen_kanji and ("\u3040" <= ch <= "\u30ff" or "\u4e00" <= ch <= "\u9fff"):
            kanji_rows.append((
                ch, len(st_paths), None, None, None, "[]", "[]", "[]", "[]", "[]", "[]",
                json.dumps(st_paths, ensure_ascii=False),
            ))

    conn.executemany(
        "INSERT OR REPLACE INTO kanji VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        kanji_rows,
    )

    print("[8/8] Processing 219,330 JMdict words + Myanmar stems + Japanese Definitions...")
    with zipfile.ZipFile(os.path.join(RAW_DIR, "jmdict_examples.json.zip")) as zf:
        jm_words = json.loads(zf.read(zf.namelist()[0]).decode("utf-8"))["words"]

    word_batch, fts_batch = [], []
    mm_covered = 0
    ja_def_covered = 0

    for idx, w in enumerate(jm_words):
        wid = int(w["id"])
        kanji_list = w.get("kanji") or []
        kana_list = w.get("kana") or []
        kana_primary = kana_list[0]["text"] if kana_list else ""
        kanji_primary = kanji_list[0]["text"] if kanji_list else kana_primary

        is_common = 1 if (
            any(k.get("common") for k in kanji_list) or any(k.get("common") for k in kana_list)
        ) else 0
        romaji = kana_to_romaji(kana_primary)
        jlpt = (
            word_jlpt.get((kanji_primary, kana_primary))
            or word_jlpt.get((kanji_primary, ""))
            or word_jlpt.get((kana_primary, ""))
        )
        pitch = accents.get((kanji_primary, kana_primary)) or accents.get(("", kana_primary))
        curated = CURATED_WORDS.get(kanji_primary) or CURATED_WORDS.get(kana_primary)
        wikt_mm = wikt_mm_map.get(kanji_primary) or wikt_mm_map.get(kana_primary) or []

        # Japanese monolingual Definitions (exact Takoboto 'Definitions' bullets!)
        defs_jp = []
        for k_cand in [kanji_primary, kana_primary]:
            for d_str in ja_defs_map.get(k_cand) or []:
                if d_str not in defs_jp and len(defs_jp) < 4:
                    defs_jp.append(d_str)
        if defs_jp:
            ja_def_covered += 1

        senses_out, all_mm_summary, all_en_summary, primary_pos = [], [], [], []

        for s_idx, s in enumerate(w.get("sense") or []):
            pos_codes = s.get("partOfSpeech") or []
            if s_idx == 0:
                primary_pos = pos_codes
            misc_codes = s.get("misc") or []
            info_notes = s.get("info") or []

            gloss_en = [g["text"] for g in (s.get("gloss") or []) if g.get("text")]
            for ge in gloss_en[:2]:
                if ge not in all_en_summary and len(all_en_summary) < 5:
                    all_en_summary.append(ge)

            if curated and s_idx == 0:
                gloss_mm = list(curated["mm"])
            else:
                stemmed_mm = lookup_mm_for_glosses(gloss_en, pos_codes, lex)
                if s_idx == 0 and wikt_mm:
                    gloss_mm = list(dict.fromkeys(wikt_mm + stemmed_mm))[:4]
                else:
                    gloss_mm = stemmed_mm

            for gm in gloss_mm[:2]:
                if gm not in all_mm_summary and len(all_mm_summary) < 5:
                    all_mm_summary.append(gm)

            pos_mm_labels = [POS_USAGE_MM[p] for p in pos_codes if p in POS_USAGE_MM]
            misc_mm_labels = [MISC_USAGE_MM[m] for m in misc_codes if m in MISC_USAGE_MM]

            usage_parts = []
            if curated and s_idx == 0 and curated.get("usage"):
                usage_parts.append(curated["usage"])
            elif misc_mm_labels:
                usage_parts.extend(misc_mm_labels)
            if info_notes:
                usage_parts.extend(info_notes)

            exs_out = []
            for ex in (s.get("examples") or [])[:4]:
                jp_sent, en_sent = "", ""
                for st in ex.get("sentences") or []:
                    if st.get("lang") == "jpn":
                        jp_sent = st.get("text") or ""
                    elif st.get("lang") == "eng":
                        en_sent = st.get("text") or ""
                if jp_sent:
                    exs_out.append({"jp": jp_sent, "en": en_sent, "mm": ""})

            senses_out.append({
                "pos": pos_codes,
                "posMm": pos_mm_labels,
                "misc": misc_codes,
                "glossEn": gloss_en,
                "glossMm": gloss_mm,
                "usageMm": " • ".join(usage_parts) if usage_parts else "",
                "examples": exs_out,
            })

        if all_mm_summary:
            mm_covered += 1

        summary_mm = "၊ ".join(all_mm_summary)
        summary_en = "; ".join(all_en_summary)

        compact_json = json.dumps(
            {
                "kanji": [k["text"] for k in kanji_list],
                "kana": [k["text"] for k in kana_list],
                "defsJp": defs_jp,
                "senses": senses_out,
            },
            ensure_ascii=False,
            separators=(",", ":"),
        )

        word_batch.append((
            wid, kanji_primary, kana_primary, romaji, is_common, jlpt, pitch,
            json.dumps(primary_pos, ensure_ascii=False), summary_mm, summary_en, compact_json,
        ))
        fts_batch.append((
            wid,
            " ".join(k["text"] for k in kanji_list) or kana_primary,
            " ".join(k["text"] for k in kana_list),
            " ".join(dict.fromkeys(kana_to_romaji(k["text"]) for k in kana_list)),
            " ".join(gm for so in senses_out for gm in so["glossMm"]),
            " ".join(ge for so in senses_out for ge in so["glossEn"]),
        ))

        if len(word_batch) >= 25000:
            conn.executemany("INSERT INTO words VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", word_batch)
            conn.executemany("INSERT INTO words_fts VALUES (?, ?, ?, ?, ?, ?)", fts_batch)
            conn.commit()
            word_batch.clear()
            fts_batch.clear()
            print(f"  ...processed {idx+1:,} / {len(jm_words):,} words")

    if word_batch:
        conn.executemany("INSERT INTO words VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", word_batch)
        conn.executemany("INSERT INTO words_fts VALUES (?, ?, ?, ?, ?, ?)", fts_batch)
        conn.commit()

    conn.executescript(
        """
        CREATE INDEX idx_words_kanji ON words(kanji_primary);
        CREATE INDEX idx_words_kana ON words(kana_primary);
        CREATE INDEX idx_words_romaji ON words(romaji);
        CREATE INDEX idx_words_jlpt_common ON words(jlpt, is_common DESC);
        CREATE INDEX idx_kanji_jlpt ON kanji(jlpt, freq);
        """
    )
    conn.commit()
    conn.close()

    print(
        f"\nDONE in {time.time()-t_start:.1f}s! "
        f"Myanmar pre-populated words: {mm_covered:,} | Japanese Monolingual Definitions: {ja_def_covered:,}"
    )


if __name__ == "__main__":
    build_database()
