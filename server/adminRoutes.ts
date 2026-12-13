import type { Express } from 'express';
import type Database from 'better-sqlite3';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

export interface SavedKeyItem {
  id: string;
  label: string;
  key: string;
}

interface AutoResumeState {
  active: boolean;
  group: string;
  limit: number;
}

interface AdminConfig {
  geminiApiKey?: string;
  apiKeys?: SavedKeyItem[];
  activeKeyId?: string;
  preferredModel?: string;
  autoFallbackModelOn429?: boolean;
  chunkSize?: number;
  autoResume?: AutoResumeState;
}

interface BatchState {
  running: boolean;
  targetGroup: string;
  continuous: boolean;
  doneInSession: number;
  totalRemainingAtStart: number;
  remainingNow: number;
  activeKeyLabel: string;
  activeModel: string;
  currentWord: string;
  statusNote: string;
  lastError: string;
  stopRequested: boolean;
}

export const ADMIN_TRANS_VER = 999;

function maskKey(k: string): string {
  const t = k.trim();
  if (t.length <= 10) return '****';
  return `${t.slice(0, 6)}...${t.slice(-4)}`;
}

/**
 * Bulletproof JSON Array/Object Parser + Partial Truncation Salvager:
 * 1. Strips markdown fences & trailing commas before `}` or `]`.
 * 2. If a massive batch response was cut off at MAX_TOKENS mid-array (e.g. position 6244),
 *    extracts and returns EVERY complete top-level `{ ... }` object that finished cleanly
 *    so zero translated words are ever wasted and the loop never gets stuck!
 */
function parseOrSalvageJson<T>(rawText: string, expectArray: boolean): T {
  let cleaned = rawText.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  cleaned = cleaned.replace(/,\s*([}\]])/g, '$1');

  try {
    return JSON.parse(cleaned) as T;
  } catch (origErr) {
    if (!expectArray) throw origErr;

    // Salvage complete top-level objects from a truncated JSON array `[ {...}, {...}, { trunc...`
    const salvaged: unknown[] = [];
    let depth = 0;
    let objStart = -1;
    let inStr = false;
    let esc = false;

    for (let i = 0; i < cleaned.length; i++) {
      const ch = cleaned[i];
      if (esc) {
        esc = false;
        continue;
      }
      if (ch === '\\' && inStr) {
        esc = true;
        continue;
      }
      if (ch === '"') {
        inStr = !inStr;
        continue;
      }
      if (inStr) continue;

      if (ch === '{') {
        if (depth === 0) objStart = i;
        depth++;
      } else if (ch === '}') {
        depth--;
        if (depth === 0 && objStart !== -1) {
          const slice = cleaned.slice(objStart, i + 1).replace(/,\s*([}\]])/g, '$1');
          try {
            salvaged.push(JSON.parse(slice));
          } catch {
            // Skip malformed trailing fragment
          }
          objStart = -1;
        }
      }
    }

    if (salvaged.length > 0) {
      return salvaged as unknown as T;
    }
    throw origErr;
  }
}

const KANJI_RESPONSE_SCHEMA = {
  type: 'ARRAY',
  items: {
    type: 'OBJECT',
    properties: {
      literal: { type: 'STRING' },
      meaningsMm: { type: 'ARRAY', items: { type: 'STRING' } },
    },
    required: ['literal', 'meaningsMm'],
  },
};

const WORD_BATCH_RESPONSE_SCHEMA = {
  type: 'ARRAY',
  items: {
    type: 'OBJECT',
    properties: {
      id: { type: 'INTEGER' },
      summaryMm: { type: 'STRING' },
      usageMm: { type: 'STRING' },
      newDefsJp: { type: 'ARRAY', items: { type: 'STRING' } },
      defsMm: { type: 'ARRAY', items: { type: 'STRING' } },
      examples: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            jp: { type: 'STRING' },
            mm: { type: 'STRING' },
          },
          required: ['jp', 'mm'],
        },
      },
    },
    required: ['id', 'summaryMm', 'defsMm', 'examples'],
  },
};

const SENTENCE_BATCH_RESPONSE_SCHEMA = {
  type: 'ARRAY',
  items: {
    type: 'OBJECT',
    properties: {
      idx: { type: 'INTEGER' },
      mm: { type: 'STRING' },
    },
    required: ['idx', 'mm'],
  },
};

const REPAIR_INCOMPLETE_SCHEMA = {
  type: 'ARRAY',
  items: {
    type: 'OBJECT',
    properties: {
      id: { type: 'INTEGER' },
      defs: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            idx: { type: 'INTEGER' },
            mm: { type: 'STRING' },
          },
          required: ['idx', 'mm'],
        },
      },
      wiktEx: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            idx: { type: 'INTEGER' },
            mm: { type: 'STRING' },
          },
          required: ['idx', 'mm'],
        },
      },
    },
    required: ['id', 'defs'],
  },
};

const GRAMMAR_BATCH_RESPONSE_SCHEMA = {
  type: 'ARRAY',
  items: {
    type: 'OBJECT',
    properties: {
      id: { type: 'INTEGER' },
      formationJp: { type: 'STRING' },
      meaningMm: { type: 'STRING' },
      explanationMm: { type: 'STRING' },
      nuanceJp: { type: 'STRING' },
      examples: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            jp: { type: 'STRING' },
            mm: { type: 'STRING' },
          },
          required: ['jp', 'mm'],
        },
      },
    },
    required: ['id', 'formationJp', 'meaningMm', 'explanationMm', 'examples'],
  },
};

const NEW_GRAMMAR_PACK_SCHEMA = {
  type: 'ARRAY',
  items: {
    type: 'OBJECT',
    properties: {
      pattern: { type: 'STRING' },
      kana: { type: 'STRING' },
      jlpt: { type: 'INTEGER' },
      formationJp: { type: 'STRING' },
      meaningMm: { type: 'STRING' },
      explanationMm: { type: 'STRING' },
      nuanceJp: { type: 'STRING' },
      examples: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            jp: { type: 'STRING' },
            mm: { type: 'STRING' },
          },
          required: ['jp', 'mm'],
        },
      },
    },
    required: ['pattern', 'jlpt', 'formationJp', 'meaningMm', 'explanationMm', 'examples'],
  },
};

const NEW_WORD_PACK_SCHEMA = {
  type: 'ARRAY',
  items: {
    type: 'OBJECT',
    properties: {
      kanji: { type: 'STRING' },
      kana: { type: 'STRING' },
      defJp: { type: 'STRING' },
      summaryMm: { type: 'STRING' },
      usageMm: { type: 'STRING' },
      examples: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            jp: { type: 'STRING' },
            mm: { type: 'STRING' },
          },
          required: ['jp', 'mm'],
        },
      },
    },
    required: ['kanji', 'kana', 'defJp', 'summaryMm', 'examples'],
  },
};

