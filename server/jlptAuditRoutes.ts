import type { Express, Request, Response, NextFunction } from 'express';
import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

export interface JlptLevelCounts {
  5: number;
  4: number;
  3: number;
  2: number;
  1: number;
  none: number;
}

export interface JlptAuditSample {
  id: string | number;
  label: string;
  reading?: string;
  currentLevel: number | null;
  targetLevel: number | null;
}

export interface JlptCategoryAudit {
  total: number;
  mismatchesCount: number;
  fixLevelCount: number;
  addMissingCount: number;
  removeBadCount: number;
  beforeCounts: JlptLevelCounts;
  afterCounts: JlptLevelCounts;
  samples: JlptAuditSample[];
}

export interface FullJlptAuditResponse {
  ok: boolean;
  checkedAt: string;
  sources: {
    hasKanjidicRef: boolean;
    hasOpenJlpt: boolean;
    hasTanosCsv: boolean;
    openJlptUpdatedAt: string | null;
    kanjidicRefUpdatedAt: string | null;
  };
  totalMismatches: number;
  kanji: JlptCategoryAudit;
  vocab: JlptCategoryAudit;
  grammar: JlptCategoryAudit;
}

function emptyCounts(): JlptLevelCounts {
  return { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0, none: 0 };
}

function bumpCount(counts: JlptLevelCounts, lvl: number | null) {
  if (lvl === 5 || lvl === 4 || lvl === 3 || lvl === 2 || lvl === 1) {
    counts[lvl]++;
  } else {
    counts.none++;
  }
}

function normalizeGrammarPattern(s: string): string {
  return (s || '').replace(/[〜～・\s（）()[\]【】「」/／]+/g, '').trim();
}

function isLocalhostRequest(req: Request): boolean {
  const ip = String(req.ip || req.socket.remoteAddress || '');
  const host = String(req.hostname || req.headers.host || '').split(':')[0];
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    ip === '127.0.0.1' ||
    ip === '::1' ||
    ip === '::ffff:127.0.0.1'
  );
}

function requireLocalAdmin(req: Request, res: Response, next: NextFunction) {
  if (!isLocalhostRequest(req)) {
    res.status(403).json({ ok: false, error: 'Admin access is restricted to localhost only.' });
    return;
  }
  next();
}

interface ComputedAudit {
  response: FullJlptAuditResponse;
  kanjiUpdates: Array<{ literal: string; targetLevel: number | null }>;
  vocabUpdates: Array<{ id: number; targetLevel: number | null }>;
  grammarUpdates: Array<{ id: number; targetLevel: number }>;
}

function loadTanosStrictCsvMap(csvPath: string): Map<string, number> {
  const map = new Map<string, number>();
  if (!fs.existsSync(csvPath)) return map;
  const lines = fs.readFileSync(csvPath, 'utf-8').split(/\r?\n/);
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    const cols: string[] = [];
    let cur = '';
    let inQ = false;
    for (let j = 0; j < line.length; j++) {
      const ch = line[j];
      if (ch === '"') {
        inQ = !inQ;
        continue;
      }
      if (ch === ',' && !inQ) {
        cols.push(cur);
        cur = '';
        continue;
      }
      cur += ch;
    }
    cols.push(cur);
    const expr = (cols[0] || '').trim();
    const read = (cols[1] || '').trim();
    const tags = cols[cols.length - 1] || '';
    const matches = [...tags.matchAll(/JLPT_N?([1-5])/g)].map((m) => Number(m[1]));
    if (!matches.length || !read) continue;
    const lvl = Math.max(...matches);
    const key = `${expr || read}|${read}`;
    const prev = map.get(key);
    if (prev === undefined || lvl > prev) {
      map.set(key, lvl);
    }
  }
  return map;
}

