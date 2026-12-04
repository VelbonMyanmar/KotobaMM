import express from 'express';
import cors from 'cors';
import Database from 'better-sqlite3';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { getLanUrls, registerMobileAndTtsRoutes } from './mobileRoutes.ts';
import {
  getWordSentencePatterns,
  isJapanese,
  isKanji,
  isMyanmar,
  isRomajiOnly,
  romajiToHiragana,
} from '../src/lib/kana.ts';
import { deinflectJapanese } from '../src/lib/deinflect.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const DB_PATH = path.join(ROOT_DIR, 'data', 'kotobamm.db');

if (!fs.existsSync(DB_PATH)) {
  console.error(`Database not found at ${DB_PATH}. Run "npm run db:build" first.`);
  process.exit(1);
}

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('cache_size = -64000');

const app = express();
app.use(cors());
app.use(express.json({ limit: '2mb' }));

// Helper mappers
interface RawWordRow {
  id: number;
  kanji_primary: string;
  kana_primary: string;
  romaji: string;
  is_common: number;
  jlpt: number | null;
  pitch: string | null;
  pos_primary: string | null;
  summary_mm: string | null;
  summary_en: string | null;
  data_json?: string;
}

function mapWordSummary(row: RawWordRow) {
  return {
    id: row.id,
    kanji: row.kanji_primary,
    kana: row.kana_primary,
    romaji: row.romaji,
    isCommon: Boolean(row.is_common),
    jlpt: row.jlpt,
    pitch: row.pitch,
    posPrimary: row.pos_primary ? JSON.parse(row.pos_primary) : [],
    summaryMm: row.summary_mm || '',
    summaryEn: row.summary_en || '',
  };
}

interface RawKanjiRow {
  literal: string;
  stroke_count: number;
  grade: number | null;
  jlpt: number | null;
  freq: number | null;
  onyomi: string;
  kunyomi: string;
  nanori: string;
  meanings_en: string;
  meanings_mm: string;
  radicals: string;
  strokes_json: string | null;
}

function mapKanjiDetail(row: RawKanjiRow) {
  return {
    literal: row.literal,
    strokeCount: row.stroke_count,
    grade: row.grade,
    jlpt: row.jlpt,
    freq: row.freq,
    onyomi: JSON.parse(row.onyomi || '[]'),
    kunyomi: JSON.parse(row.kunyomi || '[]'),
    nanori: JSON.parse(row.nanori || '[]'),
    meaningsEn: JSON.parse(row.meanings_en || '[]'),
    meaningsMm: JSON.parse(row.meanings_mm || '[]'),
    radicals: JSON.parse(row.radicals || '[]'),
    strokes: row.strokes_json ? JSON.parse(row.strokes_json) : [],
  };
}

// Prepared statements for speed
const stmtExactJp = db.prepare(`
  SELECT id, kanji_primary, kana_primary, romaji, is_common, jlpt, pitch, pos_primary, summary_mm, summary_en
  FROM words
  WHERE kanji_primary = ? OR kana_primary = ?
  ORDER BY is_common DESC, COALESCE(jlpt, 0) DESC, id ASC
  LIMIT 25
`);

const stmtPrefixJp = db.prepare(`
  SELECT id, kanji_primary, kana_primary, romaji, is_common, jlpt, pitch, pos_primary, summary_mm, summary_en
  FROM words
  WHERE (kanji_primary LIKE ? OR kana_primary LIKE ?)
  ORDER BY is_common DESC, COALESCE(jlpt, 0) DESC, LENGTH(kanji_primary) ASC
  LIMIT 35
`);

const stmtRomajiExact = db.prepare(`
  SELECT id, kanji_primary, kana_primary, romaji, is_common, jlpt, pitch, pos_primary, summary_mm, summary_en
  FROM words
  WHERE romaji = ?
  ORDER BY is_common DESC, COALESCE(jlpt, 0) DESC
  LIMIT 20
`);