export function registerAdminRoutes(app: Express, db: Database.Database, rootDir: string) {
  const configPath = path.join(rootDir, 'data', 'admin_config.json');
  const modelsByKeyCache = new Map<string, string[]>();
  const cooldownUntil = new Map<string, number>();

  const batchState: BatchState = {
    running: false,
    targetGroup: 'ALL_DB',
    continuous: true,
    doneInSession: 0,
    totalRemainingAtStart: 0,
    remainingNow: 0,
    activeKeyLabel: '',
    activeModel: '',
    currentWord: '',
    statusNote: '',
    lastError: '',
    stopRequested: false,
  };

  function readNormalizedConfig(): Required<
    Pick<
      AdminConfig,
      | 'apiKeys'
      | 'activeKeyId'
      | 'preferredModel'
      | 'autoFallbackModelOn429'
      | 'chunkSize'
      | 'autoResume'
    >
  > {
    let raw: AdminConfig = {};
    try {
      if (fs.existsSync(configPath)) {
        raw = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as AdminConfig;
      }
    } catch {
      // Ignore
    }

    const list: SavedKeyItem[] = Array.isArray(raw.apiKeys) ? [...raw.apiKeys] : [];
    if (raw.geminiApiKey?.trim() && !list.some((x) => x.key.trim() === raw.geminiApiKey!.trim())) {
      list.unshift({
        id: crypto.randomUUID().slice(0, 8),
        label: 'Key 1',
        key: raw.geminiApiKey.trim(),
      });
    }

    const activeKeyId =
      raw.activeKeyId &&
      (raw.activeKeyId === 'auto_rotate' || list.some((k) => k.id === raw.activeKeyId))
        ? raw.activeKeyId
        : list.length > 1
          ? 'auto_rotate'
          : list[0]?.id || 'auto_rotate';

    const rawChunk = Number(raw.chunkSize) || 50;
    const normalized = {
      apiKeys: list,
      activeKeyId,
      preferredModel: raw.preferredModel || 'auto',
      autoFallbackModelOn429: raw.autoFallbackModelOn429 !== false,
      chunkSize: Math.min(100, Math.max(10, rawChunk)),
      autoResume: raw.autoResume || { active: false, group: 'ALL_DB', limit: 0 },
    };

    if (raw.geminiApiKey && (!raw.apiKeys || raw.apiKeys.length === 0)) {
      saveNormalizedConfig(normalized);
    }
    return normalized;
  }

  function saveNormalizedConfig(
    cfg: Required<
      Pick<
        AdminConfig,
        | 'apiKeys'
        | 'activeKeyId'
        | 'preferredModel'
        | 'autoFallbackModelOn429'
        | 'chunkSize'
        | 'autoResume'
      >
    >
  ) {
    fs.writeFileSync(configPath, JSON.stringify(cfg, null, 2), 'utf-8');
  }

  /**
   * Filters `/v1beta/models` strictly to clean, reliable high-output Gemini models
   * (excluding `-latest` duplicate aliases, `-exp` tiny-output experimental models, and `lite`).
   */
  async function fetchAvailableGeminiModels(apiKey: string, force = false): Promise<string[]> {
    const cleanKey = apiKey.trim();
    if (!cleanKey) return [];
    if (!force && modelsByKeyCache.has(cleanKey)) {
      return modelsByKeyCache.get(cleanKey)!;
    }

    try {
      const listUrl = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(
        cleanKey
      )}`;
      const res = await fetch(listUrl);
      if (res.ok) {
        const data = (await res.json()) as {
          models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
        };
        const models = (data.models || [])
          .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
          .map((m) => (m.name || '').replace(/^models\//, ''))
          .filter(
            (name) =>
              /^gemini-(?:2\.0|2\.5|3(?:\.\d+)?)-(?:flash|pro)(?:$|-preview)/.test(name) &&
              !name.includes('lite') &&
              !name.includes('latest') &&
              !name.includes('-exp') &&
              !name.includes('thinking') &&
              !name.includes('tts') &&
              !name.includes('image') &&
              !name.includes('banana') &&
              !name.includes('live') &&
              !name.includes('audio') &&
              !name.includes('computer-use') &&
              !name.includes('customtools') &&
              !name.includes('embedding') &&
              !name.includes('aqa') &&
              !name.includes('robotics')
          );
        if (models.length > 0) {
          modelsByKeyCache.set(cleanKey, models);
          return models;
        }
      }
    } catch {
      // Ignore network hiccup
    }
    return modelsByKeyCache.get(cleanKey) || [];
  }

  function getOrderedModelsForKey(avail: string[], preferred?: string): string[] {
    const basePriority = [
      'gemini-2.5-flash',
      'gemini-3-flash',
      'gemini-3.1-flash',
      'gemini-3.0-flash',
      'gemini-2.5-pro',
      'gemini-3-pro',
      'gemini-3.1-pro',
      'gemini-2.0-flash',
    ];

    const ordered: string[] = [];
    const pushUnique = (m?: string) => {
      if (
        m &&
        !m.includes('lite') &&
        !m.includes('latest') &&
        !m.includes('-exp') &&
        !ordered.includes(m)
      ) {
        ordered.push(m);
      }
    };

    const pref = (preferred || 'auto').trim();
    if (pref && pref !== 'auto') {
      if (avail.includes(pref)) {
        pushUnique(pref);
      } else if (pref === 'gemini-3-pro') {
        pushUnique(avail.find((m) => /^gemini-3(?:\.\d+)?-pro/.test(m)));
      } else if (pref === 'gemini-3-flash') {
        pushUnique(avail.find((m) => /^gemini-3(?:\.\d+)?-flash/.test(m)));
      } else {
        pushUnique(avail.find((m) => m === pref || m.startsWith(pref)));
      }
      if (avail.length === 0) pushUnique(pref);
    }

    for (const p of basePriority) {
      for (const m of avail) {
        if (m === p || m.startsWith(p)) pushUnique(m);
      }
    }
    for (const m of avail) pushUnique(m);
    if (ordered.length === 0) pushUnique('gemini-2.5-flash');
    return ordered;
  }

  /**
   * Smart Dynamic Key x Model Dispatcher with Strict Schema + Partial JSON Salvage:
   * - Enforces `responseSchema` so malformed JSON syntax is prevented at the token level.
   * - Salvages partial arrays if MAX_TOKENS ever cuts off a long batch.
   * - If a model still fails to parse, catches it and immediately tries the next Model/Key!
   */
  async function callGeminiDynamicJson<T>(
    prompt: string,
    opts?: { expectArray?: boolean; responseSchema?: unknown; maxChunkSizeCheck?: boolean }
  ): Promise<{ data: T; usedModel: string; usedKeyLabel: string }> {
    const cfg = readNormalizedConfig();
    if (cfg.apiKeys.length === 0) {
      throw new Error('Admin စင်တာတွင် Gemini API Key တစ်ခု အရင်ထည့်သွင်းသိမ်းဆည်းပေးပါ။');
    }

    const candidateKeys =
      cfg.activeKeyId === 'auto_rotate'
        ? cfg.apiKeys
        : [
            ...cfg.apiKeys.filter((k) => k.id === cfg.activeKeyId),
            ...(cfg.autoFallbackModelOn429
              ? cfg.apiKeys.filter((k) => k.id !== cfg.activeKeyId)
              : []),
          ];

    const now = Date.now();
    const attempts: Array<{ keyItem: SavedKeyItem; model: string; coolUntil: number }> = [];

    for (const keyItem of candidateKeys) {
      const avail = await fetchAvailableGeminiModels(keyItem.key);
      const models = getOrderedModelsForKey(avail, cfg.preferredModel);
      const allowedModels =
        cfg.preferredModel === 'auto' || cfg.autoFallbackModelOn429 ? models : models.slice(0, 1);

      for (const model of allowedModels) {
        if (opts?.maxChunkSizeCheck && cfg.chunkSize > 35 && /^gemini-(?:1\.|2\.0)/.test(model)) {
          continue;
        }
        const cdKey = `${keyItem.id}::${model}`;
        const until = cooldownUntil.get(cdKey) || 0;
        attempts.push({ keyItem, model, coolUntil: until });
      }
    }

    const ready = attempts.filter((a) => a.coolUntil <= now);
    const queue = ready.length > 0 ? ready : [...attempts].sort((a, b) => a.coolUntil - b.coolUntil);

    let lastErr: Error & { status?: number; allExhausted?: boolean } = new Error('No model ready');

    for (const slot of queue) {
      const is8kModel = /^gemini-(?:1\.|2\.0)/.test(slot.model);
      const isFlash25Or3 = /^gemini-(?:2\.5|3)/.test(slot.model) && slot.model.includes('flash');
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        slot.model
      )}:generateContent?key=${encodeURIComponent(slot.keyItem.key.trim())}`;

      const genConfig: Record<string, unknown> = {
        responseMimeType: 'application/json',
        temperature: 0.2,
        maxOutputTokens: is8kModel ? 8192 : 65536,
      };
      if (opts?.responseSchema) {
        genConfig.responseSchema = opts.responseSchema;
      }
      // Reserve 100% of output tokens for JSON on Flash models instead of hidden thinking tokens!
      if (isFlash25Or3) {
        genConfig.thinkingConfig = { thinkingBudget: 0 };
      }

      let resp: Response;
      try {
        resp = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: genConfig,
          }),
        });

        // If a particular model doesn't accept thinkingConfig (400), retry once cleanly without it
        if (resp.status === 400 && genConfig.thinkingConfig) {
          delete genConfig.thinkingConfig;
          resp = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: genConfig,
            }),
          });
        }
      } catch (netErr) {
        lastErr = netErr instanceof Error ? netErr : new Error('Network error');
        continue;
      }

      const cdKey = `${slot.keyItem.id}::${slot.model}`;

      if (resp.ok) {
        try {
          const body = (await resp.json()) as {
            candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          };
          const raw = body.candidates?.[0]?.content?.parts?.[0]?.text || '';
          const parsed = parseOrSalvageJson<T>(raw, Boolean(opts?.expectArray));
          cooldownUntil.delete(cdKey);
          return {
            data: parsed,
            usedModel: slot.model,
            usedKeyLabel: slot.keyItem.label,
          };
        } catch (parseErr) {
          // Put unstable model on short 45s cooldown and immediately try next clean model!
          cooldownUntil.set(cdKey, Date.now() + 45_000);
          lastErr =
            parseErr instanceof Error ? parseErr : new Error('Invalid JSON response from model');
          continue;
        }
      }

      const errText = await resp.text();
      if (resp.status === 429 || resp.status === 503) {
        const isDaily = /PerDay|daily|quota.*day/i.test(errText);
        cooldownUntil.set(cdKey, Date.now() + (isDaily ? 10 * 60_000 : 55_000));
        batchState.statusNote = `🔄 ${slot.keyItem.label} (${slot.model}) Limit ပြည့်၍ နောက် Model/Key သို့ အလိုအလျောက် ပြောင်းနေသည်...`;
        lastErr = Object.assign(
          new Error(`HTTP ${resp.status} [${slot.keyItem.label} • ${slot.model}]`),
          { status: resp.status }
        );
        continue;
      }

      if (resp.status === 404) {
        cooldownUntil.set(cdKey, Date.now() + 60 * 60_000);
        continue;
      }

      lastErr = Object.assign(
        new Error(
          `HTTP ${resp.status} (${slot.keyItem.label}/${slot.model}): ${errText.slice(0, 160)}`
        ),
        { status: resp.status }
      );
    }

    lastErr.allExhausted = true;
    throw lastErr;
  }

  function persistWordTranslation(
    wordId: number,
    payload: {
      summaryMm: string;
      usageMm?: string;
      defsJp: string[];
      defsMm: string[];
      examples: Array<{ jp: string; mm: string; tag?: string }>;
      isAdminEdited?: boolean;
    }
  ) {
    const row = db
      .prepare(`SELECT id, kanji_primary, kana_primary, romaji, data_json FROM words WHERE id = ?`)
      .get(wordId) as
      | {
          id: number;
          kanji_primary: string;
          kana_primary: string;
          romaji: string;
          data_json: string;
        }
      | undefined;
    if (!row) throw new Error('Word not found');

    const parsed = JSON.parse(row.data_json);
    const cleanSummary = (payload.summaryMm || '').trim();
    const cleanUsage = (payload.usageMm || '').trim();
    const cleanDefsJp = (payload.defsJp || []).map((s) => s.trim()).filter(Boolean);
    const cleanDefsMm = cleanDefsJp.map((_, i) => (payload.defsMm?.[i] || '').trim());
    const cleanExamples = (payload.examples || [])
      .map((e) => ({
        jp: (e.jp || '').trim(),
        mm: (e.mm || '').trim(),
        tag: e.tag || (payload.isAdminEdited ? 'Admin စိစစ်ပြီး' : 'အသုံးများဝါကျ'),
      }))
      .filter((e) => e.jp && e.mm);

    parsed.defsJp = cleanDefsJp;
    if (Array.isArray(parsed.senses) && parsed.senses.length > 0) {
      parsed.senses[0].glossMm = cleanSummary
        ? cleanSummary.split('၊').map((s: string) => s.trim()).filter(Boolean)
        : [];
      parsed.senses[0].usageMm = cleanUsage;
    }

    const enriched = {
      transVer: ADMIN_TRANS_VER,
      isAdminEdited: Boolean(payload.isAdminEdited),
      summaryMm: cleanSummary,
      defsJp: cleanDefsJp,
      defsMm: cleanDefsMm,
      sensesMm: (parsed.senses || []).map(
        (s: { glossMm?: string[]; usageMm?: string }, idx: number) => ({
          senseIndex: idx,
          glossMm:
            idx === 0 && cleanSummary
              ? cleanSummary.split('၊').map((x) => x.trim())
              : s.glossMm || [],
          usageMm: idx === 0 ? cleanUsage : s.usageMm || '',
        })
      ),
      examples: cleanExamples,
    };

    const tx = db.transaction(() => {
      db.prepare(
        `UPDATE words SET summary_mm = ?, def_jp = ?, data_json = ? WHERE id = ?`
      ).run(cleanSummary, cleanDefsJp[0] || '', JSON.stringify(parsed), wordId);

      db.prepare(
        `INSERT OR REPLACE INTO ai_cache (word_id, enriched_json, updated_at) VALUES (?, ?, datetime('now'))`
      ).run(wordId, JSON.stringify(enriched));

      db.prepare(`DELETE FROM words_fts WHERE word_id = ?`).run(wordId);
      db.prepare(
        `INSERT INTO words_fts (word_id, kanji_forms, kana_forms, romaji, gloss_mm, gloss_en)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(
        wordId,
        row.kanji_primary,
        row.kana_primary,
        row.romaji,
        cleanSummary,
        cleanDefsJp[0] || ''
      );

      for (const ex of cleanExamples) {
        const exists = db.prepare(`SELECT 1 FROM sentences WHERE jp = ? LIMIT 1`).get(ex.jp);
        if (!exists) {
          db.prepare(
            `INSERT INTO sentences (jp, mm, en, source) VALUES (?, ?, '', 'curated')`
          ).run(ex.jp, ex.mm);
        }
      }
    });
    tx();

    return enriched;
  }

  function buildGroupWhereSql(group: string): string {
    if (group === 'N5') return `w.jlpt = 5`;
    if (group === 'N4') return `w.jlpt = 4`;
    if (group === 'N3') return `w.jlpt = 3`;
    if (group === 'N2') return `w.jlpt = 2`;
    if (group === 'N1') return `w.jlpt = 1`;
    if (group === 'ONOMATOPOEIA') return `w.categories LIKE '%,onomatopoeia,%'`;
    if (group === 'KOTOWAZA')
      return `(w.categories LIKE '%,kotowaza,%' OR w.categories LIKE '%,yoji,%' OR w.categories LIKE '%,idiom,%')`;
    if (group === 'SLANG') return `w.categories LIKE '%,slang,%'`;
    if (group === 'COMMON_NO_JLPT') return `w.jlpt IS NULL AND w.is_common = 1`;
    if (group === 'OTHER_NON_LEVEL') return `w.jlpt IS NULL AND w.is_common = 0`;
    return `1 = 1`;
  }

  function countRemainingGrammar(): number {
    try {
      return (
        db
          .prepare(
            `SELECT COUNT(*) AS c FROM grammar_points WHERE examples_json = '[]' OR length(examples_json) <= 4 OR meaning_mm = ''`
          )
          .get() as { c: number }
      ).c;
    } catch {
      return 0;
    }
  }

  interface IncompleteWordTask {
    id: number;
    kanji: string;
    kana: string;
    allDefsJp: string[];
    existingDefsMm: string[];
    missingDefs: Array<{ idx: number; jp: string }>;
    missingWiktEx: Array<{ idx: number; jp: string }>;
    enriched: Record<string, unknown>;
  }

  function scanIncompleteTranslatedWords(limit = 0): {
    totalIncompleteWords: number;
    incompleteDefsCount: number;
    untranslatedWiktCount: number;
    tasks: IncompleteWordTask[];
  } {
    const rows = db
      .prepare(
        `SELECT w.id, w.kanji_primary, w.kana_primary, w.data_json, a.enriched_json
         FROM words w
         JOIN ai_cache a ON a.word_id = w.id
         ORDER BY COALESCE(w.jlpt, 0) DESC, w.is_common DESC, w.id ASC`
      )
      .all() as Array<{
      id: number;
      kanji_primary: string;
      kana_primary: string;
      data_json: string;
      enriched_json: string;
    }>;

    let totalIncompleteWords = 0;
    let incompleteDefsCount = 0;
    let untranslatedWiktCount = 0;
    const tasks: IncompleteWordTask[] = [];

    for (const r of rows) {
      let parsed: { defsJp?: string[]; wiktExamples?: string[] } = {};
      let enriched: {
        defsJp?: string[];
        defsMm?: string[];
        examples?: Array<{ jp: string; mm?: string; tag?: string }>;
        [k: string]: unknown;
      } = {};
      try {
        parsed = JSON.parse(r.data_json || '{}');
        enriched = JSON.parse(r.enriched_json || '{}');
      } catch {
        continue;
      }

      const jpDefs = (
        Array.isArray(enriched.defsJp) && enriched.defsJp.length > 0
          ? enriched.defsJp
          : parsed.defsJp || []
      ).filter((d) => d && d.trim());
      const mmDefs = Array.isArray(enriched.defsMm) ? enriched.defsMm : [];

      const missingDefs: Array<{ idx: number; jp: string }> = [];
      for (let i = 0; i < jpDefs.length; i++) {
        if (!(mmDefs[i] || '').trim()) {
          missingDefs.push({ idx: i, jp: jpDefs[i] });
        }
      }

      const exTranslated = new Set(
        (enriched.examples || []).filter((e) => e.jp && (e.mm || '').trim()).map((e) => e.jp.trim())
      );
      const missingWiktEx: Array<{ idx: number; jp: string }> = [];
      (parsed.wiktExamples || []).forEach((wex, i) => {
        const clean = (wex || '').trim();
        if (clean && !exTranslated.has(clean)) {
          missingWiktEx.push({ idx: i, jp: clean });
        }
      });

      if (missingDefs.length > 0) incompleteDefsCount++;
      if (missingWiktEx.length > 0) untranslatedWiktCount++;

      if (missingDefs.length > 0 || missingWiktEx.length > 0) {
        totalIncompleteWords++;
        if (limit > 0 && tasks.length < limit) {
          tasks.push({
            id: r.id,
            kanji: r.kanji_primary,
            kana: r.kana_primary,
            allDefsJp: jpDefs,
            existingDefsMm: mmDefs,
            missingDefs,
            missingWiktEx,
            enriched,
          });
        }
      }
    }

    return { totalIncompleteWords, incompleteDefsCount, untranslatedWiktCount, tasks };
  }

  function countRemainingForGroup(group: string): number {
    if (group === 'REPAIR_INCOMPLETE') {
      return scanIncompleteTranslatedWords(0).totalIncompleteWords;
    }
    if (group === 'GRAMMAR_ALL') {
      return countRemainingGrammar();
    }
    if (group === 'KANJI_ALL') {
      return (
        db
          .prepare(
            `SELECT COUNT(*) AS c FROM kanji WHERE meanings_mm IS NULL OR meanings_mm = '[]' OR length(meanings_mm) <= 2`
          )
          .get() as { c: number }
      ).c;
    }
    const whereSql = buildGroupWhereSql(group);
    const wordRem = (
      db
        .prepare(
          `SELECT COUNT(*) AS c FROM words w LEFT JOIN ai_cache a ON a.word_id = w.id
           WHERE (${whereSql}) AND a.word_id IS NULL AND w.summary_mm = ''`
        )
        .get() as { c: number }
    ).c;
    if (group === 'ALL_DB') {
      const kRem = (
        db
          .prepare(
            `SELECT COUNT(*) AS c FROM kanji WHERE meanings_mm IS NULL OR meanings_mm = '[]' OR length(meanings_mm) <= 2`
          )
          .get() as { c: number }
      ).c;
      return wordRem + kRem + countRemainingGrammar();
    }
    return wordRem;
  }

  function launchBatchRunner(group: string, requestedLimit: number) {
    if (batchState.running) return;
    const continuous = requestedLimit <= 0;
    const initialRemaining = countRemainingForGroup(group);
    if (initialRemaining === 0) return;

    const cfgInit = readNormalizedConfig();
    cfgInit.autoResume = { active: true, group, limit: requestedLimit };
    saveNormalizedConfig(cfgInit);

    batchState.running = true;
    batchState.targetGroup = group;
    batchState.continuous = continuous;
    batchState.doneInSession = 0;
    batchState.totalRemainingAtStart = continuous
      ? initialRemaining
      : Math.min(requestedLimit, initialRemaining);
    batchState.remainingNow = initialRemaining;
    batchState.currentWord = '';
    batchState.statusNote = 'စတင်ချိတ်ဆက်နေသည်...';
    batchState.lastError = '';
    batchState.stopRequested = false;

    void (async () => {
      try {
        while (!batchState.stopRequested) {
          if (!continuous && batchState.doneInSession >= requestedLimit) break;

          const liveCfg = readNormalizedConfig();
          if (liveCfg.apiKeys.length === 0) break;

          // Phase A: Remaining Kanji
          if (group === 'ALL_DB' || group === 'KANJI_ALL') {
            const kTodo = db
              .prepare(
                `SELECT literal, onyomi, kunyomi FROM kanji
                 WHERE meanings_mm IS NULL OR meanings_mm = '[]' OR length(meanings_mm) <= 2
                 ORDER BY COALESCE(freq, 99999) ASC LIMIT 60`
              )
              .all() as Array<{ literal: string; onyomi: string; kunyomi: string }>;

            if (kTodo.length > 0) {
              batchState.currentWord = `ခန်းဂျိ: ${kTodo
                .slice(0, 8)
                .map((k) => k.literal)
                .join('、')}...`;
              batchState.statusNote = 'ခန်းဂျိ အဓိပ္ပာယ်များ ဘာသာပြန်နေသည်...';

              const kInput = kTodo.map((k) => ({
                literal: k.literal,
                on: JSON.parse(k.onyomi || '[]').slice(0, 2),
                kun: JSON.parse(k.kunyomi || '[]').slice(0, 2),
              }));
              const kPrompt = `အောက်ပါ ဂျပန်ခန်းဂျိများကို အင်္ဂလိပ်မဖြတ်ဘဲ မြန်မာလူမျိုး နားလည်လွယ်သော သဘာဝကျသည့် မြန်မာအဓိပ္ပာယ် ၁-၃ ခုစီသို့ တိုက်ရိုက်ဘာသာပြန်ပါ။
Input JSON:
${JSON.stringify(kInput)}`;

              try {
                const { data: kOut, usedModel, usedKeyLabel } = await callGeminiDynamicJson<
                  Array<{ literal: string; meaningsMm: string[] }>
                >(kPrompt, { expectArray: true, responseSchema: KANJI_RESPONSE_SCHEMA });
                batchState.activeModel = usedModel;
                batchState.activeKeyLabel = usedKeyLabel;

                let savedK = 0;
                const tx = db.transaction(() => {
                  for (const item of kOut || []) {
                    const mms = (item.meaningsMm || []).map((x) => x.trim()).filter(Boolean);
                    if (item.literal && mms.length > 0) {
                      db.prepare(`UPDATE kanji SET meanings_mm = ? WHERE literal = ?`).run(
                        JSON.stringify(mms),
                        item.literal.trim()
                      );
                      savedK++;
                    }
                  }
                });
                tx();
                batchState.doneInSession += savedK;
                batchState.remainingNow = countRemainingForGroup(group);
                batchState.lastError = '';
                continue;
              } catch (err) {
                batchState.lastError = err instanceof Error ? err.message : 'Kanji batch error';
                batchState.statusNote =
                  '⏳ Key နှင့် Model အားလုံး Limit ခေတ္တပြည့်နေ၍ ၁၅ စက္ကန့် စောင့်ပြီး အလိုအလျောက် ပြန်ဆက်ပါမည်...';
                await new Promise((r) => setTimeout(r, 15000));
                continue;
              }
            } else if (group === 'KANJI_ALL') {
              break;
            }
          }

          // Phase A2: JLPT N5-N1 Grammar Points (`文法`) needing full examples & explanations
          if (group === 'ALL_DB' || group === 'GRAMMAR_ALL') {
            const gTodo = db
              .prepare(
                `SELECT id, pattern, kana, jlpt, formation_jp, meaning_mm, explanation_mm
                 FROM grammar_points
                 WHERE examples_json = '[]' OR length(examples_json) <= 4 OR meaning_mm = ''
                 ORDER BY jlpt DESC, id ASC LIMIT 20`
              )
              .all() as Array<{
              id: number;
              pattern: string;
              kana: string;
              jlpt: number;
              formation_jp: string;
              meaning_mm: string;
              explanation_mm: string;
            }>;

            if (gTodo.length > 0) {
              batchState.currentWord = `သဒ္ဒါ: ${gTodo
                .slice(0, 4)
                .map((g) => g.pattern)
                .join('、')}`;
              batchState.statusNote = 'JLPT သဒ္ဒါရှင်းလင်းချက်နှင့် ဥပမာဝါကျများ ဘာသာပြန်နေသည်...';

              const gPrompt = `သင်သည် ဝါရင့် ဂျပန်–မြန်မာ သဒ္ဒါဆရာကြီးဖြစ်သည်။
အောက်ပါ JLPT သဒ္ဒါပုံစံများ (文法) အတွက် အင်္ဂလိပ်မဖြတ်ဘဲ မြန်မာကျောင်းသားများ ချက်ချင်းနားလည်လွယ်မည့်-
1. formationJp (接続 ဆက်သွယ်တည်ဆောက်ပုံ — ဂျပန်လို တိကျစွာ)
2. meaningMm (မြန်မာလို အတိုချုပ်အဓိပ္ပာယ်)
3. explanationMm (ဘယ်လိုအခြေအနေမှာ သုံးသလဲ၊ ဆင်တူသဒ္ဒါနှင့် ဘာကွာသလဲ စာဆန်ပြီး သဘာဝကျသော မြန်မာရှင်းလင်းချက်)
4. nuanceJp (ဂျပန်လို သဒ္ဒါအနှစ်ချုပ် ၁ ကြောင်း)
5. examples (သဘာဝကျသော ဂျပန်–မြန်မာ ဥပမာဝါကျ ၃ ကြောင်းစီ) ကို ထုတ်ပေးပါ။

Input JSON:
${JSON.stringify(gTodo)}`;

              try {
                const { data: gOut, usedModel, usedKeyLabel } = await callGeminiDynamicJson<
                  Array<{
                    id: number;
                    formationJp: string;
                    meaningMm: string;
                    explanationMm: string;
                    nuanceJp?: string;
                    examples: Array<{ jp: string; mm: string }>;
                  }>
                >(gPrompt, { expectArray: true, responseSchema: GRAMMAR_BATCH_RESPONSE_SCHEMA });
                batchState.activeModel = usedModel;
                batchState.activeKeyLabel = usedKeyLabel;

                let savedG = 0;
                const tx = db.transaction(() => {
                  for (const item of gOut || []) {
                    if (!item.id || !item.meaningMm || !(item.examples || []).length) continue;
                    db.prepare(
                      `UPDATE grammar_points
                       SET formation_jp = COALESCE(NULLIF(?, ''), formation_jp),
                           meaning_mm = ?,
                           explanation_mm = ?,
                           nuance_jp = COALESCE(NULLIF(?, ''), nuance_jp),
                           examples_json = ?,
                           updated_at = datetime('now')
                       WHERE id = ?`
                    ).run(
                      (item.formationJp || '').trim(),
                      item.meaningMm.trim(),
                      (item.explanationMm || '').trim(),
                      (item.nuanceJp || '').trim(),
                      JSON.stringify(item.examples),
                      item.id
                    );
                    savedG++;
                  }
                });
                tx();
                batchState.doneInSession += savedG;
                batchState.remainingNow = countRemainingForGroup(group);
                batchState.lastError = '';
                continue;
              } catch (err) {
                batchState.lastError = err instanceof Error ? err.message : 'Grammar batch error';
                batchState.statusNote =
                  '⏳ Limit ခေတ္တပြည့်နေ၍ ၁၅ စက္ကန့် စောင့်ပြီး သဒ္ဒါဘာသာပြန် ပြန်ဆက်ပါမည်...';
                await new Promise((r) => setTimeout(r, 15000));
                continue;
              }
            } else if (group === 'GRAMMAR_ALL') {
              batchState.statusNote = 'JLPT သဒ္ဒါ (Grammar) အားလုံး ၁၀၀% ဘာသာပြန်ပြီးစီးပါပြီ!';
              const cfgDone = readNormalizedConfig();
              cfgDone.autoResume = { active: false, group, limit: 0 };
              saveNormalizedConfig(cfgDone);
              break;
            }
          }

          // Phase A3: Repair Incomplete Definitions (`defsMm` blank/short) & Untranslated `国語辞典` Examples!
          if (group === 'REPAIR_INCOMPLETE') {
            const repairLimit = Math.min(35, Math.max(12, Math.floor(liveCfg.chunkSize / 2)));
            const { tasks: repairTasks } = scanIncompleteTranslatedWords(repairLimit);
            if (repairTasks.length === 0) {
              batchState.statusNote =
                'ဘာသာပြန် မပြည့်စုံသေးသော စာလုံးအားလုံး (Definition + 国語辞典 ဥပမာ) ၁၀၀% ပြန်ဖြည့်ပြီးစီးပါပြီ!';
              const cfgDone = readNormalizedConfig();
              cfgDone.autoResume = { active: false, group, limit: 0 };
              saveNormalizedConfig(cfgDone);
              break;
            }

            batchState.currentWord = `ပြန်ဖြည့်နေသည်: ${repairTasks
              .slice(0, 5)
              .map((t) => t.kanji)
              .join('、')}`;
            batchState.statusNote =
              'ကျန်နေသော Definition အကြောင်းများနှင့် 国語辞典 ဥပမာဝါကျများကို 1-to-1 ပြန်ဖြည့်နေသည်...';

            const rInput = repairTasks.map((t) => ({
              id: t.id,
              kanji: t.kanji,
              kana: t.kana,
              missingDefs: t.missingDefs,
              missingWiktEx: t.missingWiktEx,
            }));

            const rPrompt = `သင်သည် မြန်မာလူမျိုး ဝါရင့် ဂျပန်–မြန်မာ အဘိဓာန်ပညာရှင်ဖြစ်သည်။
အောက်ပါ စကားလုံးတစ်ခုချင်းစီ၏ ကျန်နေသေးသော ဂျပန်ဖွင့်ဆိုချက် (missingDefs) နှင့် ဥပမာဝါကျ (missingWiktEx) **အားလုံးကို တစ်ကြောင်းမှ မချန်ဘဲ** အင်္ဂလိပ်မဖြတ်ဘဲ သဘာဝကျကျ မြန်မာလို တိုက်ရိုက်ဘာသာပြန်ပေးပါ။
- missingDefs ထဲရှိ idx တိုင်းအတွက် defs array ထဲတွင် တူညီသော idx နှင့် မြန်မာဘာသာပြန် (mm) အပြည့်အစုံ ပါရမည် (အလွတ် "" လုံးဝမထည့်ရ)။
- missingWiktEx ထဲရှိ idx တိုင်းအတွက် wiktEx array ထဲတွင် တူညီသော idx နှင့် မြန်မာဘာသာပြန် (mm) အပြည့်အစုံ ပါရမည်။

Input JSON:
${JSON.stringify(rInput)}`;

            try {
              const { data: rOut, usedModel, usedKeyLabel } = await callGeminiDynamicJson<
                Array<{
                  id: number;
                  defs?: Array<{ idx: number; mm: string }>;
                  wiktEx?: Array<{ idx: number; mm: string }>;
                }>
              >(rPrompt, { expectArray: true, responseSchema: REPAIR_INCOMPLETE_SCHEMA });

              batchState.activeModel = usedModel;
              batchState.activeKeyLabel = usedKeyLabel;

              let repairedCount = 0;
              const tx = db.transaction(() => {
                for (const item of rOut || []) {
                  const task = repairTasks.find((t) => t.id === item.id);
                  if (!task) continue;
                  const nextDefsMm = task.allDefsJp.map((_, i) => (task.existingDefsMm[i] || '').trim());
                  for (const d of item.defs || []) {
                    if (d && typeof d.idx === 'number' && d.mm?.trim() && d.idx < nextDefsMm.length) {
                      nextDefsMm[d.idx] = d.mm.trim();
                    }
                  }

                  const existingEx = Array.isArray(task.enriched.examples)
                    ? [...(task.enriched.examples as Array<{ jp: string; mm: string; tag?: string }>)]
                    : [];
                  const exMap = new Map(existingEx.map((e) => [e.jp, e]));
                  for (const wx of item.wiktEx || []) {
                    const origW = task.missingWiktEx.find((m) => m.idx === wx.idx);
                    if (origW && wx.mm?.trim()) {
                      exMap.set(origW.jp, { jp: origW.jp, mm: wx.mm.trim(), tag: '国語辞典' });
                      const sentExists = db
                        .prepare(`SELECT 1 FROM sentences WHERE jp = ? LIMIT 1`)
                        .get(origW.jp);
                      if (!sentExists) {
                        db.prepare(
                          `INSERT INTO sentences (jp, mm, en, source) VALUES (?, ?, '', 'curated')`
                        ).run(origW.jp, wx.mm.trim());
                      }
                    }
                  }

                  const nextEnriched = {
                    ...task.enriched,
                    defsJp: task.allDefsJp,
                    defsMm: nextDefsMm,
                    examples: Array.from(exMap.values()),
                  };
                  db.prepare(
                    `INSERT OR REPLACE INTO ai_cache (word_id, enriched_json, updated_at) VALUES (?, ?, datetime('now'))`
                  ).run(task.id, JSON.stringify(nextEnriched));
                  repairedCount++;
                }
              });
              tx();
              batchState.doneInSession += repairedCount;
              batchState.remainingNow = countRemainingForGroup(group);
              batchState.lastError = '';
              continue;
            } catch (err) {
              batchState.lastError = err instanceof Error ? err.message : 'Repair batch error';
              batchState.statusNote =
                '⏳ Limit ခေတ္တပြည့်နေ၍ ၁၅ စက္ကန့် စောင့်ပြီး မပြည့်စုံသေးသော စာလုံးများ ပြန်ဖြည့်ပါမည်...';
              await new Promise((r) => setTimeout(r, 15000));
              continue;
            }
          }

          // Phase B: Untranslated Words (includes wiktExamples so 国語辞典 examples get translated too!)
          const whereSql = buildGroupWhereSql(group);
          const isPinned8k = /^gemini-(?:1\.|2\.0)/.test(liveCfg.preferredModel);
          const targetBatchSize = isPinned8k ? Math.min(28, liveCfg.chunkSize) : liveCfg.chunkSize;
          const chunkLimit = continuous
            ? targetBatchSize
            : Math.min(targetBatchSize, requestedLimit - batchState.doneInSession);

          const wSlice = db
            .prepare(
              `SELECT w.id, w.kanji_primary, w.kana_primary, w.pos_primary, w.data_json
               FROM words w
               LEFT JOIN ai_cache a ON a.word_id = w.id
               WHERE (${whereSql}) AND a.word_id IS NULL AND w.summary_mm = ''
               ORDER BY
                 CASE
                   WHEN w.jlpt IS NOT NULL THEN 0
                   WHEN COALESCE(w.categories, '') != '' THEN 1
                   WHEN w.is_common = 1 THEN 2
                   WHEN length(w.def_jp) > 0 THEN 3
                   ELSE 4
                 END ASC,
                 COALESCE(w.jlpt, 0) DESC,
                 w.is_common DESC,
                 w.id ASC
               LIMIT ?`
            )
            .all(chunkLimit) as Array<{
            id: number;
            kanji_primary: string;
            kana_primary: string;
            pos_primary: string;
            data_json: string;
          }>;

          if (wSlice.length === 0) {
            batchState.statusNote = 'ရွေးချယ်ထားသော အုပ်စု ၁၀၀% ဘာသာပြန်ပြီးစီးပါပြီ!';
            const cfgDone = readNormalizedConfig();
            cfgDone.autoResume = { active: false, group, limit: 0 };
            saveNormalizedConfig(cfgDone);
            break;
          }

          batchState.currentWord = wSlice
            .slice(0, 5)
            .map((s) => s.kanji_primary)
            .join('、');
          batchState.statusNote = 'ဝေါဟာရနှင့် ဥပမာဝါကျများ သဘာဝကျကျ ဘာသာပြန်နေသည်...';

          const inputItems = wSlice.map((r) => {
            const p = JSON.parse(r.data_json);
            return {
              id: r.id,
              kanji: r.kanji_primary,
              kana: r.kana_primary,
              pos: JSON.parse(r.pos_primary || '[]').slice(0, 3),
              defsJp: (p.defsJp || []).slice(0, 6),
              wiktEx: (p.wiktExamples || []).slice(0, 4),
            };
          });

          const prompt = `သင်သည် မြန်မာလူမျိုး ဝါရင့် ဂျပန်–မြန်မာ အဘိဓာန်ပညာရှင်ဖြစ်သည်။
အောက်ပါ ဂျပန်စကားလုံးများကို အင်္ဂလိပ်မဖြတ်ဘဲ မြန်မာလူမျိုး ဖတ်လိုက်သည်နှင့် ချက်ချင်းနားလည်သဘောပေါက်သော သဘာဝကျသည့် မြန်မာစကားအသုံးအနှုန်းစစ်စစ်သို့ ဘာသာပြန်ပါ။
- စကားလုံးချင်း တိုက်ရိုက်ကပ်ပြန်ခြင်း လုံးဝမလုပ်ရ။
- **အထူးအရေးကြီး (1-to-1 Definitions):** Input ရှိ defsJp တွင် စာကြောင်း N ကြောင်း ပါဝင်ပါက defsMm တွင်လည်း **အတိအကျ N ကြောင်း** (တစ်ကြောင်းချင်းစီ 1-to-1) မြန်မာဘာသာပြန် အပြည့်အစုံ ပါရမည် — စာကြောင်းပေါင်းချုံ့ခြင်း၊ နောက်အကြောင်းများကို အလွတ် "" ချန်ထားခြင်း လုံးဝမလုပ်ရ။ စာဆန်ပြီး ရှင်းလင်းချောမွေ့စွာ ရေးပါ (ဗျ/နော်/ရှင့် မပါရ)။ defsJp အလွတ်ဖြစ်နေပါက newDefsJp တွင် ဂျပန်လို ဖွင့်ဆိုချက် ၁ ကြောင်းရေးပြီး defsMm တွင် မြန်မာပြန်ထည့်ပါ။
- examples တွင် wiktEx ပါဝါကျများအားလုံးကို မြန်မာပြန်ထည့်ပေးပြီး စုစုပေါင်း သဘာဝကျသော ဂျပန်–မြန်မာ ဥပမာဝါကျ အနည်းဆုံး ၃ ကြောင်းစီ ပြည့်အောင် ထည့်ပေးပါ။

Input JSON:
${JSON.stringify(inputItems)}`;

          try {
            const { data: resArr, usedModel, usedKeyLabel } = await callGeminiDynamicJson<
              Array<{
                id: number;
                summaryMm: string;
                usageMm?: string;
                newDefsJp?: string[];
                defsMm?: string[];
                examples?: Array<{ jp: string; mm: string }>;
              }>
            >(prompt, {
              expectArray: true,
              responseSchema: WORD_BATCH_RESPONSE_SCHEMA,
              maxChunkSizeCheck: true,
            });
            batchState.activeModel = usedModel;
            batchState.activeKeyLabel = usedKeyLabel;

            let savedInChunk = 0;
            for (const item of resArr || []) {
              const orig = inputItems.find((x) => x.id === item.id);
              if (!orig || !item.summaryMm?.trim()) continue;
              const finalDefsJp =
                orig.defsJp.length > 0
                  ? orig.defsJp
                  : (item.newDefsJp || []).map((s) => s.trim()).filter(Boolean);
              persistWordTranslation(orig.id, {
                summaryMm: item.summaryMm,
                usageMm: item.usageMm || '',
                defsJp: finalDefsJp,
                defsMm: item.defsMm || [],
                examples: item.examples || [],
                isAdminEdited: false,
              });
              savedInChunk++;
            }

            batchState.doneInSession += savedInChunk;
            batchState.remainingNow = countRemainingForGroup(group);
            batchState.lastError = '';
          } catch (err) {
            batchState.lastError = err instanceof Error ? err.message : 'Batch error';
            batchState.statusNote =
              '⏳ လက်ရှိ Key နှင့် Model အားလုံး Limit ခေတ္တပြည့်နေ၍ ၁၅ စက္ကန့် စောင့်ပြီး တူညီသောအသုတ်ကို အလိုအလျောက် ပြန်ဆက်ပါမည်...';
            await new Promise((r) => setTimeout(r, 15000));
          }
        }
      } finally {
        batchState.running = false;
        batchState.currentWord = '';
        if (batchState.stopRequested) {
          batchState.statusNote = 'ခေတ္တရပ်နားထားပါသည် (အချိန်မရွေး ပြန်ဆက်နိုင်ပါသည်)။';
        }
      }
    })();
  }

  // 1. Admin Status & Dynamic Key List
  app.get('/api/admin/status', async (_req, res) => {
    const cfg = readNormalizedConfig();
    const firstKey =
      cfg.apiKeys.find((k) => k.id === cfg.activeKeyId)?.key || cfg.apiKeys[0]?.key || '';
    const availableModels = firstKey ? await fetchAvailableGeminiModels(firstKey) : [];
    const ordered = getOrderedModelsForKey(availableModels, cfg.preferredModel);
    const resolvedModel = batchState.activeModel || (firstKey ? ordered[0] : '');

    const now = Date.now();
    const savedKeysPublic = cfg.apiKeys.map((k) => {
      const activeCooldowns = Array.from(cooldownUntil.entries()).filter(
        ([ck, until]) => ck.startsWith(`${k.id}::`) && until > now
      ).length;
      return {
        id: k.id,
        label: k.label,
        maskedKey: maskKey(k.key),
        coolingModelsCount: activeCooldowns,
      };
    });

    const totalDbWords = (db.prepare(`SELECT COUNT(*) AS c FROM words`).get() as { c: number }).c;
    const summaryMmCount = (
      db
        .prepare(
          `SELECT COUNT(*) AS c FROM words w LEFT JOIN ai_cache a ON a.word_id = w.id
           WHERE w.summary_mm != '' OR a.word_id IS NOT NULL`
        )
        .get() as { c: number }
    ).c;
    const totalKanji = (db.prepare(`SELECT COUNT(*) AS c FROM kanji`).get() as { c: number }).c;
    const doneKanji = (
      db.prepare(`SELECT COUNT(*) AS c FROM kanji WHERE length(meanings_mm) > 2`).get() as {
        c: number;
      }
    ).c;

    const levelCounts = [5, 4, 3, 2, 1].map((lvl) => {
      const tot = (
        db.prepare(`SELECT COUNT(*) AS c FROM words WHERE jlpt = ?`).get(lvl) as { c: number }
      ).c;
      const done = (
        db
          .prepare(
            `SELECT COUNT(*) AS c FROM words w LEFT JOIN ai_cache a ON a.word_id = w.id
             WHERE w.jlpt = ? AND (w.summary_mm != '' OR a.word_id IS NOT NULL)`
          )
          .get(lvl) as { c: number }
      ).c;
      return { label: `JLPT N${lvl}`, key: `N${lvl}`, total: tot, done };
    });

    const nonLevelCommonTot = (
      db
        .prepare(`SELECT COUNT(*) AS c FROM words WHERE jlpt IS NULL AND is_common = 1`)
        .get() as { c: number }
    ).c;
    const nonLevelCommonDone = (
      db
        .prepare(
          `SELECT COUNT(*) AS c FROM words w LEFT JOIN ai_cache a ON a.word_id = w.id
           WHERE w.jlpt IS NULL AND w.is_common = 1 AND (w.summary_mm != '' OR a.word_id IS NOT NULL)`
        )
        .get() as { c: number }
    ).c;

    const nonLevelOtherTot = (
      db
        .prepare(`SELECT COUNT(*) AS c FROM words WHERE jlpt IS NULL AND is_common = 0`)
        .get() as { c: number }
    ).c;
    const nonLevelOtherDone = (
      db
        .prepare(
          `SELECT COUNT(*) AS c FROM words w LEFT JOIN ai_cache a ON a.word_id = w.id
           WHERE w.jlpt IS NULL AND w.is_common = 0 AND (w.summary_mm != '' OR a.word_id IS NOT NULL)`
        )
        .get() as { c: number }
    ).c;

    const grammarTot = (
      db.prepare(`SELECT COUNT(*) AS c FROM grammar_points`).get() as { c: number }
    ).c;
    const grammarDone = (
      db
        .prepare(
          `SELECT COUNT(*) AS c FROM grammar_points WHERE examples_json != '[]' AND length(examples_json) > 4 AND meaning_mm != ''`
        )
        .get() as { c: number }
    ).c;

    const countCatPair = (whereClause: string) => {
      const tot = (
        db.prepare(`SELECT COUNT(*) AS c FROM words w WHERE ${whereClause}`).get() as { c: number }
      ).c;
      const done = (
        db
          .prepare(
            `SELECT COUNT(*) AS c FROM words w LEFT JOIN ai_cache a ON a.word_id = w.id
             WHERE (${whereClause}) AND (w.summary_mm != '' OR a.word_id IS NOT NULL)`
          )
          .get() as { c: number }
      ).c;
      return { total: tot, done };
    };

    const onomStat = countCatPair(`w.categories LIKE '%,onomatopoeia,%'`);
    const kotoStat = countCatPair(
      `(w.categories LIKE '%,kotowaza,%' OR w.categories LIKE '%,yoji,%' OR w.categories LIKE '%,idiom,%')`
    );
    const slangStat = countCatPair(`w.categories LIKE '%,slang,%'`);

    res.json({
      hasApiKey: cfg.apiKeys.length > 0,
      savedKeys: savedKeysPublic,
      activeKeyId: cfg.activeKeyId,
      preferredModel: cfg.preferredModel,
      autoFallbackModelOn429: cfg.autoFallbackModelOn429,
      chunkSize: cfg.chunkSize,
      resolvedModel,
      availableModels,
      totalDbWords,
      summaryMmCount,
      totalKanji,
      doneKanji,
      tierStats: [
        ...levelCounts,
        {
          label: '📘 သဒ္ဒါ (JLPT Grammar)',
          key: 'GRAMMAR_ALL',
          total: grammarTot,
          done: grammarDone,
        },
        {
          label: '🔊 မြည်သံစွဲ (Onomatopoeia)',
          key: 'ONOMATOPOEIA',
          total: onomStat.total,
          done: onomStat.done,
        },
        {
          label: '🏮 စကားပုံ & 四字熟語 (Kotowaza)',
          key: 'KOTOWAZA',
          total: kotoStat.total,
          done: kotoStat.done,
        },
        {
          label: '💬 ဗန်းစကား (Slang)',
          key: 'SLANG',
          total: slangStat.total,
          done: slangStat.done,
        },
        {
          label: 'Level မသတ်မှတ်ထားသော အသုံးများစာလုံး',
          key: 'COMMON_NO_JLPT',
          total: nonLevelCommonTot,
          done: nonLevelCommonDone,
        },
        {
          label: 'ကျန်ရှိသော အထူး/ရှားပါး စာလုံးအားလုံး',
          key: 'OTHER_NON_LEVEL',
          total: nonLevelOtherTot,
          done: nonLevelOtherDone,
        },
        {
          label: 'ခန်းဂျိ အားလုံး (Kanji)',
          key: 'KANJI_ALL',
          total: totalKanji,
          done: doneKanji,
        },
      ],
      batchState,
    });
  });

  // 2. Dynamic Key & Model Management
  app.post('/api/admin/config', async (req, res) => {
    try {
      const {
        geminiApiKey,
        keyLabel,
        activeKeyId,
        preferredModel,
        autoFallbackModelOn429,
        chunkSize,
      } = req.body || {};
      const cfg = readNormalizedConfig();

      if (typeof geminiApiKey === 'string' && geminiApiKey.trim()) {
        const rawTokens = geminiApiKey
          .split(/[\n,]+/)
          .map((s: string) => s.trim())
          .filter(Boolean);

        let lastAddedId = '';
        for (const tk of rawTokens) {
          const existing = cfg.apiKeys.find((x) => x.key === tk);
          if (existing) {
            if (keyLabel?.trim() && rawTokens.length === 1) {
              existing.label = keyLabel.trim();
            }
            lastAddedId = existing.id;
          } else {
            const id = crypto.randomUUID().slice(0, 8);
            const label =
              keyLabel?.trim() && rawTokens.length === 1
                ? keyLabel.trim()
                : `Key ${cfg.apiKeys.length + 1}`;
            cfg.apiKeys.push({ id, label, key: tk });
            lastAddedId = id;
            await fetchAvailableGeminiModels(tk, true);
          }
        }
        if (cfg.apiKeys.length > 1) {
          cfg.activeKeyId = 'auto_rotate';
        } else if (lastAddedId) {
          cfg.activeKeyId = lastAddedId;
        }
      }

      if (typeof activeKeyId === 'string' && activeKeyId.trim()) {
        cfg.activeKeyId = activeKeyId.trim();
      }
      if (typeof preferredModel === 'string' && preferredModel.trim()) {
        cfg.preferredModel = preferredModel.trim();
      }
      if (typeof autoFallbackModelOn429 === 'boolean') {
        cfg.autoFallbackModelOn429 = autoFallbackModelOn429;
      }
      if (chunkSize !== undefined && Number(chunkSize) >= 10) {
        cfg.chunkSize = Math.min(100, Math.max(10, Number(chunkSize)));
      }

      saveNormalizedConfig(cfg);

      const checkKey =
        cfg.apiKeys.find((k) => k.id === cfg.activeKeyId)?.key || cfg.apiKeys[0]?.key || '';
      const avail = checkKey ? await fetchAvailableGeminiModels(checkKey) : [];
      const detectedModel = checkKey
        ? getOrderedModelsForKey(avail, cfg.preferredModel)[0]
        : '';

      res.json({
        ok: true,
        detectedModel,
        savedKeysCount: cfg.apiKeys.length,
        activeKeyId: cfg.activeKeyId,
      });
    } catch (e) {
      res.status(400).json({ error: e instanceof Error ? e.message : 'Config error' });
    }
  });

  app.delete('/api/admin/keys/:id', (req, res) => {
    const id = String(req.params.id || '');
    const cfg = readNormalizedConfig();
    cfg.apiKeys = cfg.apiKeys.filter((k) => k.id !== id);
    if (cfg.activeKeyId === id) {
      cfg.activeKeyId = cfg.apiKeys.length > 1 ? 'auto_rotate' : cfg.apiKeys[0]?.id || 'auto_rotate';
    }
    saveNormalizedConfig(cfg);
    res.json({ ok: true });
  });

  app.put('/api/admin/keys/:id', async (req, res) => {
    const id = String(req.params.id || '');
    const { label, key } = req.body || {};
    const cfg = readNormalizedConfig();
    const target = cfg.apiKeys.find((k) => k.id === id);
    if (!target) {
      res.status(404).json({ error: 'Key not found' });
      return;
    }
    if (typeof label === 'string' && label.trim()) target.label = label.trim();
    if (typeof key === 'string' && key.trim()) {
      target.key = key.trim();
      for (const ck of Array.from(cooldownUntil.keys())) {
        if (ck.startsWith(`${id}::`)) cooldownUntil.delete(ck);
      }
      await fetchAvailableGeminiModels(target.key, true);
    }
    saveNormalizedConfig(cfg);
    res.json({ ok: true });
  });

  // 3. Admin Manual Edit Save for a Single Word
  app.put('/api/admin/word/:id', (req, res) => {
    try {
      const wordId = Number(req.params.id);
      const { summaryMm = '', usageMm = '', defsJp = [], defsMm = [], examples = [] } =
        req.body || {};
      const enriched = persistWordTranslation(wordId, {
        summaryMm,
        usageMm,
        defsJp,
        defsMm,
        examples,
        isAdminEdited: true,
      });
      res.json({ ok: true, aiEnriched: enriched });
    } catch (e) {
      res.status(400).json({ error: e instanceof Error ? e.message : 'Save failed' });
    }
  });

  // 4. 1-Click Gemini AI Translation for a Single Word
  app.post('/api/admin/word/:id/ai-generate', async (req, res) => {
    try {
      const wordId = Number(req.params.id);
      const row = db
        .prepare(
          `SELECT id, kanji_primary, kana_primary, pos_primary, data_json FROM words WHERE id = ?`
        )
        .get(wordId) as
        | {
            id: number;
            kanji_primary: string;
            kana_primary: string;
            pos_primary: string;
            data_json: string;
          }
        | undefined;
      if (!row) {
        res.status(404).json({ error: 'Word not found' });
        return;
      }

      const parsed = JSON.parse(row.data_json);
      const defsJp: string[] = (req.body?.defsJp || parsed.defsJp || []).slice(0, 8);
      const nativeSentences: string[] = (
        req.body?.nativeSentences || parsed.wiktExamples || []
      ).slice(0, 10);

      const prompt = `သင်သည် မြန်မာလူမျိုး ဝါရင့် ဂျပန်–မြန်မာ အဘိဓာန်ပညာရှင် (Lexicographer) ဖြစ်သည်။
အင်္ဂလိပ်ဘာသာကို လုံးဝကြားမခံဘဲ ဂျပန်မှ မြန်မာလူမျိုး ဖတ်လိုက်သည်နှင့် ချက်ချင်းနားလည်သဘောပေါက်သော သဘာဝကျသည့် မြန်မာဘာသာပြန်အစစ်သို့ ဘာသာပြန်ပါ။
- စကားလုံးချင်း တိုက်ရိုက်ကပ်ပြန်ခြင်း လုံးဝမလုပ်ရ။
- ဖွင့်ဆိုချက် (defsMm) တွင် စာဆန်သော်လည်း ရှင်းလင်းချောမွေ့သည့် အရေးအသားဖြင့် ရေးပါ (ဗျ/နော်/ရှင့် လုံးဝမပါရ)။

စကားလုံး: ${row.kanji_primary}（ဖတ်ပုံ: ${row.kana_primary}）
ဝါစင်္ဂ (POS): ${row.pos_primary}
ဂျပန်–ဂျပန် ဖွင့်ဆိုချက်များ (defsJp): ${JSON.stringify(defsJp)}
ဂျပန် ဥပမာဝါကျများ (ပါသမျှအားလုံးကို ဘာသာပြန်ပြီး ၁၀ ကြောင်းပြည့်အောင် သဘာဝကျသော ဂျပန်ဝါကျများ ထပ်ဖြည့်ပါ): ${JSON.stringify(nativeSentences)}

Return JSON:
{
  "summaryMm": "သဘာဝကျပြီး တိကျသော မြန်မာအဓိပ္ပာယ် ၁-၃ ခု (၊ ဖြင့်ခြားပါ)",
  "usageMm": "လက်တွေ့ သုံးနှုန်းပုံမှတ်စု ၁ ကြောင်း",
  "defsJp": ["မူရင်း defsJp ပါလျှင် မူရင်းအတိုင်း၊ မပါလျှင် ဂျပန်လို ၁-၂ ချက်"],
  "defsMm": ["defsJp တစ်ချက်ချင်းစီ၏ သဘာဝကျသော မြန်မာရှင်းလင်းချက်"],
  "examples": [
    { "jp": "တကယ့်ဂျပန်အသုံး သဘာဝကျသော ဥပမာဝါကျ (၁၀ ကြောင်း)", "mm": "သဘာဝကျသော မြန်မာဘာသာပြန်" }
  ]
}`;

      const { data: out, usedModel, usedKeyLabel } = await callGeminiDynamicJson<{
        summaryMm: string;
        usageMm?: string;
        defsJp?: string[];
        defsMm: string[];
        examples: Array<{ jp: string; mm: string }>;
      }>(prompt);
      batchState.activeModel = usedModel;
      batchState.activeKeyLabel = usedKeyLabel;

      const finalDefsJp = defsJp.length > 0 ? defsJp : out.defsJp || [];
      const saved = persistWordTranslation(wordId, {
        summaryMm: out.summaryMm || '',
        usageMm: out.usageMm || '',
        defsJp: finalDefsJp,
        defsMm: out.defsMm || [],
        examples: out.examples || [],
        isAdminEdited: false,
      });

      res.json({ ok: true, aiEnriched: saved });
    } catch (e) {
      res.status(500).json({ error: e instanceof Error ? e.message : 'AI generation failed' });
    }
  });

  // 4b. On-Demand Gemini Sentence Batch Translator (for untranslated 国語辞典 & "Load 10 More" Massif examples!)
  // Automatically persists translated sentences into `sentences` AND `ai_cache` so they only translate once!
  app.post('/api/sentences/translate', async (req, res) => {
    try {
      const cfg = readNormalizedConfig();
      if (cfg.apiKeys.length === 0) {
        res.json({ ok: false, items: [] });
        return;
      }

      const wordId = Number(req.body?.wordId || 0);
      const rawInput: Array<{ jp: string; tag?: string }> = Array.isArray(req.body?.sentences)
        ? req.body.sentences
        : [];
      const cleanList = rawInput
        .map((x) => ({ jp: String(x?.jp || '').trim(), tag: x?.tag || 'ဂျပန်အသုံးဝါကျ' }))
        .filter((x) => x.jp.length > 0)
        .slice(0, 15);

      if (cleanList.length === 0) {
        res.json({ ok: true, items: [] });
        return;
      }

      // First check if any of these sentences already exist in our SQLite `sentences` corpus!
      const preMatched = new Map<string, string>();
      const needAi: string[] = [];
      for (const item of cleanList) {
        const hit = db
          .prepare(`SELECT mm FROM sentences WHERE jp = ? AND mm != '' LIMIT 1`)
          .get(item.jp) as { mm: string } | undefined;
        if (hit?.mm) {
          preMatched.set(item.jp, hit.mm);
        } else if (!needAi.includes(item.jp)) {
          needAi.push(item.jp);
        }
      }

      if (needAi.length > 0) {
        const indexedInput = needAi.map((jp, idx) => ({ idx, jp }));
        const prompt = `သင်သည် မြန်မာလူမျိုး ဝါရင့် ဂျပန်–မြန်မာ ဘာသာပြန်ပညာရှင်ဖြစ်သည်။
အောက်ပါ ဂျပန်ဥပမာဝါကျ ${needAi.length} ကြောင်းလုံးကို တစ်ကြောင်းမှ မချန်ဘဲ အင်္ဂလိပ်မဖြတ်ဘဲ ဂျပန်ဝါကျ၏ ဆိုလိုရင်းနှင့် လေသံအတိုင်း မြန်မာလူမျိုး ဖတ်လိုက်သည်နှင့် သဘာဝကျကျ နားလည်လွယ်သော မြန်မာဝါကျများသို့ တိုက်ရိုက်ဘာသာပြန်ပါ။
Input ရှိ idx (0 မှ ${needAi.length - 1}) တိုင်းအတွက် { idx, mm } အတိအကျ ပြန်ထုတ်ပေးပါ။

Input JSON:
${JSON.stringify(indexedInput)}`;

        let aiPairs: Array<{ idx: number; mm: string }> = [];
        try {
          const out = await callGeminiDynamicJson<Array<{ idx: number; mm: string }>>(prompt, {
            expectArray: true,
            responseSchema: SENTENCE_BATCH_RESPONSE_SCHEMA,
          });
          aiPairs = out.data || [];
        } catch {
          // One quick retry in case concurrent batch briefly saturated a model
          await new Promise((r) => setTimeout(r, 2500));
          const out2 = await callGeminiDynamicJson<Array<{ idx: number; mm: string }>>(prompt, {
            expectArray: true,
            responseSchema: SENTENCE_BATCH_RESPONSE_SCHEMA,
          });
          aiPairs = out2.data || [];
        }

        aiPairs.forEach((pair, pos) => {
          const mm = (pair?.mm || '').trim();
          if (!mm) return;
          const targetIdx = typeof pair.idx === 'number' && needAi[pair.idx] ? pair.idx : pos;
          const targetJp = needAi[targetIdx];
          if (targetJp) preMatched.set(targetJp, mm);
        });
      }

      const finalItems = cleanList.map((c) => ({
        jp: c.jp,
        mm: preMatched.get(c.jp) || '',
        tag: c.tag,
      }));

      // Persist all newly translated sentences into `sentences` AND `ai_cache` for `wordId`!
      const tx = db.transaction(() => {
        for (const it of finalItems) {
          if (!it.mm) continue;
          const exists = db.prepare(`SELECT 1 FROM sentences WHERE jp = ? LIMIT 1`).get(it.jp);
          if (!exists) {
            db.prepare(
              `INSERT INTO sentences (jp, mm, en, source) VALUES (?, ?, '', 'curated')`
            ).run(it.jp, it.mm);
          }
        }

        if (wordId > 0) {
          const aiRow = db
            .prepare(`SELECT enriched_json FROM ai_cache WHERE word_id = ?`)
            .get(wordId) as { enriched_json: string } | undefined;
          if (aiRow) {
            const enriched = JSON.parse(aiRow.enriched_json);
            const existingEx: Array<{ jp: string; mm: string; tag?: string }> =
              enriched.examples || [];
            const exMap = new Map(existingEx.map((e) => [e.jp, e]));
            for (const it of finalItems) {
              if (!it.mm) continue;
              exMap.set(it.jp, { jp: it.jp, mm: it.mm, tag: it.tag });
            }
            enriched.examples = Array.from(exMap.values());
            db.prepare(
              `INSERT OR REPLACE INTO ai_cache (word_id, enriched_json, updated_at) VALUES (?, ?, datetime('now'))`
            ).run(wordId, JSON.stringify(enriched));
          }
        }
      });
      tx();

      res.json({ ok: true, items: finalItems });
    } catch (e) {
      res.status(500).json({
        ok: false,
        error: e instanceof Error ? e.message : 'Sentence translation failed',
        items: [],
      });
    }
  });

  // 4c. On-Demand 1-to-1 Missing Definition Lines Translator (fixes words where line 2/3/4 was left untranslated!)
  app.post('/api/word/:id/translate-missing-defs', async (req, res) => {
    try {
      const cfg = readNormalizedConfig();
      if (cfg.apiKeys.length === 0) {
        res.json({ ok: false, defsMm: [] });
        return;
      }

      const wordId = Number(req.params.id || 0);
      const row = db
        .prepare(`SELECT id, kanji_primary, kana_primary, data_json FROM words WHERE id = ?`)
        .get(wordId) as
        | { id: number; kanji_primary: string; kana_primary: string; data_json: string }
        | undefined;
      if (!row) {
        res.status(404).json({ ok: false, error: 'Word not found' });
        return;
      }

      const parsed = JSON.parse(row.data_json || '{}');
      const aiRow = db
        .prepare(`SELECT enriched_json FROM ai_cache WHERE word_id = ?`)
        .get(wordId) as { enriched_json: string } | undefined;
      const enriched = aiRow ? JSON.parse(aiRow.enriched_json) : null;

      const reqDefsJp: string[] = Array.isArray(req.body?.defsJp) ? req.body.defsJp : [];
      const jpDefs = (
        reqDefsJp.length > 0
          ? reqDefsJp
          : enriched?.defsJp?.length > 0
          ? enriched.defsJp
          : parsed.defsJp || []
      )
        .map((s: string) => String(s || '').trim())
        .filter(Boolean);

      const existingMm: string[] = Array.isArray(enriched?.defsMm) ? [...enriched.defsMm] : [];
      const nextDefsMm = jpDefs.map((_: string, i: number) => (existingMm[i] || '').trim());
      const missing = jpDefs
        .map((jp: string, idx: number) => ({ idx, jp }))
        .filter((x: { idx: number; jp: string }) => !nextDefsMm[x.idx]);

      if (missing.length === 0) {
        res.json({ ok: true, defsMm: nextDefsMm });
        return;
      }

      const prompt = `သင်သည် မြန်မာလူမျိုး ဝါရင့် ဂျပန်–မြန်မာ အဘိဓာန်ပညာရှင်ဖြစ်သည်။
ဂျပန်စကားလုံး "${row.kanji_primary} (${row.kana_primary})" ၏ အောက်ပါ ဂျပန်–ဂျပန် အဘိဓာန် ဖွင့်ဆိုချက် (国語辞典) ${missing.length} ကြောင်းလုံးကို တစ်ကြောင်းမှ မချန်ဘဲ အင်္ဂလိပ်မဖြတ်ဘဲ စာဆန်ပြီး မြန်မာလူမျိုး နားလည်လွယ်သော မြန်မာအဓိပ္ပာယ်သို့ တိုက်ရိုက်ဘာသာပြန်ပါ (ဗျ/နော်/ရှင့် မပါရ)။
Input ရှိ idx တိုင်းအတွက် { idx, mm } အတိအကျ ပြန်ထုတ်ပေးပါ။

Input JSON:
${JSON.stringify(missing)}`;

      const { data: translated } = await callGeminiDynamicJson<Array<{ idx: number; mm: string }>>(
        prompt,
        { expectArray: true, responseSchema: SENTENCE_BATCH_RESPONSE_SCHEMA }
      );

      (translated || []).forEach((item, pos) => {
        const mm = (item?.mm || '').trim();
        if (!mm) return;
        const targetIdx =
          typeof item.idx === 'number' && item.idx >= 0 && item.idx < nextDefsMm.length
            ? item.idx
            : missing[pos]?.idx;
        if (typeof targetIdx === 'number') {
          nextDefsMm[targetIdx] = mm;
        }
      });

      // Persist immediately into ai_cache!
      const updatedEnriched = enriched
        ? { ...enriched, defsJp: jpDefs, defsMm: nextDefsMm }
        : {
            transVer: ADMIN_TRANS_VER,
            summaryMm: nextDefsMm[0] || '',
            defsJp: jpDefs,
            defsMm: nextDefsMm,
            sensesMm: [],
            examples: [],
          };

      db.prepare(
        `INSERT OR REPLACE INTO ai_cache (word_id, enriched_json, updated_at) VALUES (?, ?, datetime('now'))`
      ).run(wordId, JSON.stringify(updatedEnriched));

      res.json({ ok: true, defsMm: nextDefsMm });
    } catch (e) {
      res.status(500).json({
        ok: false,
        error: e instanceof Error ? e.message : 'Definition translation failed',
        defsMm: [],
      });
    }
  });

  // 4d. Live Database Completeness & External Corpus Update Audit (`GET /api/admin/audit`)
  app.get('/api/admin/audit', async (_req, res) => {
    try {
      const scan = scanIncompleteTranslatedWords(0);
      const totalWords = (db.prepare(`SELECT COUNT(*) AS c FROM words`).get() as { c: number }).c;
      const translatedWords = (
        db
          .prepare(
            `SELECT COUNT(*) AS c FROM words w LEFT JOIN ai_cache a ON a.word_id = w.id
             WHERE w.summary_mm != '' OR a.word_id IS NOT NULL`
          )
          .get() as { c: number }
      ).c;
      const missingDefJp = (
        db.prepare(`SELECT COUNT(*) AS c FROM words WHERE def_jp IS NULL OR def_jp = ''`).get() as {
          c: number;
        }
      ).c;
      const grammarTotal = (
        db.prepare(`SELECT COUNT(*) AS c FROM grammar_points`).get() as { c: number }
      ).c;
      const grammarIncomplete = countRemainingGrammar();

      // Check latest official jmdict-simplified release tag on GitHub (non-blocking 6s timeout)
      let latestGithubRelease = '';
      let latestPublishedAt = '';
      try {
        const ghRes = await fetch(
          'https://api.github.com/repos/scriptin/jmdict-simplified/releases/latest',
          {
            headers: { 'User-Agent': 'KotobaMM-Audit/1.0' },
            signal: AbortSignal.timeout(6000),
          }
        );
        if (ghRes.ok) {
          const gh = (await ghRes.json()) as { tag_name?: string; published_at?: string };
          latestGithubRelease = gh.tag_name || '';
          latestPublishedAt = (gh.published_at || '').slice(0, 10);
        }
      } catch {
        // Offline or GitHub rate-limited
      }

      res.json({
        ok: true,
        totalWords,
        translatedWords,
        untranslatedWords: totalWords - translatedWords,
        incompleteDefsWords: scan.incompleteDefsCount,
        untranslatedWiktExWords: scan.untranslatedWiktCount,
        totalRepairableWords: scan.totalIncompleteWords,
        missingDefJp,
        grammarTotal,
        grammarIncomplete,
        latestGithubRelease,
        latestPublishedAt,
      });
    } catch (e) {
      res.status(500).json({ ok: false, error: e instanceof Error ? e.message : 'Audit failed' });
    }
  });

  // 5. Start / Stop Continuous Full-Database Auto-Translator
  app.post('/api/admin/batch/start', (req, res) => {
    const cfg = readNormalizedConfig();
    if (cfg.apiKeys.length === 0) {
      res.status(400).json({ error: 'Gemini API Key အရင်ထည့်သွင်းသိမ်းဆည်းပေးပါ။' });
      return;
    }
    if (batchState.running) {
      res.json({ ok: true, batchState });
      return;
    }

    const group = String(req.body?.group || 'ALL_DB');
    const requestedLimit = Number(req.body?.limit ?? 0);
    launchBatchRunner(group, requestedLimit);
    res.json({ ok: true, batchState });
  });

  app.post('/api/admin/batch/stop', (_req, res) => {
    batchState.stopRequested = true;
    const cfg = readNormalizedConfig();
    cfg.autoResume = { active: false, group: batchState.targetGroup || 'ALL_DB', limit: 0 };
    saveNormalizedConfig(cfg);
    res.json({ ok: true });
  });

  // 5b. 1-Click AI Enrich for a Single Grammar Point
  app.post('/api/admin/grammar/:id/ai-generate', async (req, res) => {
    try {
      const id = Number(req.params.id);
      const row = db.prepare(`SELECT * FROM grammar_points WHERE id = ?`).get(id) as
        | {
            id: number;
            pattern: string;
            kana: string;
            jlpt: number;
            formation_jp: string;
          }
        | undefined;
      if (!row) {
        res.status(404).json({ ok: false, error: 'Grammar point not found' });
        return;
      }

      const prompt = `သင်သည် ဝါရင့် ဂျပန်–မြန်မာ သဒ္ဒါဆရာကြီးဖြစ်သည်။
JLPT N${row.jlpt} သဒ္ဒါပုံစံ "${row.pattern}" (လက်ရှိ接続: "${row.formation_jp}") အတွက် အင်္ဂလိပ်မဖြတ်ဘဲ-
- formationJp (接続 ဆက်သွယ်တည်ဆောက်ပုံ အပြည့်အစုံ)
- meaningMm (မြန်မာလို အတိုချုပ်အဓိပ္ပာယ်)
- explanationMm (အသုံးပြုပုံ၊ အခြေအနေ၊ ဆင်တူသဒ္ဒါနှင့် ကွာခြားချက်ကို မြန်မာလူမျိုး နားလည်လွယ်စွာ ရှင်းလင်းချက်)
- nuanceJp (ဂျပန်လို 文法解説 ၁-၂ ကြောင်း)
- examples (သဘာဝကျသော ဂျပန်–မြန်မာ ဥပမာဝါကျ ၅ ကြောင်း) ကို JSON Array (၁ ခုတည်း id=${row.id}) ဖြင့် ထုတ်ပေးပါ။`;

      const { data } = await callGeminiDynamicJson<
        Array<{
          id: number;
          formationJp: string;
          meaningMm: string;
          explanationMm: string;
          nuanceJp?: string;
          examples: Array<{ jp: string; mm: string }>;
        }>
      >(prompt, { expectArray: true, responseSchema: GRAMMAR_BATCH_RESPONSE_SCHEMA });

      const first = (data || [])[0];
      if (!first) {
        res.status(500).json({ ok: false, error: 'AI မှ သဒ္ဒါရလဒ် မထွက်လာပါ။' });
        return;
      }

      db.prepare(
        `UPDATE grammar_points
         SET formation_jp = ?, meaning_mm = ?, explanation_mm = ?, nuance_jp = ?, examples_json = ?, updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        first.formationJp.trim(),
        first.meaningMm.trim(),
        first.explanationMm.trim(),
        (first.nuanceJp || '').trim(),
        JSON.stringify(first.examples || []),
        row.id
      );

      res.json({
        ok: true,
        item: {
          id: row.id,
          pattern: row.pattern,
          kana: row.kana,
          jlpt: row.jlpt,
          formationJp: first.formationJp.trim(),
          meaningMm: first.meaningMm.trim(),
          explanationMm: first.explanationMm.trim(),
          nuanceJp: (first.nuanceJp || '').trim(),
          examples: first.examples || [],
        },
      });
    } catch (e) {
      res.status(500).json({ ok: false, error: e instanceof Error ? e.message : 'AI error' });
    }
  });

  // 5c. Admin Bulk Add / AI Auto-Discover New Grammar, Slang, Kotowaza, or Onomatopoeia!
  app.post('/api/admin/lexicon/add-pack', async (req, res) => {
    try {
      const category = String(req.body?.category || 'slang') as
        | 'grammar'
        | 'slang'
        | 'kotowaza'
        | 'onomatopoeia';
      const jlpt = Math.min(5, Math.max(1, Number(req.body?.jlpt) || 3));
      const rawText = String(req.body?.itemsText || '').trim();
      const requestedItems = rawText
        ? rawText
            .split(/[\n,、]+/)
            .map((s) => s.trim())
            .filter(Boolean)
            .slice(0, 25)
        : [];

      if (category === 'grammar') {
        const existingPatterns = (
          db
            .prepare(`SELECT pattern FROM grammar_points WHERE jlpt = ?`)
            .all(jlpt) as Array<{ pattern: string }>
        ).map((r) => r.pattern);

        const gPrompt =
          requestedItems.length > 0
            ? `အောက်ပါ ဂျပန်သဒ္ဒါပုံစံများ (JLPT N${jlpt}) ကို အင်္ဂလိပ်မဖြတ်ဘဲ formationJp (接続), meaningMm, explanationMm, nuanceJp နှင့် သဘာဝကျသော ဂျပန်–မြန်မာ ဥပမာဝါကျ ၃ ကြောင်းစီဖြင့် JSON ထုတ်ပေးပါ:\n${JSON.stringify(
                requestedItems
              )}`
            : `JLPT N${jlpt} အဆင့်အတွက် အရေးကြီးသော်လည်း အောက်ပါစာရင်းထဲတွင် မပါသေးသော ဂျပန်သဒ္ဒါပုံစံအသစ် (文法) ၁၂ ခုကို ရွေးထုတ်ပြီး formationJp (接続), meaningMm, explanationMm, nuanceJp နှင့် သဘာဝကျသော ဂျပန်–မြန်မာ ဥပမာဝါကျ ၃ ကြောင်းစီဖြင့် JSON ထုတ်ပေးပါ။\nရှိပြီးသားစာရင်း (ထပ်မထုတ်ရ): ${JSON.stringify(
                existingPatterns.slice(0, 120)
              )}`;

        const { data: gPack } = await callGeminiDynamicJson<
          Array<{
            pattern: string;
            kana?: string;
            jlpt: number;
            formationJp: string;
            meaningMm: string;
            explanationMm: string;
            nuanceJp?: string;
            examples: Array<{ jp: string; mm: string }>;
          }>
        >(gPrompt, { expectArray: true, responseSchema: NEW_GRAMMAR_PACK_SCHEMA });

        let added = 0;
        const tx = db.transaction(() => {
          for (const g of gPack || []) {
            const pat = (g.pattern || '').trim();
            if (!pat || !g.meaningMm) continue;
            db.prepare(
              `INSERT INTO grammar_points (pattern, kana, jlpt, formation_jp, meaning_mm, explanation_mm, nuance_jp, examples_json, source)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'admin_ai')
               ON CONFLICT(pattern) DO UPDATE SET
                 formation_jp = excluded.formation_jp,
                 meaning_mm = excluded.meaning_mm,
                 explanation_mm = excluded.explanation_mm,
                 nuance_jp = excluded.nuance_jp,
                 examples_json = excluded.examples_json,
                 updated_at = datetime('now')`
            ).run(
              pat,
              (g.kana || '').trim(),
              g.jlpt || jlpt,
              (g.formationJp || '').trim(),
              g.meaningMm.trim(),
              (g.explanationMm || '').trim(),
              (g.nuanceJp || '').trim(),
              JSON.stringify(g.examples || [])
            );
            added++;
          }
        });
        tx();
        res.json({ ok: true, addedCount: added, category });
        return;
      }

      // Word-based categories: Slang / Kotowaza / Onomatopoeia
      const catLabelMap: Record<string, { desc: string; dbCat: string; miscTag: string; posMm: string }> = {
        slang: {
          desc: 'ဂျပန်နိုင်ငံတွင် လက်ရှိခေတ်စားနေသော ခေတ်ပေါ် လူငယ်သုံး/SNS Slang (若者言葉・ネットスラング)',
          dbCat: ',slang,net_slang,',
          miscTag: 'net-sl',
          posMm: 'ဗန်းစကား (俗語・スラング)',
        },
        kotowaza: {
          desc: 'ဂျပန်လူမျိုးများ အသုံးများသော စကားပုံနှင့် ဆိုရိုးစကားများ (ことわざ・四字熟語・慣用句)',
          dbCat: ',kotowaza,',
          miscTag: 'proverb',
          posMm: 'စကားပုံ (ことわざ)',
        },
        onomatopoeia: {
          desc: 'ဂျပန်နေ့စဉ်စကားပြောတွင် အသုံးများသော မြည်သံစွဲနှင့် အမူအရာပြစကားလုံးများ (擬音語・擬態語)',
          dbCat: ',onomatopoeia,',
          miscTag: 'on-mim',
          posMm: 'မြည်သံစွဲ/အမူအရာပြ (擬音・擬態語)',
        },
      };
      const meta = catLabelMap[category] || catLabelMap.slang;

      const existingSample = (
        db
          .prepare(`SELECT kanji_primary FROM words WHERE categories LIKE ? ORDER BY id DESC LIMIT 80`)
          .all(`%${category}%`) as Array<{ kanji_primary: string }>
      ).map((r) => r.kanji_primary);

      const wPrompt =
        requestedItems.length > 0
          ? `အောက်ပါ ဂျပန်စကားလုံးများ (${meta.desc}) ကို အင်္ဂလိပ်မဖြတ်ဘဲ kanji, kana (Hiragana/Katakana), defJp (ဂျပန်လို အဓိပ္ပာယ်ဖွင့်ဆိုချက်), summaryMm (သဘာဝကျသော မြန်မာအဓိပ္ပာယ်), usageMm (အသုံးပြုပုံရှင်းလင်းချက်) နှင့် သဘာဝကျသော ဂျပန်–မြန်မာ ဥပမာဝါကျ ၃ ကြောင်းစီဖြင့် JSON ထုတ်ပေးပါ:\n${JSON.stringify(
              requestedItems
            )}`
          : `${meta.desc} ၁၂ ခု (အောက်ပါ ရှိပြီးသားစာရင်းတွင် မပါသေးသော အသစ်များ) ကို ရွေးထုတ်ပြီး အင်္ဂလိပ်မဖြတ်ဘဲ kanji, kana, defJp (ဂျပန်လို ဖွင့်ဆိုချက်), summaryMm (သဘာဝကျသော မြန်မာအဓိပ္ပာယ်), usageMm နှင့် ဂျပန်–မြန်မာ ဥပမာဝါကျ ၃ ကြောင်းစီဖြင့် JSON ထုတ်ပေးပါ။\nရှိပြီးသားစာရင်း: ${JSON.stringify(
              existingSample
            )}`;

      const { data: wPack } = await callGeminiDynamicJson<
        Array<{
          kanji: string;
          kana: string;
          defJp: string;
          summaryMm: string;
          usageMm?: string;
          examples: Array<{ jp: string; mm: string }>;
        }>
      >(wPrompt, { expectArray: true, responseSchema: NEW_WORD_PACK_SCHEMA });

      let addedWords = 0;
      const maxIdRow = db.prepare(`SELECT COALESCE(MAX(id), 9000000) AS m FROM words`).get() as {
        m: number;
      };
      let nextCustomId = Math.max(9500000, maxIdRow.m + 1);

      for (const item of wPack || []) {
        const kj = (item.kanji || '').trim();
        const kn = (item.kana || kj).trim();
        if (!kj || !item.summaryMm) continue;

        const existing = db
          .prepare(`SELECT id, categories FROM words WHERE kanji_primary = ? AND kana_primary = ? LIMIT 1`)
          .get(kj, kn) as { id: number; categories: string | null } | undefined;

        let targetId: number;
        if (existing) {
          targetId = existing.id;
          const mergedCats = new Set(
            [...(existing.categories || '').split(','), ...meta.dbCat.split(',')].filter(Boolean)
          );
          db.prepare(`UPDATE words SET categories = ? WHERE id = ?`).run(
            `,${Array.from(mergedCats).join(',')},`,
            targetId
          );
        } else {
          targetId = nextCustomId++;
          const dataObj = {
            kanji: [kj],
            kana: [kn],
            defsJp: item.defJp ? [item.defJp] : [],
            wiktExamples: [],
            customCategories: meta.dbCat.split(',').filter(Boolean),
            senses: [
              {
                pos: ['exp'],
                posMm: [meta.posMm],
                misc: [meta.miscTag],
                glossEn: [],
                glossMm: item.summaryMm.split(/[၊,]/).map((s) => s.trim()).filter(Boolean),
                usageMm: item.usageMm || '',
                examples: item.examples || [],
              },
            ],
          };
          db.prepare(
            `INSERT INTO words
             (id, kanji_primary, kana_primary, romaji, is_common, jlpt, pitch, pos_primary, summary_mm, summary_en, data_json, def_jp, categories)
             VALUES (?, ?, ?, '', 1, NULL, NULL, ?, ?, '', ?, ?, ?)`
          ).run(
            targetId,
            kj,
            kn,
            JSON.stringify([meta.posMm]),
            item.summaryMm.trim(),
            JSON.stringify(dataObj),
            (item.defJp || '').trim(),
            meta.dbCat
          );
          db.prepare(
            `INSERT INTO words_fts (word_id, kanji_forms, kana_forms, romaji, gloss_mm, gloss_en) VALUES (?, ?, ?, '', ?, '')`
          ).run(targetId, kj, kn, item.summaryMm.trim());
        }

        persistWordTranslation(targetId, {
          summaryMm: item.summaryMm.trim(),
          usageMm: item.usageMm || '',
          defsJp: item.defJp ? [item.defJp.trim()] : [],
          defsMm: [item.summaryMm.trim()],
          examples: item.examples || [],
          isAdminEdited: true,
        });
        addedWords++;
      }

      res.json({ ok: true, addedCount: addedWords, category });
    } catch (e) {
      res.status(500).json({ ok: false, error: e instanceof Error ? e.message : 'Add pack failed' });
    }
  });

  // 6. 1-Click Export Mobile Bundle + Build Signed APK + Push Auto-Update to GitHub!
  app.post('/api/admin/publish', (req, res) => {
    const notes =
      String(req.body?.releaseNotes || '').trim() ||
      'အက်ဒမင် စိစစ်ပြင်ဆင်ထားသော သဘာဝကျသည့် မြန်မာဘာသာပြန်အသစ်များ ပါဝင်သော ဗားရှင်းသစ်။';

    const child = spawn('python', [path.join(rootDir, 'scripts', 'export_mobile_bundle.py')], {
      cwd: rootDir,
    });

    let logs = '';
    child.stdout?.on('data', (d) => (logs += d.toString()));
    child.stderr?.on('data', (d) => (logs += d.toString()));

    child.on('close', (code) => {
      if (code !== 0) {
        res.status(500).json({ error: `Export failed: ${logs.slice(-300)}` });
        return;
      }
      const pub = spawn('python', [path.join(rootDir, 'scripts', 'publish_update.py'), notes], {
        cwd: rootDir,
      });
      let pubLogs = '';
      pub.stdout?.on('data', (d) => (pubLogs += d.toString()));
      pub.stderr?.on('data', (d) => (pubLogs += d.toString()));
      pub.on('close', (pCode) => {
        if (pCode !== 0) {
          res.status(500).json({ error: `Publish failed: ${pubLogs.slice(-400)}` });
          return;
        }
        res.json({ ok: true, message: 'APK အသစ်ထုတ်၍ GitHub Auto-Update သို့ တင်ပြီးပါပြီ!' });
      });
    });
  });

  // Auto-resume background batch on server startup if it was actively running before a restart!
  setTimeout(() => {
    const cfg = readNormalizedConfig();
    if (cfg.apiKeys.length > 0 && cfg.autoResume?.active && !batchState.running) {
      console.log(
        `[KotobaMM Admin] Auto-resuming continuous translation batch (${cfg.autoResume.group})...`
      );
      launchBatchRunner(cfg.autoResume.group || 'ALL_DB', cfg.autoResume.limit ?? 0);
    }
  }, 1500);
}