function computeFullJlptAudit(db: Database.Database, rootDir: string): ComputedAudit {
  const rawDir = path.join(rootDir, 'data', 'raw');
  const kanjidicRefPath = path.join(rawDir, 'kanjidic2_jlpt_ref.json');
  const openJlptPath = path.join(rawDir, 'openjlpt', 'openjlpt.sqlite');
  const tanosCsvPath = path.join(rawDir, 'jlpt_all.csv');

  const hasKanjidicRef = fs.existsSync(kanjidicRefPath);
  const hasOpenJlpt = fs.existsSync(openJlptPath);
  const hasTanosCsv = fs.existsSync(tanosCsvPath);

  // 1. Load KANJIDIC2 Official JEES reference (old JLPT 4/3/2/1 + grade)
  const kdRef: Record<string, { old?: number | null; grade?: number | null; new?: number | null }> =
    hasKanjidicRef ? JSON.parse(fs.readFileSync(kanjidicRefPath, 'utf-8')) : {};

  // 2. Load OpenJLPT SQLite reference (kanji N3/N2 split, vocab jmdict_id + (word, reading), grammar)
  const ojKanjiCore = new Map<string, number>();
  const ojVocabById = new Map<number, number>();
  const ojVocabByWr = new Map<string, number>();
  const ojGrammarMap = new Map<string, number>();

  if (hasOpenJlpt) {
    const oj = new Database(openJlptPath, { readonly: true });
    try {
      for (const row of oj
        .prepare('SELECT character, level, supplementary FROM kanji')
        .all() as Array<{ character: string; level: string; supplementary: number }>) {
        if (row.supplementary === 0 && row.level && /^N[1-5]$/.test(row.level)) {
          ojKanjiCore.set(row.character, Number(row.level.slice(1)));
        }
      }

      for (const row of oj
        .prepare('SELECT word, reading, level, jmdict_id FROM vocab')
        .all() as Array<{ word: string; reading: string; level: string; jmdict_id: number | null }>) {
        if (!row.level || !/^N[1-5]$/.test(row.level)) continue;
        const lvl = Number(row.level.slice(1));
        if (row.jmdict_id) {
          const jid = Number(row.jmdict_id);
          const prev = ojVocabById.get(jid);
          if (prev === undefined || lvl > prev) ojVocabById.set(jid, lvl);
        }
        const key = `${(row.word || '').trim()}|${(row.reading || '').trim()}`;
        const prevWr = ojVocabByWr.get(key);
        if (prevWr === undefined || lvl > prevWr) ojVocabByWr.set(key, lvl);
      }

      for (const row of oj
        .prepare('SELECT pattern, level FROM grammar')
        .all() as Array<{ pattern: string; level: string }>) {
        if (!row.level || !/^N[1-5]$/.test(row.level)) continue;
        const lvl = Number(row.level.slice(1));
        for (const cand of (row.pattern || '').split(/[/／・、,]/)) {
          const nk = normalizeGrammarPattern(cand);
          if (!nk) continue;
          const prev = ojGrammarMap.get(nk);
          if (prev === undefined || lvl > prev) ojGrammarMap.set(nk, lvl);
        }
      }
    } finally {
      oj.close();
    }
  }

  // 3. Load strict (expression, reading) Tanos CSV fallback (zero wildcard homophones!)
  const tanosByWr = loadTanosStrictCsvMap(tanosCsvPath);

  // --- AUDIT A: KANJI ---
  const kanjiAuthMap = new Map<string, number>();
  const allRefKanji = new Set<string>([...Object.keys(kdRef), ...ojKanjiCore.keys()]);
  for (const ch of allRefKanji) {
    const ref = kdRef[ch];
    const old = ref?.old ?? null;
    const oj = ojKanjiCore.get(ch) ?? ref?.new ?? null;
    if (old === 4) {
      kanjiAuthMap.set(ch, 5);
    } else if (old === 3) {
      kanjiAuthMap.set(ch, 4);
    } else if (old === 2) {
      if (oj === 3 || oj === 2) kanjiAuthMap.set(ch, oj);
      else if (oj === 4) kanjiAuthMap.set(ch, 3);
      else if (oj === 1) kanjiAuthMap.set(ch, 2);
      else kanjiAuthMap.set(ch, (ref?.grade ?? 8) <= 4 ? 3 : 2);
    } else if (old === 1) {
      kanjiAuthMap.set(ch, 1);
    } else if (oj !== null) {
      kanjiAuthMap.set(ch, oj);
    }
  }

  const kanjiBefore = emptyCounts();
  const kanjiAfter = emptyCounts();
  const kanjiSamples: JlptAuditSample[] = [];
  const kanjiUpdates: Array<{ literal: string; targetLevel: number | null }> = [];
  let kanjiFix = 0;
  let kanjiAdd = 0;
  let kanjiRem = 0;

  const kanjiRows = db
    .prepare('SELECT literal, jlpt, grade FROM kanji')
    .all() as Array<{ literal: string; jlpt: number | null; grade: number | null }>;

  for (const row of kanjiRows) {
    const target = kanjiAuthMap.has(row.literal) ? kanjiAuthMap.get(row.literal)! : null;
    bumpCount(kanjiBefore, row.jlpt);
    bumpCount(kanjiAfter, target);
    if (row.jlpt !== target) {
      kanjiUpdates.push({ literal: row.literal, targetLevel: target });
      if (row.jlpt !== null && target !== null) kanjiFix++;
      else if (row.jlpt === null && target !== null) kanjiAdd++;
      else kanjiRem++;
      if (kanjiSamples.length < 30) {
        kanjiSamples.push({
          id: row.literal,
          label: row.literal,
          reading: row.grade ? `Grade ${row.grade}` : undefined,
          currentLevel: row.jlpt,
          targetLevel: target,
        });
      }
    }
  }

  // --- AUDIT B: VOCABULARY ---
  const vocabBefore = emptyCounts();
  const vocabAfter = emptyCounts();
  const vocabSamples: JlptAuditSample[] = [];
  const vocabUpdates: Array<{ id: number; targetLevel: number | null }> = [];
  let vocabFix = 0;
  let vocabAdd = 0;
  let vocabRem = 0;

  const wordRows = db
    .prepare('SELECT id, kanji_primary, kana_primary, jlpt FROM words')
    .all() as Array<{ id: number; kanji_primary: string; kana_primary: string; jlpt: number | null }>;

  for (const w of wordRows) {
    const key = `${w.kanji_primary}|${w.kana_primary}`;
    const target = ojVocabById.get(w.id) ?? ojVocabByWr.get(key) ?? tanosByWr.get(key) ?? null;
    bumpCount(vocabBefore, w.jlpt);
    bumpCount(vocabAfter, target);
    if (w.jlpt !== target) {
      vocabUpdates.push({ id: w.id, targetLevel: target });
      if (w.jlpt !== null && target !== null) vocabFix++;
      else if (w.jlpt === null && target !== null) vocabAdd++;
      else vocabRem++;

      // Prioritize showing direct level mismatches first in preview samples
      if (vocabSamples.length < 30 && (w.jlpt !== null && target !== null)) {
        vocabSamples.push({
          id: w.id,
          label: w.kanji_primary,
          reading: w.kana_primary,
          currentLevel: w.jlpt,
          targetLevel: target,
        });
      }
    }
  }
  // Fill remaining preview slots with additions/removals if < 30
  if (vocabSamples.length < 30) {
    const shown = new Set(vocabSamples.map((s) => s.id));
    for (const w of wordRows) {
      if (vocabSamples.length >= 30) break;
      if (shown.has(w.id)) continue;
      const key = `${w.kanji_primary}|${w.kana_primary}`;
      const target = ojVocabById.get(w.id) ?? ojVocabByWr.get(key) ?? tanosByWr.get(key) ?? null;
      if (w.jlpt !== target) {
        vocabSamples.push({
          id: w.id,
          label: w.kanji_primary,
          reading: w.kana_primary,
          currentLevel: w.jlpt,
          targetLevel: target,
        });
      }
    }
  }

  // --- AUDIT C: GRAMMAR ---
  const grammarBefore = emptyCounts();
  const grammarAfter = emptyCounts();
  const grammarSamples: JlptAuditSample[] = [];
  const grammarUpdates: Array<{ id: number; targetLevel: number }> = [];
  let grammarFix = 0;

  const grammarRows = db
    .prepare('SELECT id, pattern, kana, jlpt FROM grammar_points')
    .all() as Array<{ id: number; pattern: string; kana: string | null; jlpt: number }>;

  for (const g of grammarRows) {
    const hits: number[] = [];
    for (const cand of (g.pattern || '').split(/[/／・、,]/)) {
      const nk = normalizeGrammarPattern(cand);
      const hit = ojGrammarMap.get(nk);
      if (hit !== undefined) hits.push(hit);
    }
    const target = hits.length > 0 ? Math.max(...hits) : g.jlpt;
    bumpCount(grammarBefore, g.jlpt);
    bumpCount(grammarAfter, target);
    if (target !== g.jlpt) {
      grammarFix++;
      grammarUpdates.push({ id: g.id, targetLevel: target });
      if (grammarSamples.length < 30) {
        grammarSamples.push({
          id: g.id,
          label: g.pattern,
          reading: g.kana || undefined,
          currentLevel: g.jlpt,
          targetLevel: target,
        });
      }
    }
  }

  const response: FullJlptAuditResponse = {
    ok: true,
    checkedAt: new Date().toISOString(),
    sources: {
      hasKanjidicRef,
      hasOpenJlpt,
      hasTanosCsv,
      openJlptUpdatedAt: hasOpenJlpt ? fs.statSync(openJlptPath).mtime.toISOString().slice(0, 10) : null,
      kanjidicRefUpdatedAt: hasKanjidicRef
        ? fs.statSync(kanjidicRefPath).mtime.toISOString().slice(0, 10)
        : null,
    },
    totalMismatches: kanjiUpdates.length + vocabUpdates.length + grammarUpdates.length,
    kanji: {
      total: kanjiRows.length,
      mismatchesCount: kanjiUpdates.length,
      fixLevelCount: kanjiFix,
      addMissingCount: kanjiAdd,
      removeBadCount: kanjiRem,
      beforeCounts: kanjiBefore,
      afterCounts: kanjiAfter,
      samples: kanjiSamples,
    },
    vocab: {
      total: wordRows.length,
      mismatchesCount: vocabUpdates.length,
      fixLevelCount: vocabFix,
      addMissingCount: vocabAdd,
      removeBadCount: vocabRem,
      beforeCounts: vocabBefore,
      afterCounts: vocabAfter,
      samples: vocabSamples,
    },
    grammar: {
      total: grammarRows.length,
      mismatchesCount: grammarUpdates.length,
      fixLevelCount: grammarFix,
      addMissingCount: 0,
      removeBadCount: 0,
      beforeCounts: grammarBefore,
      afterCounts: grammarAfter,
      samples: grammarSamples,
    },
  };

  return { response, kanjiUpdates, vocabUpdates, grammarUpdates };
}