const stmtFts = db.prepare(`
  SELECT w.id, w.kanji_primary, w.kana_primary, w.romaji, w.is_common, w.jlpt, w.pitch, w.pos_primary, w.summary_mm, w.summary_en
  FROM words_fts f
  JOIN words w ON w.id = f.word_id
  WHERE words_fts MATCH ?
  ORDER BY w.is_common DESC, COALESCE(w.jlpt, 0) DESC, rank
  LIMIT 50
`);

const stmtMmLike = db.prepare(`
  SELECT id, kanji_primary, kana_primary, romaji, is_common, jlpt, pitch, pos_primary, summary_mm, summary_en
  FROM words
  WHERE summary_mm LIKE ?
  ORDER BY
    CASE WHEN summary_mm = ? THEN 0
         WHEN summary_mm LIKE ? THEN 1
         ELSE 2 END,
    is_common DESC,
    COALESCE(jlpt, 0) DESC,
    LENGTH(summary_mm) ASC
  LIMIT 45
`);

const stmtKanjiByLiteral = db.prepare(`SELECT * FROM kanji WHERE literal = ?`);

// 1. Database Stats & Featured Home Data
app.get('/api/stats', (_req, res) => {
  const wordCount = (db.prepare(`SELECT COUNT(*) AS c FROM words`).get() as { c: number }).c;
  const mmWordCount = (
    db.prepare(`SELECT COUNT(*) AS c FROM words WHERE summary_mm != ''`).get() as { c: number }
  ).c;
  const kanjiCount = (db.prepare(`SELECT COUNT(*) AS c FROM kanji`).get() as { c: number }).c;
  const strokeCount = (
    db.prepare(`SELECT COUNT(*) AS c FROM kanji WHERE strokes_json IS NOT NULL`).get() as {
      c: number;
    }
  ).c;
  const sentenceCount = (
    db.prepare(`SELECT COUNT(*) AS c FROM sentences`).get() as { c: number }
  ).c;

  // Word of the day (deterministic by day of year from N5-N3 common words with Myanmar meanings)
  const daySeed = Math.floor(Date.now() / 86400000) % 400;
  const featured = db
    .prepare(
      `SELECT id, kanji_primary, kana_primary, romaji, is_common, jlpt, pitch, pos_primary, summary_mm, summary_en
       FROM words
       WHERE is_common = 1 AND jlpt IN (5, 4, 3) AND summary_mm != '' AND kanji_primary != kana_primary
       LIMIT 6 OFFSET ?`
    )
    .all(daySeed) as RawWordRow[];

  res.json({
    wordCount,
    mmWordCount,
    kanjiCount,
    strokeCount,
    sentenceCount,
    featured: featured.map(mapWordSummary),
  });
});

