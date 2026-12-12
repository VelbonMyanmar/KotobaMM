# -*- coding: utf-8 -*-
"""
Incremental Safe Corpus Sync (`scripts/sync_latest_corpus.py`):
Downloads the latest official `jmdict-simplified` release from GitHub,
extracts ONLY pure Japanese headwords, readings, POS, category tags (`on-mim`, `proverb`, `yoji`, `id`, `net-sl`, `sl`, `m-sl`, `col`),
and authentic Japanese example sentences (ZERO English glosses!),
and safely inserts brand-new words or updates category tags WITHOUT overwriting
any existing Myanmar translations (`summary_mm`, `def_jp`, `ai_cache`).
"""

import io
import json
import os
import sqlite3
import sys
import tarfile
import urllib.request
import zipfile

sys.stdout.reconfigure(encoding="utf-8")

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DB_PATH = os.path.join(BASE_DIR, "data", "kotobamm.db")
RAW_DIR = os.path.join(BASE_DIR, "data", "raw")
GITHUB_LATEST_API = "https://api.github.com/repos/scriptin/jmdict-simplified/releases/latest"

POS_MM_MAP = {
    "n": "နာမ် (名詞)",
    "vs": "する-ကြိယာ (サ変動詞)",
    "v1": "Ichidan ကြိယာ (一段動詞)",
    "v5u": "Godan ကြိယာ (五段動詞)",
    "v5k": "Godan ကြိယာ (五段動詞)",
    "v5s": "Godan ကြိယာ (五段動詞)",
    "v5t": "Godan ကြိယာ (五段動詞)",
    "v5r": "Godan ကြိယာ (五段動詞)",
    "v5m": "Godan ကြိယာ (五段動詞)",
    "v5n": "Godan ကြိယာ (五段動詞)",
    "v5g": "Godan ကြိယာ (五段動詞)",
    "v5b": "Godan ကြိယာ (五段動詞)",
    "adj-i": "い-နာမဝိသေသန (い形容詞)",
    "adj-na": "な-နာမဝိသေသန (な形容詞)",
    "adv": "ကြိယာဝိသေသန (副詞)",
    "adv-to": "と-ကြိယာဝိသေသန (副詞)",
    "exp": "တွဲဖက်အသုံးအနှုန်း (表現)",
    "prt": "ဝိဘတ် (助詞)",
    "int": "အာမေဍိတ် (感動詞)",
}


def extract_cats(senses_raw):
    if not senses_raw:
        return ""
    cats = set()
    s0 = senses_raw[0]
    m0 = set(s0.get("misc", []))
    p0 = set(s0.get("partOfSpeech", []))
    top2 = set(m0)
    if len(senses_raw) > 1:
        top2.update(senses_raw[1].get("misc", []))

    if "on-mim" in m0 or ("on-mim" in top2 and "adv-to" in p0):
        cats.add("onomatopoeia")
    if "proverb" in top2:
        cats.add("kotowaza")
    if "yoji" in m0:
        cats.add("yoji")
    if "id" in m0 and "exp" in p0:
        cats.add("idiom")
    if "net-sl" in m0 or ("net-sl" in top2 and len(senses_raw) <= 2):
        cats.update(["slang", "net_slang"])
    if "m-sl" in m0:
        cats.update(["slang", "manga_slang"])
    if "sl" in m0 or "vulg" in m0:
        cats.update(["slang", "street_slang"])
    if "col" in m0:
        cats.update(["slang", "colloquial"])
    return "," + ",".join(sorted(cats)) + "," if cats else ""


def load_latest_jmdict_json():
    req = urllib.request.Request(
        GITHUB_LATEST_API,
        headers={"User-Agent": "KotobaMM-Dictionary-Sync/1.0"},
    )
    with urllib.request.urlopen(req, timeout=25) as resp:
        rel = json.loads(resp.read().decode("utf-8"))

    tag_name = rel.get("tag_name", "latest")
    assets = rel.get("assets", [])

    # Prefer jmdict-examples-eng-*.json.zip or .tgz (we strip all English and keep only JP + tags + JP sentences!)
    target_asset = None
    for pattern in ["jmdict-examples-eng-", "jmdict-eng-"]:
        for a in assets:
            name = a.get("name", "")
            if name.startswith(pattern) and ("common" not in name) and (name.endswith(".zip") or name.endswith(".tgz")):
                target_asset = a
                break
        if target_asset:
            break

    if not target_asset:
        raise RuntimeError("GitHub release asset ရှာမတွေ့ပါ။")

    dl_url = target_asset["browser_download_url"]
    name = target_asset["name"]
    dl_req = urllib.request.Request(dl_url, headers={"User-Agent": "KotobaMM-Dictionary-Sync/1.0"})
    with urllib.request.urlopen(dl_req, timeout=120) as dl_resp:
        blob = dl_resp.read()

    if name.endswith(".zip"):
        # Also update local cached zip for offline reference
        os.makedirs(RAW_DIR, exist_ok=True)
        local_zip = os.path.join(RAW_DIR, "jmdict_examples.json.zip")
        with open(local_zip, "wb") as f:
            f.write(blob)
        with zipfile.ZipFile(io.BytesIO(blob)) as zf:
            return tag_name, json.loads(zf.read(zf.namelist()[0]))
    else:
        with tarfile.open(fileobj=io.BytesIO(blob), mode="r:gz") as tf:
            member = next(m for m in tf.getmembers() if m.isfile() and m.name.endswith(".json"))
            extracted = tf.extractfile(member)
            if not extracted:
                raise RuntimeError("Archive ထဲတွင် JSON မပါဝင်ပါ။")
            return tag_name, json.loads(extracted.read())