export function registerJlptAuditRoutes(app: Express, db: Database.Database, rootDir: string) {
  // 1. Live In-App JLPT Level Audit (Kanji + Vocab + Grammar)
  app.get('/api/admin/jlpt-audit', requireLocalAdmin, (_req, res) => {
    try {
      const result = computeFullJlptAudit(db, rootDir);
      res.json(result.response);
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'JLPT audit failed',
      });
    }
  });

  // 2. 1-Click Apply JLPT Level Repairs (Atomic SQLite Transaction + Automatic Backup)
  app.post('/api/admin/jlpt-audit/apply', requireLocalAdmin, (req, res) => {
    try {
      const body = (req.body || {}) as { targets?: Array<'kanji' | 'vocab' | 'grammar'> };
      const targets = new Set<'kanji' | 'vocab' | 'grammar'>(
        Array.isArray(body.targets) && body.targets.length > 0
          ? body.targets
          : ['kanji', 'vocab', 'grammar']
      );

      const audit = computeFullJlptAudit(db, rootDir);

      // Save automatic reversible backup snapshot before any DB writes
      const backupDir = path.join(rootDir, 'data', 'backups');
      fs.mkdirSync(backupDir, { recursive: true });
      const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const backupFile = path.join(backupDir, `jlpt_levels_backup_${ts}.json`);
      const backupPayload: Record<string, unknown> = { createdAt: new Date().toISOString() };

      if (targets.has('kanji') && audit.kanjiUpdates.length > 0) {
        backupPayload.kanji = db.prepare('SELECT literal, jlpt FROM kanji WHERE jlpt IS NOT NULL').all();
      }
      if (targets.has('vocab') && audit.vocabUpdates.length > 0) {
        backupPayload.vocab = db.prepare('SELECT id, jlpt FROM words WHERE jlpt IS NOT NULL').all();
      }
      if (targets.has('grammar') && audit.grammarUpdates.length > 0) {
        backupPayload.grammar = db.prepare('SELECT id, jlpt FROM grammar_points').all();
      }
      fs.writeFileSync(backupFile, JSON.stringify(backupPayload), 'utf-8');

      let updatedKanji = 0;
      let updatedVocab = 0;
      let updatedGrammar = 0;

      const applyTx = db.transaction(() => {
        if (targets.has('kanji') && audit.kanjiUpdates.length > 0) {
          const stmt = db.prepare('UPDATE kanji SET jlpt = ? WHERE literal = ?');
          for (const u of audit.kanjiUpdates) {
            stmt.run(u.targetLevel, u.literal);
            updatedKanji++;
          }
        }
        if (targets.has('vocab') && audit.vocabUpdates.length > 0) {
          const stmt = db.prepare('UPDATE words SET jlpt = ? WHERE id = ?');
          for (const u of audit.vocabUpdates) {
            stmt.run(u.targetLevel, u.id);
            updatedVocab++;
          }
        }
        if (targets.has('grammar') && audit.grammarUpdates.length > 0) {
          const stmt = db.prepare('UPDATE grammar_points SET jlpt = ? WHERE id = ?');
          for (const u of audit.grammarUpdates) {
            stmt.run(u.targetLevel, u.id);
            updatedGrammar++;
          }
        }
      });

      applyTx();

      const refreshed = computeFullJlptAudit(db, rootDir);
      res.json({
        ok: true,
        updatedKanji,
        updatedVocab,
        updatedGrammar,
        backupFile: path.basename(backupFile),
        audit: refreshed.response,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'JLPT repair failed',
      });
    }
  });

  // 3. Online Reference Sync (Fetch latest OpenJLPT & KANJIDIC2/Joyo JLPT from GitHub in pure Node!)
  app.post('/api/admin/jlpt-audit/sync-sources', requireLocalAdmin, async (_req, res) => {
    try {
      const rawDir = path.join(rootDir, 'data', 'raw');
      const ojDir = path.join(rawDir, 'openjlpt');
      fs.mkdirSync(ojDir, { recursive: true });

      const synced: string[] = [];

      // 3a. Download latest OpenJLPT SQLite database (MIT / CC)
      const ojResp = await fetch(
        'https://raw.githubusercontent.com/evanclan/OpenJLPT/main/openjlpt.sqlite',
        { headers: { 'User-Agent': 'KotobaMM-JLPT-Sync/1.0' }, signal: AbortSignal.timeout(30000) }
      );
      if (ojResp.ok) {
        const buf = Buffer.from(await ojResp.arrayBuffer());
        // Verify SQLite magic header "SQLite format 3\0"
        if (buf.length > 100_000 && buf.subarray(0, 15).toString('ascii') === 'SQLite format 3') {
          const tmpPath = path.join(ojDir, 'openjlpt.sqlite.tmp');
          const dstPath = path.join(ojDir, 'openjlpt.sqlite');
          fs.writeFileSync(tmpPath, buf);
          fs.renameSync(tmpPath, dstPath);
          synced.push(`OpenJLPT (${(buf.length / 1024 / 1024).toFixed(2)} MB)`);
        }
      }

      // 3b. Merge latest davidluzgouveia/kanji-data (MIT) into kanjidic2_jlpt_ref.json
      const kdResp = await fetch(
        'https://raw.githubusercontent.com/davidluzgouveia/kanji-data/master/kanji-jouyou.json',
        { headers: { 'User-Agent': 'KotobaMM-JLPT-Sync/1.0' }, signal: AbortSignal.timeout(20000) }
      );
      if (kdResp.ok) {
        const remoteKanji = (await kdResp.json()) as Record<
          string,
          { jlpt_old?: number | null; jlpt_new?: number | null; grade?: number | null }
        >;
        const refPath = path.join(rawDir, 'kanjidic2_jlpt_ref.json');
        const merged: Record<string, { old?: number | null; grade?: number | null; new?: number | null }> =
          fs.existsSync(refPath) ? JSON.parse(fs.readFileSync(refPath, 'utf-8')) : {};
        let mergedCount = 0;
        for (const [lit, info] of Object.entries(remoteKanji)) {
          merged[lit] = {
            old: merged[lit]?.old ?? info.jlpt_old ?? null,
            grade: info.grade ?? merged[lit]?.grade ?? null,
            new: info.jlpt_new ?? merged[lit]?.new ?? null,
          };
          mergedCount++;
        }
        fs.writeFileSync(refPath, JSON.stringify(merged), 'utf-8');
        synced.push(`KANJIDIC2/Joyo (${mergedCount.toLocaleString()} kanji)`);
      }

      const refreshed = computeFullJlptAudit(db, rootDir);
      res.json({
        ok: true,
        synced,
        audit: refreshed.response,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Online JLPT sync failed',
      });
    }
  });
}