// 2. Smart Multi-Script Search (JP / Kana / Romaji / Myanmar / English + De-inflection)
app.get('/api/search', (req, res) => {
  const rawQuery = String(req.query.q || '').trim();
  const limit = Math.min(Number(req.query.limit) || 40, 80);

  if (!rawQuery) {
    res.json({ query: '', words: [], kanjiMatches: [] });
    return;
  }

  const seenIds = new Set<number>();
  const results: Array<ReturnType<typeof mapWordSummary> & { deinflectChain?: unknown }> = [];

  const addRows = (
    rows: RawWordRow[],
    chain?: { fromSurface: string; reasons: string[]; reasonsMm: string[] }
  ) => {
    for (const r of rows) {
      if (!seenIds.has(r.id)) {
        seenIds.add(r.id);
        const mapped = mapWordSummary(r);
        results.push(chain ? { ...mapped, deinflectChain: chain } : mapped);
        if (results.length >= limit) break;
      }
    }
  };

  let convertedKana: string | undefined;
  let deinflectedTerms: Array<{ term: string; reasons: string[]; reasonsMm: string[] }> = [];

  // Case A: Myanmar script search (Prioritize exact & primary gloss matches before FTS!)
  if (isMyanmar(rawQuery)) {
    const mmRows = stmtMmLike.all(
      `%${rawQuery}%`,
      rawQuery,
      `${rawQuery}၊%`
    ) as RawWordRow[];
    addRows(mmRows);

    if (results.length < limit) {
      const cleanFts = rawQuery.replace(/["'*^()-]/g, ' ').trim();
      if (cleanFts) {
        try {
          const ftsRows = stmtFts.all(`"${cleanFts}"*`) as RawWordRow[];
          addRows(ftsRows);
        } catch {
          // Ignore
        }
      }
    }

    const kanjiMatches = (
      db
        .prepare(
          `SELECT * FROM kanji WHERE meanings_mm LIKE ? ORDER BY COALESCE(jlpt, 0) DESC, COALESCE(freq, 9999) ASC LIMIT 10`
        )
        .all(`%${rawQuery}%`) as RawKanjiRow[]
    ).map(mapKanjiDetail);

    res.json({ query: rawQuery, words: results.slice(0, limit), kanjiMatches });
    return;
  }

  // Case B: Japanese script (Kanji / Hiragana / Katakana)
  if (isJapanese(rawQuery)) {
    // 1. Exact matches first
    addRows(stmtExactJp.all(rawQuery, rawQuery) as RawWordRow[]);

    // 2. De-inflected verb/adjective root matches!
    const cands = deinflectJapanese(rawQuery);
    deinflectedTerms = cands;
    for (const cand of cands) {
      if (results.length >= limit) break;
      const dRows = stmtExactJp.all(cand.term, cand.term) as RawWordRow[];
      if (dRows.length > 0) {
        addRows(dRows, {
          fromSurface: rawQuery,
          reasons: cand.reasons,
          reasonsMm: cand.reasonsMm,
        });
      }
    }

    // 3. Prefix matches
    if (results.length < limit) {
      addRows(stmtPrefixJp.all(`${rawQuery}%`, `${rawQuery}%`) as RawWordRow[]);
    }

    // 4. FTS5 fallback for compound substrings
    if (results.length < limit) {
      const clean = rawQuery.replace(/["'*^()-]/g, ' ').trim();
      if (clean) {
        try {
          addRows(stmtFts.all(`"${clean}"*`) as RawWordRow[]);
        } catch {
          // Ignore malformed FTS
        }
      }
    }

    // Extract Kanji characters in query for quick Kanji cards
    const uniqueKanji = Array.from(new Set(Array.from(rawQuery).filter(isKanji)));
    const kanjiMatches = uniqueKanji
      .map((ch) => stmtKanjiByLiteral.get(ch) as RawKanjiRow | undefined)
      .filter((r): r is RawKanjiRow => Boolean(r))
      .map(mapKanjiDetail);

    res.json({
      query: rawQuery,
      deinflectedTerms: deinflectedTerms.filter((d) =>
        results.some((w) => w.kanji === d.term || w.kana === d.term)
      ),
      words: results.slice(0, limit),
      kanjiMatches,
    });
    return;
  }

  // Case C: Romaji OR English query!
  if (isRomajiOnly(rawQuery)) {
    const qLow = rawQuery.toLowerCase();
    const hira = romajiToHiragana(qLow);
    if (isJapanese(hira)) {
      convertedKana = hira;
    }

    // 1. Exact Romaji reading match (e.g. "taberu", "sakura", "konnichiwa")
    addRows(stmtRomajiExact.all(qLow) as RawWordRow[]);

    // 2. De-inflected Romaji! (e.g. "tabemashita" -> "たべました" -> "たべる")
    if (convertedKana) {
      const cands = deinflectJapanese(convertedKana);
      for (const cand of cands) {
        const dRows = stmtExactJp.all(cand.term, cand.term) as RawWordRow[];
        if (dRows.length > 0) {
          deinflectedTerms.push(cand);
          addRows(dRows, {
            fromSurface: `${rawQuery} (${convertedKana})`,
            reasons: cand.reasons,
            reasonsMm: cand.reasonsMm,
          });
        }
      }
    }

    // 3. Exact/high-relevance English gloss & Romaji FTS5 match
    const tokens = qLow
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(Boolean);
    if (tokens.length > 0) {
      try {
        const ftsExpr = tokens.map((t) => `"${t}"*`).join(' AND ');
        const ftsRows = stmtFts.all(ftsExpr) as RawWordRow[];
        // Re-rank so exact English headword ("eat" -> "to eat", "water" -> "water") wins!
        ftsRows.sort((a, b) => {
          const aExact =
            a.summary_en?.toLowerCase() === qLow ||
            a.summary_en?.toLowerCase() === `to ${qLow}` ||
            a.summary_en
              ?.toLowerCase()
              .split('; ')
              .some((s) => s === qLow || s === `to ${qLow}`)
              ? 1
              : 0;
          const bExact =
            b.summary_en?.toLowerCase() === qLow ||
            b.summary_en?.toLowerCase() === `to ${qLow}` ||
            b.summary_en
              ?.toLowerCase()
              .split('; ')
              .some((s) => s === qLow || s === `to ${qLow}`)
              ? 1
              : 0;
          if (aExact !== bExact) return bExact - aExact;
          if (a.is_common !== b.is_common) return b.is_common - a.is_common;
          return (b.jlpt || 0) - (a.jlpt || 0);
        });
        addRows(ftsRows);
      } catch {
        // Ignore
      }
    }

    // 4. Romaji prefix match
    if (results.length < limit && convertedKana) {
      addRows(stmtPrefixJp.all(`${convertedKana}%`, `${convertedKana}%`) as RawWordRow[]);
    }

    const kanjiMatches = (
      db
        .prepare(
          `SELECT * FROM kanji WHERE LOWER(meanings_en) LIKE ? ORDER BY COALESCE(jlpt, 0) DESC, COALESCE(freq, 9999) ASC LIMIT 8`
        )
        .all(`%"${qLow}"%`) as RawKanjiRow[]
    ).map(mapKanjiDetail);

    res.json({
      query: rawQuery,
      convertedKana,
      deinflectedTerms,
      words: results.slice(0, limit),
      kanjiMatches,
    });
    return;
  }

  res.json({ query: rawQuery, words: [], kanjiMatches: [] });
});

// 3. Full Word Detail (with KanjiVG stroke SVGs, Parallel JP-MM Sentences, and AI Cache)
app.get('/api/word/:id', (req, res) => {
  const id = Number(req.params.id);
  const row = db.prepare(`SELECT * FROM words WHERE id = ?`).get(id) as RawWordRow | undefined;
  if (!row || !row.data_json) {
    res.status(404).json({ error: 'Word not found' });
    return;
  }

  const parsed = JSON.parse(row.data_json);
  const summary = mapWordSummary(row);

  // Gather all Kanji characters in primary & secondary kanji forms (plus kana if kana-only!)
  const charSource = (parsed.kanji && parsed.kanji.length > 0 ? parsed.kanji[0] : row.kanji_primary) as string;
  const kanjiLiterals = Array.from(new Set(Array.from(charSource).filter(isKanji)));
  // If word has no kanji (e.g. ありがとう), show stroke orders for its unique kana characters (up to 6)!
  const strokeTargets =
    kanjiLiterals.length > 0
      ? kanjiLiterals
      : Array.from(new Set(Array.from(row.kana_primary))).slice(0, 6);

  const kanjiDetails = strokeTargets
    .map((lit) => stmtKanjiByLiteral.get(lit) as RawKanjiRow | undefined)
    .filter((k): k is RawKanjiRow => Boolean(k))
    .map(mapKanjiDetail);

  // Find direct Japanese-Myanmar parallel sentences matching ONLY exact word/conjugation forms!
  const patterns = getWordSentencePatterns(row.kanji_primary, summary.posPrimary);
  const whereClause = patterns.map(() => `jp LIKE ?`).join(' OR ');
  const parallelRows = db
    .prepare(`SELECT jp, mm, en, source FROM sentences WHERE ${whereClause} LIMIT 8`)
    .all(...patterns.map((p) => `%${p}%`)) as Array<{
    jp: string;
    mm: string;
    en: string;
    source: string;
  }>;

  // Check AI cache
  const aiRow = db
    .prepare(`SELECT enriched_json FROM ai_cache WHERE word_id = ?`)
    .get(id) as { enriched_json: string } | undefined;

  res.json({
    ...summary,
    kanjiForms: parsed.kanji || [],
    kanaForms: parsed.kana || [],
    defsJp: parsed.defsJp || [],
    senses: parsed.senses || [],
    kanjiDetails,
    parallelSentences: parallelRows,
    aiEnriched: aiRow ? JSON.parse(aiRow.enriched_json) : null,
  });
});

// 4. Full Kanji Detail + Common Words Using This Kanji
app.get('/api/kanji/:literal', (req, res) => {
  const lit = String(req.params.literal || '').trim()[0];
  if (!lit) {
    res.status(400).json({ error: 'Missing kanji literal' });
    return;
  }
  const row = stmtKanjiByLiteral.get(lit) as RawKanjiRow | undefined;
  if (!row) {
    res.status(404).json({ error: 'Kanji not found' });
    return;
  }

  const relatedWords = (
    db
      .prepare(
        `SELECT id, kanji_primary, kana_primary, romaji, is_common, jlpt, pitch, pos_primary, summary_mm, summary_en
         FROM words
         WHERE kanji_primary LIKE ?
         ORDER BY is_common DESC, COALESCE(jlpt, 0) DESC, LENGTH(kanji_primary) ASC
         LIMIT 24`
      )
      .all(`%${lit}%`) as RawWordRow[]
  ).map(mapWordSummary);

  res.json({
    ...mapKanjiDetail(row),
    relatedWords,
  });
});

// 5. Radicals List & Multi-Radical Intersection Search
const allRadicalsCache = (
  db
    .prepare(`SELECT radical, stroke_count, kanji_list FROM radicals ORDER BY stroke_count ASC`)
    .all() as Array<{ radical: string; stroke_count: number; kanji_list: string }>
).map((r) => ({
  radical: r.radical,
  strokeCount: r.stroke_count,
  kanjiSet: new Set<string>(JSON.parse(r.kanji_list)),
}));

app.get('/api/radicals', (_req, res) => {
  res.json(
    allRadicalsCache.map((r) => ({
      radical: r.radical,
      strokeCount: r.strokeCount,
      count: r.kanjiSet.size,
    }))
  );
});

const RADICAL_VARIANT_TO_KRAD: Record<string, string> = {
  '氵': '汁',
  '亻': '化',
  '扌': '扎',
  '忄': '忙',
  '艹': '艾',
  '辶': '込',
  '刂': '刈',
  '犭': '犯',
  '礻': '礼',
  '衤': '初',
  '罒': '買',
  '⺌': '尚',
};

app.post('/api/radicals/search', (req, res) => {
  const rawSelected: string[] = Array.isArray(req.body?.radicals) ? req.body.radicals : [];
  const selected = rawSelected.map((r) => RADICAL_VARIANT_TO_KRAD[r] || r);
  if (selected.length === 0) {
    res.json({ kanji: [], compatibleRadicals: allRadicalsCache.map((r) => r.radical) });
    return;
  }

  let intersection: Set<string> | null = null;
  for (const rad of selected) {
    const entry = allRadicalsCache.find((r) => r.radical === rad);
    if (!entry) {
      intersection = new Set();
      break;
    }
    if (intersection === null) {
      intersection = new Set(entry.kanjiSet);
    } else {
      const next = new Set<string>();
      for (const k of intersection) {
        if (entry.kanjiSet.has(k)) next.add(k);
      }
      intersection = next;
    }
  }

  const matchedLiterals = Array.from(intersection || []);
  const compatibleRadicals: string[] = [];
  for (const r of allRadicalsCache) {
    for (const k of matchedLiterals) {
      if (r.kanjiSet.has(k)) {
        compatibleRadicals.push(r.radical);
        break;
      }
    }
  }

  const kanjiDetails = matchedLiterals
    .slice(0, 160)
    .map((lit) => stmtKanjiByLiteral.get(lit) as RawKanjiRow | undefined)
    .filter((k): k is RawKanjiRow => Boolean(k))
    .map(mapKanjiDetail)
    .sort((a, b) => a.strokeCount - b.strokeCount || (a.freq || 9999) - (b.freq || 9999));

  res.json({
    kanji: kanjiDetails.slice(0, 100),
    totalMatches: matchedLiterals.length,
    compatibleRadicals,
  });
});

// 6. JLPT N5-N1 Explorer (Vocabulary & Kanji)
app.get('/api/jlpt/:level', (req, res) => {
  const level = Number(req.params.level);
  if (![1, 2, 3, 4, 5].includes(level)) {
    res.status(400).json({ error: 'Invalid JLPT level' });
    return;
  }
  const type = req.query.type === 'kanji' ? 'kanji' : 'words';
  const offset = Math.max(0, Number(req.query.offset) || 0);
  const limit = Math.min(100, Math.max(10, Number(req.query.limit) || 48));
  const filter = String(req.query.q || '').trim();

  if (type === 'kanji') {
    const total = (
      db.prepare(`SELECT COUNT(*) AS c FROM kanji WHERE jlpt = ?`).get(level) as { c: number }
    ).c;
    const rows = db
      .prepare(
        `SELECT * FROM kanji WHERE jlpt = ?
         ORDER BY COALESCE(freq, 9999) ASC, stroke_count ASC
         LIMIT ? OFFSET ?`
      )
      .all(level, limit, offset) as RawKanjiRow[];
    res.json({ total, items: rows.map(mapKanjiDetail) });
    return;
  }

  if (filter) {
    const like = `%${filter}%`;
    const rows = db
      .prepare(
        `SELECT id, kanji_primary, kana_primary, romaji, is_common, jlpt, pitch, pos_primary, summary_mm, summary_en
         FROM words
         WHERE jlpt = ? AND (kanji_primary LIKE ? OR kana_primary LIKE ? OR romaji LIKE ? OR summary_mm LIKE ? OR summary_en LIKE ?)
         ORDER BY is_common DESC, id ASC
         LIMIT ? OFFSET ?`
      )
      .all(level, like, like, like, like, like, limit, offset) as RawWordRow[];
    res.json({ total: rows.length, items: rows.map(mapWordSummary) });
    return;
  }

  const total = (
    db.prepare(`SELECT COUNT(*) AS c FROM words WHERE jlpt = ?`).get(level) as { c: number }
  ).c;
  const rows = db
    .prepare(
      `SELECT id, kanji_primary, kana_primary, romaji, is_common, jlpt, pitch, pos_primary, summary_mm, summary_en
       FROM words
       WHERE jlpt = ?
       ORDER BY is_common DESC, CASE WHEN summary_mm != '' THEN 0 ELSE 1 END, id ASC
       LIMIT ? OFFSET ?`
    )
    .all(level, limit, offset) as RawWordRow[];

  res.json({ total, items: rows.map(mapWordSummary) });
});

// 7. Offline Core Pack Download (JLPT N5-N3 + Top Common Words + N5-N3 Kanji with Stroke Vectors)
app.get('/api/offline-pack', (_req, res) => {
  const words = (
    db
      .prepare(
        `SELECT id, kanji_primary, kana_primary, romaji, is_common, jlpt, pitch, pos_primary, summary_mm, summary_en
         FROM words
         WHERE jlpt IN (5, 4, 3) OR (is_common = 1 AND summary_mm != '')
         ORDER BY COALESCE(jlpt, 0) DESC, is_common DESC
         LIMIT 10000`
      )
      .all() as RawWordRow[]
  ).map(mapWordSummary);

  const kanji = (
    db
      .prepare(`SELECT * FROM kanji WHERE jlpt IN (5, 4, 3) OR freq <= 1000 LIMIT 1200`)
      .all() as RawKanjiRow[]
  ).map(mapKanjiDetail);

  res.json({ words, kanji });
});

// 8. On-Demand Gemini AI Myanmar Definition & Example Enrichment (with SQLite Caching!)
app.post('/api/ai/enrich', async (req, res) => {
  try {
    const { wordId, apiKey, model = 'gemini-2.5-flash' } = req.body || {};
    if (!apiKey || typeof apiKey !== 'string') {
      res.status(400).json({ error: 'Settings ထဲတွင် Gemini API Key ထည့်သွင်းပေးပါ။' });
      return;
    }

    const row = db.prepare(`SELECT * FROM words WHERE id = ?`).get(Number(wordId)) as
      | RawWordRow
      | undefined;
    if (!row || !row.data_json) {
      res.status(404).json({ error: 'Word not found' });
      return;
    }

    const parsed = JSON.parse(row.data_json);
    const prompt = `You are a master Japanese-Myanmar (Burmese) lexicographer building a Takoboto-grade dictionary for Myanmar learners.
Analyze the following Japanese dictionary entry and return ONLY valid JSON in Myanmar Unicode (Pyidaungsu/Standard Unicode, NEVER Zawgyi).

Word: ${row.kanji_primary}
Reading: ${row.kana_primary}
Existing Senses (JSON): ${JSON.stringify(parsed.senses.slice(0, 5))}

Return JSON matching this exact schema:
{
  "summaryMm": "Concise, natural Myanmar meanings separated by ၊ (e.g. စားသည်၊ သုံးဆောင်သည်)",
  "nuanceMm": "2-3 sentences in clear Burmese explaining practical usage, politeness/register, particle usage (を/に/が/で), and tips for Myanmar learners.",
  "collocations": [
    { "jp": "Short common phrase", "reading": "hiragana reading", "mm": "Myanmar meaning" }
  ],
  "sensesMm": [
    {
      "senseIndex": 0,
      "glossMm": ["Myanmar meaning 1", "Myanmar meaning 2"],
      "usageMm": "Practical Burmese usage note for this specific sense"
    }
  ],
  "examples": [
    {
      "jp": "Natural Japanese example sentence using this word",
      "reading": "Full hiragana reading of sentence",
      "mm": "Accurate, natural Myanmar translation",
      "en": "English meaning"
    }
  ]
}
Include 3 collocations and 3 practical example sentences.`;

    const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(apiKey.trim())}`;

    const aiResp = await fetch(geminiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.25,
        },
      }),
    });

    if (!aiResp.ok) {
      const errBody = await aiResp.text();
      res.status(aiResp.status).json({
        error: `Gemini API Error (${aiResp.status}): API Key သို့မဟုတ် Model ကို ပြန်စစ်ဆေးပါ။`,
        details: errBody.slice(0, 300),
      });
      return;
    }

    const aiJson = (await aiResp.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = aiJson.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const enriched = JSON.parse(rawText);

    // Save permanently in SQLite ai_cache & upgrade summary_mm if previously empty!
    db.prepare(
      `INSERT OR REPLACE INTO ai_cache (word_id, enriched_json, updated_at) VALUES (?, ?, datetime('now'))`
    ).run(row.id, JSON.stringify(enriched));

    if (enriched.summaryMm && (!row.summary_mm || row.summary_mm.trim() === '')) {
      db.prepare(`UPDATE words SET summary_mm = ? WHERE id = ?`).run(
        enriched.summaryMm,
        row.id
      );
    }

    res.json(enriched);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'AI enrichment failed',
    });
  }
});

const PORT = Number(process.env.PORT) || 3001;
const { startTunnel } = registerMobileAndTtsRoutes(app, ROOT_DIR, PORT);

// Serve built PWA static frontend in production
const DIST_DIR = path.join(ROOT_DIR, 'dist');
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR, { dotfiles: 'allow' }));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(DIST_DIR, 'index.html'), { dotfiles: 'allow' });
  });
}

app.listen(PORT, '0.0.0.0', () => {
  const lans = getLanUrls(PORT);
  console.log(`KotobaMM API Server running on http://localhost:${PORT}`);
  if (lans.length > 0) {
    console.log(`LAN Mobile Access: ${lans.join(', ')}`);
  }
  startTunnel();
});
