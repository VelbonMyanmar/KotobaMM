# -*- coding: utf-8 -*-
"""
Read-Only Database Expansion & Zero-Duplicate Audit (`scripts/audit_expansion.py`)
Strictly follows the JPN-MM Dictionary Database Expansion Specification:
  - DOES NOT modify `data/kotobamm.db` (100% read-only inspection).
  - Audits the 3 approved JP-JP / open-licensed sources (excluding Indonesian kotowaza.jepang.org):
      1. Japanese Wiktionary (`data/raw/ja-extract.jsonl.gz` — CC BY-SA 4.0)
      2. Japanese WordNet v1.1 (`data/raw/wnja/*.tab.gz` — WordNet License, JP columns ONLY)
      3. OpenJLPT (`data/raw/openjlpt/openjlpt.sqlite` — CC BY-SA 4.0, JP fields ONLY, zero English)
  - Applies 5-layer Canonical Normalization & All-Forms Deduplication (`kanjiForms` + `kanaForms` + NFKC + Hiragana + tilde/slash splitting).
  - Writes exact metrics to `data/raw/expansion_audit_report.json` and stages net-new + enrichment records
    into `data/raw/staged_expansion_payload.json.gz` for post-approval import.
"""

import gzip
import json
import os
import re
import sqlite3
import sys
import unicodedata

sys.stdout.reconfigure(encoding="utf-8")

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DB_PATH = os.path.join(BASE_DIR, "data", "kotobamm.db")
RAW_DIR = os.path.join(BASE_DIR, "data", "raw")

RE_JP_CHAR = re.compile(r"[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF]")
RE_KANA_ONLY = re.compile(r"^[\u3040-\u309F\u30A0-\u30FFー・]+$")
RE_FURIGANA_PAREN = re.compile(r"([一-龯々ヶ〆]+)（([ぁ-んァ-ヶー]+)）")
RE_XREF_STUB = re.compile(r"(参照。?$|の漢字表記。?$|の異体字。?$|の旧字体。?$|の別表記。?$)")
RE_OBSOLETE = re.compile(r"(古語|廃語|歴史的仮名遣い|旧仮名遣い)")


def kata_to_hira(text: str) -> str:
    out = []
    for ch in text:
        code = ord(ch)
        if 0x30A1 <= code <= 0x30F6:
            out.append(chr(code - 0x60))
        else:
            out.append(ch)
    return "".join(out)


def norm_word_key(text: str) -> str:
    s = unicodedata.normalize("NFKC", text or "").strip()
    s = re.sub(r"[\s・･〜～\-‐‑–—―()（）「」『』【】［］\[\]、,。.]", "", s)
    return s


def norm_grammar_keys(pattern: str) -> list[str]:
    """
    Splits multi-variant patterns like `〜からには / 〜からは` or `〜にもかかわらず（〜にも増して）`
    into canonical root keys so NO variant ever duplicates!
    """
    s = unicodedata.normalize("NFKC", pattern or "").strip()
    parts = re.split(r"[/／・]", s)
    keys = set()
    for p in parts:
        # Both with and without optional parenthetical parts e.g. `〜あげく(に)` -> `あげく`, `あげくに`
        no_tilde = re.sub(r"^[〜～\-~]+|[〜～\-~]+$", "", p.strip())
        stripped_opt = re.sub(r"\([^)]*\)|（[^）]*）", "", no_tilde)
        kept_opt = re.sub(r"[()（）]", "", no_tilde)
        cands = (stripped_opt, kept_opt) if len(stripped_opt.strip()) >= 2 else (kept_opt,)
        for cand in cands:
            k = kata_to_hira(re.sub(r"[\s〜～\-~。、,.]", "", cand)).strip()
            if k:
                keys.add(k)
    return list(keys)


