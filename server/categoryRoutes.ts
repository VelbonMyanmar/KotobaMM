import type { Express } from 'express';
import type Database from 'better-sqlite3';
import { spawn } from 'node:child_process';
import path from 'node:path';

interface RawGrammarRow {
  id: number;
  pattern: string;
  kana: string;
  jlpt: number;
  formation_jp: string;
  meaning_mm: string;
  explanation_mm: string;
  nuance_jp: string;
  examples_json: string;
}

function mapGrammarRow(r: RawGrammarRow) {
  let examples: Array<{ jp: string; mm: string }> = [];
  try {
    examples = JSON.parse(r.examples_json || '[]');
  } catch {
    examples = [];
  }
  return {
    id: r.id,
    pattern: r.pattern,
    kana: r.kana || '',
    jlpt: r.jlpt,
    formationJp: r.formation_jp || '',
    meaningMm: r.meaning_mm || '',
    explanationMm: r.explanation_mm || '',
    nuanceJp: r.nuance_jp || '',
    examples,
  };
}

export function registerCategoryRoutes(app: Express, db: Database.Database, rootDir: string) {
  // Ensure schema exists even if server started before upgrade script
  db.exec(`
    CREATE TABLE IF NOT EXISTS grammar_points (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      pattern TEXT NOT NULL UNIQUE,
      kana TEXT DEFAULT '',
      jlpt INTEGER NOT NULL DEFAULT 5,
      formation_jp TEXT DEFAULT '',
      meaning_mm TEXT DEFAULT '',
      explanation_mm TEXT DEFAULT '',
      nuance_jp TEXT DEFAULT '',
      examples_json TEXT DEFAULT '[]',
      source TEXT DEFAULT 'jlpt_core',
      updated_at TEXT DEFAULT (datetime('now'))
    );
  `);

  const countCat = (tag: string) =>
    (
      db
        .prepare(`SELECT COUNT(*) AS c FROM words WHERE categories LIKE ?`)
        .get(`%,${tag},%`) as { c: number }
    ).c;

  // 1. Summary counts for Grammar, Onomatopoeia, Kotowaza/Idioms, and Slang
  app.get('/api/categories/summary', (_req, res) => {
    const grammarTotal = (
      db.prepare(`SELECT COUNT(*) AS c FROM grammar_points`).get() as { c: number }
    ).c;
    const lvlRows = db
      .prepare(`SELECT jlpt, COUNT(*) AS c FROM grammar_points GROUP BY jlpt`)
      .all() as Array<{ jlpt: number; c: number }>;
    const grammarByLevel: Record<string, number> = { '5': 0, '4': 0, '3': 0, '2': 0, '1': 0 };
    for (const r of lvlRows) {
      grammarByLevel[String(r.jlpt)] = r.c;
    }

    const kotowazaAllTotal = (
      db
        .prepare(
          `SELECT COUNT(*) AS c FROM words
           WHERE categories LIKE '%,kotowaza,%'
              OR categories LIKE '%,yoji,%'
              OR categories LIKE '%,idiom,%'`
        )
        .get() as { c: number }
    ).c;

    res.json({
      grammarTotal,
      grammarByLevel,
      onomatopoeiaTotal: countCat('onomatopoeia'),
      kotowazaAllTotal,
      kotowazaSub: {
        kotowaza: countCat('kotowaza'),
        yoji: countCat('yoji'),
        idiom: countCat('idiom'),
      },
      slangAllTotal: countCat('slang'),
      slangSub: {
        net_slang: countCat('net_slang'),
        street_slang: countCat('street_slang'),
        manga_slang: countCat('manga_slang'),
        colloquial: countCat('colloquial'),
      },
    });
  });

  // 2. Browse & Search Categorized Words (Onomatopoeia / Kotowaza / Slang)
  app.get('/api/categories/words', (req, res) => {
    const cat = String(req.query.cat || 'onomatopoeia');
    const sub = String(req.query.sub || 'all');
    const q = String(req.query.q || '').trim();
    const offset = Math.max(0, Number(req.query.offset) || 0);
    const limit = Math.min(80, Math.max(10, Number(req.query.limit) || 48));

    let catClause = `w.categories LIKE '%,onomatopoeia,%'`;
    if (cat === 'kotowaza') {
      if (sub === 'kotowaza') catClause = `w.categories LIKE '%,kotowaza,%'`;
      else if (sub === 'yoji') catClause = `w.categories LIKE '%,yoji,%'`;
      else if (sub === 'idiom') catClause = `w.categories LIKE '%,idiom,%'`;
      else {
        catClause = `(w.categories LIKE '%,kotowaza,%' OR w.categories LIKE '%,yoji,%' OR w.categories LIKE '%,idiom,%')`;
      }
    } else if (cat === 'slang') {
      if (['net_slang', 'street_slang', 'manga_slang', 'colloquial'].includes(sub)) {
        catClause = `w.categories LIKE '%,${sub},%'`;
      } else {
        catClause = `w.categories LIKE '%,slang,%'`;
      }
    }

    const params: Array<string | number> = [];
    let searchClause = '';
    if (q) {
      searchClause = ` AND (w.kanji_primary LIKE ? OR w.kana_primary LIKE ? OR w.romaji LIKE ? OR w.summary_mm LIKE ? OR w.def_jp LIKE ?)`;
      const like = `%${q}%`;
      params.push(like, like, like, like, like);
    }

    const total = (
      db
        .prepare(`SELECT COUNT(*) AS c FROM words w WHERE ${catClause}${searchClause}`)
        .get(...params) as { c: number }
    ).c;

    const rows = db
      .prepare(
        `SELECT w.id, w.kanji_primary, w.kana_primary, w.romaji, w.is_common, w.jlpt, w.pitch,
                w.pos_primary, w.summary_mm, w.def_jp, COALESCE(w.categories, '') AS categories
         FROM words w
         WHERE ${catClause}${searchClause}
         ORDER BY
           CASE
             WHEN w.categories LIKE '%,kotowaza,%' THEN 0
             WHEN w.categories LIKE '%,net_slang,%' THEN 0
             WHEN w.categories LIKE '%,street_slang,%' THEN 1
             ELSE 2
           END ASC,
           CASE WHEN w.summary_mm != '' THEN 0 ELSE 1 END ASC,
           w.is_common DESC,
           COALESCE(w.jlpt, 0) DESC,
           w.id ASC
         LIMIT ? OFFSET ?`
      )
      .all(...params, limit, offset) as Array<{
      id: number;
      kanji_primary: string;
      kana_primary: string;
      romaji: string;
      is_common: number;
      jlpt: number | null;
      pitch: string | null;
      pos_primary: string | null;
      summary_mm: string | null;
      def_jp: string | null;
      categories: string;
    }>;

    const items = rows.map((r) => ({
      id: r.id,
      kanji: r.kanji_primary,
      kana: r.kana_primary,
      romaji: r.romaji,
      isCommon: Boolean(r.is_common),
      jlpt: r.jlpt,
      pitch: r.pitch,
      posPrimary: r.pos_primary ? JSON.parse(r.pos_primary) : [],
      summaryMm: r.summary_mm || '',
      summaryEn: '',
      defJp: r.def_jp || '',
      categories: r.categories.split(',').filter(Boolean),
    }));

    res.json({ total, items });
  });

  // 3. Browse & Search JLPT N5-N1 Grammar Points (`文法`)
  app.get('/api/grammar', (req, res) => {
    const jlpt = Number(req.query.jlpt || 0);
    const q = String(req.query.q || '').trim();
    const offset = Math.max(0, Number(req.query.offset) || 0);
    const limit = Math.min(100, Math.max(10, Number(req.query.limit) || 48));

    const clauses: string[] = ['1 = 1'];
    const params: Array<string | number> = [];

    if (jlpt >= 1 && jlpt <= 5) {
      clauses.push('jlpt = ?');
      params.push(jlpt);
    }
    if (q) {
      clauses.push(
        '(pattern LIKE ? OR kana LIKE ? OR formation_jp LIKE ? OR meaning_mm LIKE ? OR explanation_mm LIKE ?)'
      );
      const like = `%${q}%`;
      params.push(like, like, like, like, like);
    }

    const whereSql = clauses.join(' AND ');
    const total = (
      db.prepare(`SELECT COUNT(*) AS c FROM grammar_points WHERE ${whereSql}`).get(...params) as {
        c: number;
      }
    ).c;

    const rows = db
      .prepare(
        `SELECT id, pattern, kana, jlpt, formation_jp, meaning_mm, explanation_mm, nuance_jp, examples_json
         FROM grammar_points
         WHERE ${whereSql}
         ORDER BY
           jlpt DESC,
           CASE WHEN examples_json != '[]' AND length(examples_json) > 4 THEN 0 ELSE 1 END ASC,
           id ASC
         LIMIT ? OFFSET ?`
      )
      .all(...params, limit, offset) as RawGrammarRow[];

    res.json({ total, items: rows.map(mapGrammarRow) });
  });

  // 4. Admin Manual Edit Grammar Point
  app.put('/api/admin/grammar/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!id) {
      res.status(400).json({ ok: false, error: 'Invalid grammar ID' });
      return;
    }
    const {
      pattern,
      kana,
      jlpt,
      formationJp,
      meaningMm,
      explanationMm,
      nuanceJp,
      examples,
    } = req.body || {};

    const cleanExamples = Array.isArray(examples)
      ? examples
          .map((e: { jp?: string; mm?: string }) => ({
            jp: String(e?.jp || '').trim(),
            mm: String(e?.mm || '').trim(),
          }))
          .filter((e) => e.jp)
      : [];

    db.prepare(
      `UPDATE grammar_points
       SET pattern = COALESCE(?, pattern),
           kana = COALESCE(?, kana),
           jlpt = COALESCE(?, jlpt),
           formation_jp = COALESCE(?, formation_jp),
           meaning_mm = COALESCE(?, meaning_mm),
           explanation_mm = COALESCE(?, explanation_mm),
           nuance_jp = COALESCE(?, nuance_jp),
           examples_json = ?,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      pattern?.trim() || null,
      kana?.trim() ?? null,
      jlpt ? Number(jlpt) : null,
      formationJp?.trim() ?? null,
      meaningMm?.trim() ?? null,
      explanationMm?.trim() ?? null,
      nuanceJp?.trim() ?? null,
      JSON.stringify(cleanExamples),
      id
    );

    const updated = db
      .prepare(`SELECT * FROM grammar_points WHERE id = ?`)
      .get(id) as RawGrammarRow | undefined;

    res.json({ ok: true, item: updated ? mapGrammarRow(updated) : null });
  });

  // 5. Official Open-Source JMdict Corpus Live Sync (100% non-destructive incremental update)
  app.post('/api/admin/sync-corpus', (_req, res) => {
    const scriptPath = path.join(rootDir, 'scripts', 'sync_latest_corpus.py');
    const child = spawn('python', [scriptPath], { cwd: rootDir });

    let out = '';
    let errOut = '';
    child.stdout?.on('data', (d) => (out += d.toString()));
    child.stderr?.on('data', (d) => (errOut += d.toString()));

    child.on('close', (code) => {
      if (code !== 0) {
        res.status(500).json({
          ok: false,
          error: `Sync မအောင်မြင်ပါ: ${(errOut || out).slice(-300)}`,
        });
        return;
      }
      try {
        const lastLine = out.trim().split('\n').pop() || '{}';
        const parsed = JSON.parse(lastLine);
        res.json(parsed);
      } catch {
        res.json({ ok: true, release: 'latest', newWordsAdded: 0, categoriesUpdated: 0 });
      }
    });
  });
}