def sync_corpus():
    tag_name, raw = load_latest_jmdict_json()
    words = raw.get("words", [])

    conn = sqlite3.connect(DB_PATH)
    conn.execute("PRAGMA journal_mode = WAL")

    existing_ids = {r[0] for r in conn.execute("SELECT id FROM words").fetchall()}
    new_words = []
    new_fts = []
    cat_updates = []

    for w in words:
        try:
            wid = int(w["id"])
        except (KeyError, ValueError):
            continue

        senses_raw = w.get("sense", [])
        cat_str = extract_cats(senses_raw)

        if wid in existing_ids:
            if cat_str:
                cat_updates.append((cat_str, wid))
            continue

        # Brand new word! Build pure Japanese entry (ZERO English!)
        kanji_list = [k["text"] for k in w.get("kanji", []) if k.get("text")]
        kana_list = [k["text"] for k in w.get("kana", []) if k.get("text")]
        if not kana_list and not kanji_list:
            continue

        kanji_primary = kanji_list[0] if kanji_list else kana_list[0]
        kana_primary = kana_list[0] if kana_list else kanji_primary
        is_common = 1 if any(k.get("common") for k in w.get("kanji", []) + w.get("kana", [])) else 0

        senses_clean = []
        pos_primary = []
        for s in senses_raw:
            pos = s.get("partOfSpeech", [])
            if not pos_primary and pos:
                pos_primary = [POS_MM_MAP.get(p, p) for p in pos[:2]]
            jp_examples = []
            for ex in s.get("examples", [])[:3]:
                for sent in ex.get("sentences", []):
                    if sent.get("land") == "jpn" or sent.get("lang") == "jpn":
                        if sent.get("text"):
                            jp_examples.append({"jp": sent["text"], "mm": ""})
            senses_clean.append({
                "pos": pos,
                "posMm": [POS_MM_MAP.get(p, p) for p in pos],
                "misc": s.get("misc", []),
                "glossEn": [],
                "glossMm": [],
                "usageMm": "",
                "examples": jp_examples,
            })

        data_obj = {
            "kanji": kanji_list or [kanji_primary],
            "kana": kana_list or [kana_primary],
            "defsJp": [],
            "wiktExamples": [],
            "senses": senses_clean,
        }

        new_words.append((
            wid,
            kanji_primary,
            kana_primary,
            "",
            is_common,
            None,
            None,
            json.dumps(pos_primary, ensure_ascii=False),
            "",
            "",
            json.dumps(data_obj, ensure_ascii=False),
            "",
            cat_str,
        ))
        new_fts.append((wid, " ".join(kanji_list), " ".join(kana_list), "", ""))

    with conn:
        if new_words:
            conn.executemany(
                """
                INSERT OR IGNORE INTO words
                (id, kanji_primary, kana_primary, romaji, is_common, jlpt, pitch, pos_primary, summary_mm, summary_en, data_json, def_jp, categories)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                new_words,
            )
            conn.executemany(
                "INSERT INTO words_fts (word_id, kanji_forms, kana_forms, romaji, gloss_mm, gloss_en) VALUES (?, ?, ?, ?, ?, '')",
                new_fts,
            )
        if cat_updates:
            conn.executemany(
                "UPDATE words SET categories = ? WHERE id = ? AND (categories IS NULL OR categories = '')",
                cat_updates,
            )

    conn.close()
    print(json.dumps({
        "ok": True,
        "release": tag_name,
        "newWordsAdded": len(new_words),
        "categoriesUpdated": len(cat_updates),
    }, ensure_ascii=False))


if __name__ == "__main__":
    sync_corpus()