def clean_openjlpt_pattern_to_pure_jp(pat: str) -> str:
    """Converts any English disambiguators inside OpenJLPT grammar `pattern` (e.g. `〜に（time）`) into pure Japanese!"""
    tag_map = {
        "subject": "主格",
        "topic": "主題",
        "object": "目的語",
        "time": "時間",
        "location": "存在の場所",
        "place of action": "動作の場所",
        "place": "場所",
        "direction": "方向・到着点",
        "destination": "到着点",
        "means": "手段・道具",
        "method": "方法",
        "reason": "理由・原因",
        "cause": "原因",
        "and": "並列",
        "with": "共同・同伴",
        "comparison": "比較",
        "possession": "所有・所属",
        "question": "疑問",
        "also": "添加",
        "only": "限定",
        "from": "起点",
        "until": "終点",
        "appearance": "様態",
        "hearsay": "伝聞",
        "purpose": "目的",
        "contrast": "逆接",
        "condition": "仮定・条件",
        "passive": "受身",
        "causative": "使役",
        "potential": "可能",
        "volitional": "意向",
        "imperative": "命令",
        "prohibition": "禁止",
        "permission": "許可",
        "obligation": "義務",
        "experience": "経験",
        "desire": "希望",
        "change": "変化",
        "degree": "程度",
        "example": "例示",
        "quotation": "引用",
    }

    def repl_paren(m: re.Match) -> str:
        inner = m.group(1).strip()
        low = inner.lower()
        if low in tag_map:
            return f"（{tag_map[low]}）"
        for k, v in tag_map.items():
            if k in low:
                return f"（{v}）"
        # If any unknown English text remains inside parentheses, omit the English note cleanly
        if re.search(r"[A-Za-z]", inner):
            return ""
        return f"（{inner}）"

    s = re.sub(r"[（(]([^）)]+)[）)]", repl_paren, pat)
    return s.strip()


def translate_openjlpt_formation_to_jp(form_en: str) -> str:
    """Converts structural English grammatical labels in OpenJLPT formation strings into pure Japanese `接続` terms."""
    if not form_en:
        return ""
    s = form_en
    replacements = [
        ("Verb-dictionary form", "動詞辞書形"),
        ("Verb dictionary form", "動詞辞書形"),
        ("Verb-casual, non-past", "動詞辞書形・ない形"),
        ("Verb-casual, past", "動詞た形"),
        ("Verb-casual", "動詞普通形"),
        ("Verb-stem", "動詞ます形(語幹)"),
        ("Verb stem", "動詞ます形(語幹)"),
        ("Verb-masu stem", "動詞ます形(語幹)"),
        ("Verb-te form", "動詞て形"),
        ("Verb-te", "動詞て形"),
        ("Verb-ta form", "動詞た形"),
        ("Verb-ta", "動詞た形"),
        ("Verb-nai form", "動詞ない形"),
        ("Verb-nai stem", "動詞ない形(語幹)"),
        ("Verb-nai", "動詞ない形"),
        ("Verb-volitional", "動詞意向形"),
        ("Verb-potential", "動詞可能形"),
        ("Verb-conditional", "動詞仮定形(〜ば)"),
        ("Verb-passive", "動詞受身形"),
        ("Verb-causative", "動詞使役形"),
        ("Verb", "動詞"),
        ("い-Adjective-stem", "い形容詞語幹"),
        ("い-Adjective", "い形容詞"),
        ("i-Adjective", "い形容詞"),
        ("な-Adjective", "な形容詞"),
        ("na-Adjective", "な形容詞"),
        ("Adjective", "形容詞"),
        ("Noun", "名詞"),
        ("Phrase", "普通形"),
        ("Plain form", "普通形"),
        ("Casual form", "普通形"),
        ("Counter", "助数詞"),
        ("Question word", "疑問詞"),
        ("Adverb", "副詞"),
        (" or ", " / "),
    ]
    for old, new in replacements:
        s = re.sub(re.escape(old), new, s, flags=re.IGNORECASE)
    # Strip any leftover English words/annotations while preserving +, /, (), and Japanese characters
    s = re.sub(r"\b[A-Za-z][A-Za-z0-9\- ]*\b", "", s)
    s = re.sub(r"\(\s*\)|（\s*）", "", s)
    s = re.sub(r"\s{2,}", " ", s).strip(" /+")
    return s.strip()


def extract_wikt_reading(word: str, forms: list[dict]) -> str:
    if RE_KANA_ONLY.match(word):
        return kata_to_hira(word)
    for fm in forms or []:
        f_txt = fm.get("form", "")
        tags = fm.get("tags", [])
        if "canonical" in tags and "（" in f_txt:
            # Convert `船頭（せんどう）多（おお）くして` -> `せんどうおおくして`
            cand = RE_FURIGANA_PAREN.sub(r"\2", f_txt)
            cand = re.sub(r"[（）()\s]", "", cand)
            if RE_KANA_ONLY.match(cand):
                return kata_to_hira(cand)
        if RE_KANA_ONLY.match(f_txt) and len(f_txt) >= len(word):
            return kata_to_hira(f_txt)
    return ""


def run_audit():
    conn = sqlite3.connect(f"file:{DB_PATH}?mode=ro", uri=True)

    # 1. Inspect existing kotobamm.db
    print("1. Auditing existing `kotobamm.db` (Read-Only)...")
    existing_word_keys: set[str] = set()
    existing_hira_keys: set[str] = set()
    word_id_by_head: dict[str, int] = {}
    word_has_def_jp: set[int] = set()
    word_has_jlpt: set[int] = set()
    word_cats_by_id: dict[int, set[str]] = {}
    kana_by_head: dict[str, str] = {}

    total_existing_words = 0
    existing_mm_translated = 0

    cur = conn.execute(
        "SELECT id, kanji_primary, kana_primary, jlpt, summary_mm, def_jp, COALESCE(categories, ''), data_json FROM words"
    )
    for wid, kj, kn, jlpt, smm, djp, cats_str, djson in cur:
        total_existing_words += 1
        if smm and smm.strip():
            existing_mm_translated += 1
        if djp and djp.strip():
            word_has_def_jp.add(wid)
        if jlpt:
            word_has_jlpt.add(wid)

        cset = {c for c in cats_str.split(",") if c}
        word_cats_by_id[wid] = cset

        for surface in (kj, kn):
            nk = norm_word_key(surface)
            if nk:
                existing_word_keys.add(nk)
                if RE_KANA_ONLY.match(nk):
                    existing_hira_keys.add(kata_to_hira(nk))
                if nk not in word_id_by_head:
                    word_id_by_head[nk] = wid
        if kj and kn:
            kana_by_head[kj] = kn

        if djson:
            try:
                parsed = json.loads(djson)
                for kf in parsed.get("kanji", []):
                    nk = norm_word_key(kf)
                    if nk:
                        existing_word_keys.add(nk)
                        word_id_by_head.setdefault(nk, wid)
                        if kn:
                            kana_by_head.setdefault(kf, kn)
                for knf in parsed.get("kana", []):
                    nk = norm_word_key(knf)
                    if nk:
                        existing_word_keys.add(nk)
                        existing_hira_keys.add(kata_to_hira(nk))
            except Exception:
                pass

    ai_cache_count = conn.execute(
        "SELECT COUNT(*) FROM ai_cache WHERE word_id NOT IN (SELECT id FROM words WHERE summary_mm != '')"
    ).fetchone()[0]
    existing_mm_translated += ai_cache_count

    existing_grammar_rows = conn.execute(
        "SELECT id, pattern, kana, jlpt, nuance_jp FROM grammar_points"
    ).fetchall()
    existing_grammar_keys: dict[str, int] = {}
    for gid, pat, gkana, gjlpt, gnuance in existing_grammar_rows:
        for k in norm_grammar_keys(pat):
            existing_grammar_keys[k] = gid

    existing_cat_counts = {
        "grammar": len(existing_grammar_rows),
        "onomatopoeia": sum(1 for s in word_cats_by_id.values() if "onomatopoeia" in s),
        "slang": sum(1 for s in word_cats_by_id.values() if "slang" in s),
        "kotowaza_idiom": sum(
            1 for s in word_cats_by_id.values() if s & {"kotowaza", "yoji", "idiom"}
        ),
    }
    print(f"   Existing words: {total_existing_words:,} | Existing grammar: {len(existing_grammar_rows)}")
    print(f"   Existing canonical word forms indexed: {len(existing_word_keys):,}")

    # 2. Audit Japanese Wiktionary (`ja-extract.jsonl.gz`)
    print("2. Auditing Source 1: Japanese Wiktionary (`ja-extract.jsonl.gz`)...")
    wikt_total_ja = 0
    wikt_grammar_nuance_map: dict[str, str] = {}
    wikt_new_by_cat: dict[str, list[dict]] = {
        "onomatopoeia": [],
        "slang": [],
        "kotowaza_idiom": [],
    }
    wikt_dup_by_cat = {"onomatopoeia": 0, "slang": 0, "kotowaza_idiom": 0}
    wikt_cat_enrichments: dict[int, set[str]] = {}
    seen_staged_word_keys: set[str] = set()

    with gzip.open(os.path.join(RAW_DIR, "ja-extract.jsonl.gz"), "rt", encoding="utf-8") as f:
        for line in f:
            obj = json.loads(line)
            if obj.get("lang_code") != "ja":
                continue
            word = (obj.get("word") or "").strip()
            if not word or not RE_JP_CHAR.search(word) or len(word) > 40:
                continue
            wikt_total_ja += 1

            pos = obj.get("pos") or ""
            pos_title = obj.get("pos_title") or ""
            cats_list = obj.get("categories") or []
            cats_joined = " | ".join(cats_list)

            # Skip obsolete/archaic entries unless modern
            if RE_OBSOLETE.search(cats_joined):
                continue

            # Collect clean JP glosses & JP examples
            defs_jp: list[str] = []
            ex_jp: list[str] = []
            sense_tags_joined = ""
            for s in obj.get("senses") or []:
                stags = " ".join((s.get("tags") or []) + (s.get("raw_tags") or []))
                if RE_OBSOLETE.search(stags):
                    continue
                sense_tags_joined += " " + stags
                for g in s.get("glosses") or []:
                    g_clean = g.strip()
                    if g_clean and not RE_XREF_STUB.search(g_clean) and RE_JP_CHAR.search(g_clean):
                        if g_clean not in defs_jp:
                            defs_jp.append(g_clean)
                for ex in s.get("examples") or []:
                    t = (ex.get("text") or "").strip()
                    if 8 <= len(t) <= 110 and RE_JP_CHAR.search(t) and t not in ex_jp:
                        ex_jp.append(t)

            if not defs_jp:
                continue

            gloss_joined = " ".join(defs_jp)

            # Capture Wiktionary grammar/particle explanations for OpenJLPT cross-reference
            if pos in ("particle", "suffix") or any(
                k in cats_joined or k in pos_title for k in ("助詞", "助動詞", "連語", "補助動詞")
            ):
                for gk in norm_grammar_keys(word):
                    wikt_grammar_nuance_map.setdefault(gk, defs_jp[0])

            # Determine target expansion category (B: Onomatopoeia, C: Slang, D: Kotowaza/Idiom)
            detected_tags: set[str] = set()
            bucket: str | None = None

            if any(
                k in cats_joined or k in sense_tags_joined
                for k in ("擬音", "擬態", "onomatopoeic")
            ):
                detected_tags.add("onomatopoeia")
                bucket = "onomatopoeia"
            if (
                pos == "proverb"
                or pos_title == "ことわざ"
                or "ことわざ" in cats_joined
            ):
                detected_tags.add("kotowaza")
                bucket = "kotowaza_idiom"
            elif "四字熟語" in cats_joined:
                detected_tags.add("yoji")
                bucket = "kotowaza_idiom"
            elif pos_title in ("慣用句", "成句") or any(
                k in cats_joined for k in ("日本語 慣用句", "日本語_慣用句", "日本語 成句", "日本語_成句")
            ):
                detected_tags.add("idiom")
                bucket = "kotowaza_idiom"
            elif (
                any(
                    k in cats_joined or k in sense_tags_joined
                    for k in ("日本語 俗語", "日本語_俗語", "スラング", "ネットスラング", "若者言葉")
                )
                or re.match(r"^[（(〔【](俗語|ネットスラング|スラング|若者言葉)[）)〕】]", defs_jp[0])
            ) and not re.match(r"^[一二三四五六七八九十百千万〇零]+$", word):
                detected_tags.update(["slang", "street_slang"])
                if "ネット" in cats_joined or "ネット" in sense_tags_joined or "ネット" in gloss_joined:
                    detected_tags.add("net_slang")
                bucket = "slang"

            if not bucket:
                continue

            nk = norm_word_key(word)
            hk = kata_to_hira(nk) if RE_KANA_ONLY.match(nk) else ""

            # Duplicate check against ALL existing 219,330 words (including kana/katakana variants!)
            if nk in existing_word_keys or (hk and hk in existing_hira_keys):
                wikt_dup_by_cat[bucket] += 1
                ex_id = word_id_by_head.get(nk)
                if ex_id and not (detected_tags <= word_cats_by_id.get(ex_id, set())):
                    wikt_cat_enrichments.setdefault(ex_id, set()).update(detected_tags)
                continue

            if nk in seen_staged_word_keys or (hk and hk in seen_staged_word_keys):
                wikt_dup_by_cat[bucket] += 1
                continue

            reading = extract_wikt_reading(word, obj.get("forms") or []) or kana_by_head.get(word, "")
            if not reading and RE_KANA_ONLY.match(word):
                reading = kata_to_hira(word)

            seen_staged_word_keys.add(nk)
            if hk:
                seen_staged_word_keys.add(hk)

            wikt_new_by_cat[bucket].append({
                "kanji": word,
                "kana": reading or word,
                "posTitle": pos_title or "表現",
                "categories": sorted(list(detected_tags)),
                "defsJp": defs_jp[:4],
                "examplesJp": ex_jp[:4],
                "source": "jawiktionary",
                "license": "CC-BY-SA-4.0",
            })

    # 3. Audit Source 3: OpenJLPT (`openjlpt.sqlite` — 526 Grammar Points + 7,811 JLPT Vocab)
    print("3. Auditing Source 3: OpenJLPT (`openjlpt.sqlite` — JP fields only, zero English)...")
    oj_conn = sqlite3.connect(os.path.join(RAW_DIR, "openjlpt", "openjlpt.sqlite"))

    oj_grammar_rows = oj_conn.execute(
        "SELECT id, pattern, reading, level, formation, examples FROM grammar"
    ).fetchall()
    oj_grammar_total = len(oj_grammar_rows)
    oj_grammar_dups = 0
    oj_grammar_new: list[dict] = []
    seen_new_gkeys: set[str] = set()

    for gid_str, pat, gread, glvl_str, gform_en, gex_json in oj_grammar_rows:
        pat_clean = clean_openjlpt_pattern_to_pure_jp((pat or "").strip())
        if not pat_clean:
            continue
        lvl_num = int(str(glvl_str).replace("N", "").strip() or "3")
        gkeys = norm_grammar_keys(pat_clean)

        if any(k in existing_grammar_keys for k in gkeys) or any(k in seen_new_gkeys for k in gkeys):
            oj_grammar_dups += 1
            continue

        for k in gkeys:
            seen_new_gkeys.add(k)

        # Extract ONLY Japanese example sentences (`ja`), discarding `.en` completely!
        jp_examples = []
        try:
            raw_exs = json.loads(gex_json or "[]")
            for ex in raw_exs[:4]:
                ja_sent = (ex.get("ja") or "").strip()
                if ja_sent and RE_JP_CHAR.search(ja_sent):
                    jp_examples.append({"jp": ja_sent, "mm": ""})
        except Exception:
            pass

        # Match pure JP-JP explanation from Japanese Wiktionary if available
        nuance_jp = ""
        for k in gkeys:
            if k in wikt_grammar_nuance_map:
                nuance_jp = wikt_grammar_nuance_map[k]
                break

        oj_grammar_new.append({
            "pattern": pat_clean if pat_clean.startswith(("〜", "～")) else f"〜{pat_clean}",
            "kana": (gread or "").strip(),
            "jlpt": lvl_num,
            "formationJp": translate_openjlpt_formation_to_jp(gform_en or ""),
            "nuanceJp": nuance_jp,
            "examples": jp_examples,
            "source": "openjlpt+jawiktionary",
            "license": "CC-BY-SA-4.0",
        })

    # OpenJLPT Vocab audit (verify JLPT levels & JP examples, zero duplicates)
    oj_vocab_rows = oj_conn.execute(
        "SELECT word, reading, level, jmdict_id, examples FROM vocab"
    ).fetchall()
    oj_vocab_total = len(oj_vocab_rows)
    oj_vocab_dups = 0
    oj_vocab_jlpt_enrich: dict[int, int] = {}
    for vword, vread, vlvl, vjmdict, vex_json in oj_vocab_rows:
        nk = norm_word_key(vword)
        if nk in existing_word_keys or (vjmdict and int(vjmdict) in word_cats_by_id):
            oj_vocab_dups += 1
            wid = int(vjmdict) if (vjmdict and int(vjmdict) in word_cats_by_id) else word_id_by_head.get(nk)
            if wid and wid not in word_has_jlpt and vlvl:
                lvl_int = int(str(vlvl).replace("N", "").strip() or "0")
                if 1 <= lvl_int <= 5:
                    oj_vocab_jlpt_enrich[wid] = lvl_int

    oj_conn.close()

    # 4. Audit Source 2: Japanese WordNet (`wnjpn-*.tab.gz` — Pure Japanese definitions & examples ONLY)
    print("4. Auditing Source 2: Japanese WordNet (`wnjpn-*.tab.gz` — JP columns only)...")
    syn_defs_jp: dict[str, list[str]] = {}
    with gzip.open(os.path.join(RAW_DIR, "wnja", "wnjpn-def.tab.gz"), "rt", encoding="utf-8") as f:
        for line in f:
            parts = line.rstrip("\n").split("\t")
            # Column 3 is pure Japanese definition; Column 2 (English) is strictly ignored!
            if len(parts) >= 4 and parts[3].strip() and RE_JP_CHAR.search(parts[3]):
                syn_defs_jp.setdefault(parts[0], []).append(parts[3].strip())

    syn_ex_jp: dict[str, list[str]] = {}
    with gzip.open(os.path.join(RAW_DIR, "wnja", "wnjpn-exe.tab.gz"), "rt", encoding="utf-8") as f:
        for line in f:
            parts = line.rstrip("\n").split("\t")
            # Column 3 is pure Japanese example; Column 2 (English) is strictly ignored!
            if len(parts) >= 4 and parts[3].strip() and len(parts[3].strip()) >= 8:
                syn_ex_jp.setdefault(parts[0], []).append(parts[3].strip())

    wn_word_synsets: dict[str, list[str]] = {}
    with gzip.open(os.path.join(RAW_DIR, "wnja", "wnjpn-ok.tab.gz"), "rt", encoding="utf-8") as f:
        for line in f:
            parts = line.rstrip("\n").split("\t")
            if len(parts) >= 2:
                lemma = parts[1].strip()
                if lemma and RE_JP_CHAR.search(lemma):
                    wn_word_synsets.setdefault(lemma, []).append(parts[0])

    wn_total_unique_lemmas = len(wn_word_synsets)
    wn_dups = 0
    wn_def_enrichments: dict[int, dict] = {}
    wn_new_proverbs_idioms: list[dict] = []

    for lemma, synsets in wn_word_synsets.items():
        # Gather JP definitions & JP examples for this lemma
        d_list: list[str] = []
        e_list: list[str] = []
        pos_codes: set[str] = set()
        for syn in synsets[:5]:
            pos_codes.add(syn.split("-")[-1])
            for d in syn_defs_jp.get(syn, []):
                if d not in d_list:
                    d_list.append(d)
            for e in syn_ex_jp.get(syn, []):
                if lemma in e and e not in e_list:
                    e_list.append(e)

        if not d_list:
            continue

        nk = norm_word_key(lemma)
        hk = kata_to_hira(nk) if RE_KANA_ONLY.match(nk) else ""

        if nk in existing_word_keys or (hk and hk in existing_hira_keys):
            wn_dups += 1
            wid = word_id_by_head.get(nk)
            # Non-destructively enrich existing words that currently lack a Japanese definition (`def_jp`)!
            if wid and wid not in word_has_def_jp and wid not in wn_def_enrichments:
                wn_def_enrichments[wid] = {
                    "defsJp": d_list[:3],
                    "examplesJp": e_list[:3],
                    "source": "wnja-1.1",
                }
            continue

        if nk in seen_staged_word_keys or (hk and hk in seen_staged_word_keys):
            wn_dups += 1
            continue

        # Only add net-new WordNet items that have verifiable kana reading (pure kana or known reading)
        # AND belong to idiomatic phrases / verbal expressions / adverbs (avoiding scientific taxonomy nouns without readings!)
        if RE_KANA_ONLY.match(lemma) and ("r" in pos_codes) and len(lemma) <= 8:
            seen_staged_word_keys.add(nk)
            if hk:
                seen_staged_word_keys.add(hk)
            wn_new_proverbs_idioms.append({
                "kanji": lemma,
                "kana": kata_to_hira(lemma),
                "posTitle": "副詞",
                "categories": ["onomatopoeia"],
                "defsJp": d_list[:3],
                "examplesJp": e_list[:3],
                "source": "wnja-1.1",
                "license": "WordNet",
            })

    conn.close()

    # Build Complete Report JSON
    grammar_by_lvl_new = {f"N{lvl}": sum(1 for g in oj_grammar_new if g["jlpt"] == lvl) for lvl in [5, 4, 3, 2, 1]}

    report = {
        "existingDatabase": {
            "totalWords": total_existing_words,
            "mmTranslatedWords": existing_mm_translated,
            "wordsWithJpDefinitions": len(word_has_def_jp),
            "wordsMissingJpDefinitions": total_existing_words - len(word_has_def_jp),
            "categories": existing_cat_counts,
        },
        "sourceCounts": {
            "jawiktionary_ja_entries": wikt_total_ja,
            "wnja_unique_jp_lemmas": wn_total_unique_lemmas,
            "wnja_jp_synset_definitions": sum(len(v) for v in syn_defs_jp.values()),
            "openjlpt_grammar_points": oj_grammar_total,
            "openjlpt_jlpt_vocab": oj_vocab_total,
            "kotowaza_jepang_org": "EXCLUDED (Indonesian language site, non-JP-JP, no open license)",
        },
        "duplicatesDetectedAndBlocked": {
            "jawiktionary_category_duplicates": wikt_dup_by_cat,
            "openjlpt_grammar_duplicates": oj_grammar_dups,
            "openjlpt_vocab_duplicates": oj_vocab_dups,
            "wnja_lemma_duplicates": wn_dups,
        },
        "nonDestructiveEnrichmentsOnExistingEntries": {
            "existingWordsGainingJpDefinitionsFromWordNet": len(wn_def_enrichments),
            "existingWordsGainingCategoryTagsFromWiktionary": len(wikt_cat_enrichments),
            "existingWordsGainingVerifiedJlptLevelFromOpenJLPT": len(oj_vocab_jlpt_enrich),
        },
        "proposedNetNewUniqueEntries": {
            "A_grammar_N5_N1": len(oj_grammar_new),
            "A_grammar_by_level": grammar_by_lvl_new,
            "B_onomatopoeia": len(wikt_new_by_cat["onomatopoeia"]) + len(wn_new_proverbs_idioms),
            "C_slang_colloquial": len(wikt_new_by_cat["slang"]),
            "D_kotowaza_idioms_yoji": len(wikt_new_by_cat["kotowaza_idiom"]),
            "totalNetNewEntries": (
                len(oj_grammar_new)
                + len(wikt_new_by_cat["onomatopoeia"])
                + len(wn_new_proverbs_idioms)
                + len(wikt_new_by_cat["slang"])
                + len(wikt_new_by_cat["kotowaza_idiom"])
            ),
        },
        "samples": {
            "grammar": [g["pattern"] + f" (N{g['jlpt']})" for g in oj_grammar_new[:8]],
            "onomatopoeia": [x["kanji"] for x in (wikt_new_by_cat["onomatopoeia"] + wn_new_proverbs_idioms)[:8]],
            "slang": [x["kanji"] for x in wikt_new_by_cat["slang"][:8]],
            "kotowaza_idiom": [x["kanji"] for x in wikt_new_by_cat["kotowaza_idiom"][:8]],
        },
    }

    report_path = os.path.join(RAW_DIR, "expansion_audit_report.json")
    with open(report_path, "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)

    staged_payload = {
        "newGrammar": oj_grammar_new,
        "newWords": (
            wikt_new_by_cat["kotowaza_idiom"]
            + wikt_new_by_cat["slang"]
            + wikt_new_by_cat["onomatopoeia"]
            + wn_new_proverbs_idioms
        ),
        "enrichWordDefsJp": {str(k): v for k, v in wn_def_enrichments.items()},
        "enrichWordCategories": {str(k): sorted(list(v)) for k, v in wikt_cat_enrichments.items()},
        "enrichWordJlpt": {str(k): v for k, v in oj_vocab_jlpt_enrich.items()},
    }
    staged_path = os.path.join(RAW_DIR, "staged_expansion_payload.json.gz")
    with gzip.open(staged_path, "wt", encoding="utf-8") as gz:
        json.dump(staged_payload, gz, ensure_ascii=False)

    print("=== AUDIT COMPLETE ===")
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    run_audit()
