import type { Express } from 'express';
import type Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

interface AdminConfig {
  geminiApiKey?: string;
  preferredModel?: string;
}

interface BatchState {
  running: boolean;
  targetGroup: string;
  done: number;
  total: number;
  currentWord: string;
  lastError: string;
  stopRequested: boolean;
}

export const ADMIN_TRANS_VER = 999;

export function registerAdminRoutes(app: Express, db: Database.Database, rootDir: string) {
  const configPath = path.join(rootDir, 'data', 'admin_config.json');
  let cachedWorkingModel = '';

  const batchState: BatchState = {
    running: false,
    targetGroup: '',
    done: 0,
    total: 0,
    currentWord: '',
    lastError: '',
    stopRequested: false,
  };

  function readConfig(): AdminConfig {
    try {
      if (fs.existsSync(configPath)) {
        return JSON.parse(fs.readFileSync(configPath, 'utf-8')) as AdminConfig;
      }
    } catch {
      // Ignore
    }
    return {};
  }

  function saveConfig(cfg: AdminConfig) {
    fs.writeFileSync(configPath, JSON.stringify(cfg, null, 2), 'utf-8');
  }

  /**
   * Automatically discovers the best available Gemini Flash model on the Admin's API Key
   * so 404 model-name errors NEVER happen!
   */
  async function resolveGeminiModel(apiKey: string, requested?: string): Promise<string> {
    if (requested && requested !== 'auto') return requested;
    if (cachedWorkingModel) return cachedWorkingModel;

    try {
      const listUrl = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(
        apiKey.trim()
      )}`;
      const res = await fetch(listUrl);
      if (res.ok) {
        const data = (await res.json()) as {
          models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
        };
        const available = (data.models || [])
          .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
          .map((m) => (m.name || '').replace(/^models\//, ''));

        const preferredOrder = [
          'gemini-2.5-flash',
          'gemini-2.5-flash-lite',
          'gemini-2.0-flash',
          'gemini-2.0-flash-lite',
          'gemini-1.5-flash',
        ];
        for (const pref of preferredOrder) {
          const hit = available.find((a) => a === pref || a.startsWith(pref));
          if (hit) {
            cachedWorkingModel = hit;
            return hit;
          }
        }
        const anyFlash = available.find((a) => a.includes('flash') && !a.includes('tts') && !a.includes('image'));
        if (anyFlash) {
          cachedWorkingModel = anyFlash;
          return anyFlash;
        }
        if (available[0]) {
          cachedWorkingModel = available[0];
          return available[0];
        }
      }
    } catch {
      // Fallback below
    }
    return 'gemini-2.0-flash';
  }

  async function callGeminiJson<T>(apiKey: string, prompt: string, modelHint?: string): Promise<T> {
    const model = await resolveGeminiModel(apiKey, modelHint);
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(apiKey.trim())}`;

    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.2,
        },
      }),
    });

    if (!resp.ok) {
      cachedWorkingModel = '';
      const errText = await resp.text();
      throw new Error(`Gemini HTTP ${resp.status} (${model}): ${errText.slice(0, 220)}`);
    }

    const body = (await resp.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const raw = body.candidates?.[0]?.content?.parts?.[0]?.text || '';
    return JSON.parse(raw) as T;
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
        tag: e.tag || (payload.isAdminEdited ? 'Admin စိစစ်ပြီး' : 'AI ဘာသာပြန်'),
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
          glossMm: idx === 0 && cleanSummary ? cleanSummary.split('၊').map((x) => x.trim()) : s.glossMm || [],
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
    });
    tx();

    return enriched;
  }

  // 1. Admin Status & Overview Stats
  app.get('/api/admin/status', (_req, res) => {
    const cfg = readConfig();
    const aiCachedCount = (
      db.prepare(`SELECT COUNT(*) AS c FROM ai_cache`).get() as { c: number }
    ).c;
    const summaryMmCount = (
      db.prepare(`SELECT COUNT(*) AS c FROM words WHERE summary_mm != ''`).get() as { c: number }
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
      return { level: lvl, total: tot, done };
    });

    res.json({
      hasApiKey: Boolean(cfg.geminiApiKey?.trim()),
      maskedKey: cfg.geminiApiKey
        ? `${cfg.geminiApiKey.slice(0, 6)}...${cfg.geminiApiKey.slice(-4)}`
        : '',
      preferredModel: cfg.preferredModel || 'auto',
      resolvedModel: cachedWorkingModel || '',
      aiCachedCount,
      summaryMmCount,
      levelCounts,
      batchState,
    });
  });

  // 2. Save & Test Admin Gemini API Key
  app.post('/api/admin/config', async (req, res) => {
    try {
      const { geminiApiKey, preferredModel = 'auto' } = req.body || {};
      const current = readConfig();
      const nextKey =
        typeof geminiApiKey === 'string' && geminiApiKey.trim()
          ? geminiApiKey.trim()
          : current.geminiApiKey || '';

      cachedWorkingModel = '';
      let detectedModel = '';
      if (nextKey) {
        detectedModel = await resolveGeminiModel(nextKey, preferredModel);
      }

      saveConfig({ geminiApiKey: nextKey, preferredModel });
      res.json({ ok: true, detectedModel });
    } catch (e) {
      res.status(400).json({ error: e instanceof Error ? e.message : 'Config error' });
    }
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

  // 4. 1-Click Gemini AI Translation for a Single Word (with Massif native Japanese sentences!)
  app.post('/api/admin/word/:id/ai-generate', async (req, res) => {
    try {
      const cfg = readConfig();
      const apiKey = (req.body?.apiKey || cfg.geminiApiKey || '').trim();
      if (!apiKey) {
        res.status(400).json({
          error: 'Admin စင်တာတွင် Gemini API Key တစ်ကြိမ် ထည့်သွင်းသိမ်းဆည်းပေးပါ။',
        });
        return;
      }

      const wordId = Number(req.params.id);
      const row = db
        .prepare(`SELECT id, kanji_primary, kana_primary, pos_primary, data_json FROM words WHERE id = ?`)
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
      const nativeSentences: string[] = (req.body?.nativeSentences || []).slice(0, 12);

      const prompt = `သင်သည် ဝါရင့် ဂျပန်–မြန်မာ အဘိဓာန်ပညာရှင် (Lexicographer) ဖြစ်သည်။
အင်္ဂလိပ်ဘာသာကို လုံးဝကြားမခံဘဲ ဂျပန်မှ မြန်မာသို့ တိုက်ရိုက် (Pure Japanese -> Literary Burmese) ဘာသာပြန်ပါ။

အရေးကြီး စည်းကမ်းချက်များ -
၁။ မြန်မာစာရေးဟန် (စာဆန်ဆန်၊ ရှင်းလင်းနားလည်လွယ်သော အဘိဓာန်အရေးအသား) ဖြင့်သာ ရေးပါ။
၂။ စကားပြောဟန် (ဗျ၊ တယ်၊ ရဲ့၊ နဲ့၊ ဖို့၊ တာ၊ မယ်၊ ဘူး) လုံးဝ မသုံးရပါ။
၃။ ဂျပန် ဖွင့်ဆိုချက်တွင် 〜こと / 〜事 ဖြင့်ဆုံးပါက 〜ခြင်း / 〜မှု ဖြင့် ဖွင့်ဆိုပါ။
၄။ Myanmar Standard Unicode သာ သုံးပါ (Zawgyi လုံးဝမသုံးရ)။

စကားလုံး: ${row.kanji_primary}（ဖတ်ပုံ: ${row.kana_primary}）
ဝါစင်္ဂ (POS): ${row.pos_primary}
ဂျပန်–ဂျပန် ဖွင့်ဆိုချက်များ (defsJp): ${JSON.stringify(defsJp)}
ဂျပန် ဥပမာဝါကျများ (ရှိလျှင် ၎င်းတို့ကို ဘာသာပြန်ပြီး ၁၀ ကြောင်းပြည့်အောင် သဘာဝကျသော ဂျပန်ဝါကျများ ထပ်ဖြည့်ပေးပါ): ${JSON.stringify(nativeSentences)}

အောက်ပါ JSON ပုံစံအတိုင်းသာ ပြန်ပေးပါ -
{
  "summaryMm": "တိကျရှင်းလင်းသော မြန်မာအဓိပ္ပာယ်များ (၊ ဖြင့်ခြားပါ၊ ဥပမာ - ယားကျိကျိဖြစ်ခြင်း၊ ရှက်ကိုးရှက်ကန်းဖြစ်ခြင်း)",
  "usageMm": "တွဲသုံးရသော ဝိဘတ် (を/に/が) နှင့် သုံးနှုန်းပုံ မှတ်စု ၁-၂ ကြောင်း",
  "defsJp": ["ဂျပန်–ဂျပန် ဖွင့်ဆိုချက် (မူရင်းပါလျှင် မူရင်းအတိုင်းထားပါ၊ မပါလျှင် ဂျပန်လို ၁-၂ ချက် ဖွင့်ပေးပါ)"],
  "defsMm": ["defsJp တစ်ချက်ချင်းစီ၏ စာဆန်သော မြန်မာဘာသာပြန် (အရေအတွက် တူရမည်)"],
  "examples": [
    { "jp": "တကယ့်ဂျပန်လူမျိုးသုံး သဘာဝကျသော ဥပမာဝါကျ (အနည်းဆုံး ၁၀ ကြောင်း)", "mm": "ဆီလျော်မှန်ကန်သော မြန်မာဘာသာပြန်" }
  ]
}`;

      const out = await callGeminiJson<{
        summaryMm: string;
        usageMm?: string;
        defsJp?: string[];
        defsMm: string[];
        examples: Array<{ jp: string; mm: string }>;
      }>(apiKey, prompt, cfg.preferredModel);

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

  // 5. Background Bulk Gemini Pre-Translator (12 words per Gemini request for high speed & low quota!)
  app.post('/api/admin/batch/start', (req, res) => {
    const cfg = readConfig();
    const apiKey = (cfg.geminiApiKey || '').trim();
    if (!apiKey) {
      res.status(400).json({ error: 'Gemini API Key အရင်ထည့်သွင်းသိမ်းဆည်းပေးပါ။' });
      return;
    }
    if (batchState.running) {
      res.json({ ok: true, batchState });
      return;
    }

    const group = String(req.body?.group || 'N5');
    const maxWords = Math.min(Number(req.body?.limit) || 200, 2000);

    let whereSql = `w.jlpt = 5`;
    if (group === 'N4') whereSql = `w.jlpt = 4`;
    else if (group === 'N3') whereSql = `w.jlpt = 3`;
    else if (group === 'N2') whereSql = `w.jlpt = 2`;
    else if (group === 'N1') whereSql = `w.jlpt = 1`;
    else if (group === 'COMMON') whereSql = `w.is_common = 1`;

    const targets = db
      .prepare(
        `SELECT w.id, w.kanji_primary, w.kana_primary, w.pos_primary, w.data_json
         FROM words w
         LEFT JOIN ai_cache a ON a.word_id = w.id
         WHERE (${whereSql}) AND a.word_id IS NULL
         ORDER BY w.is_common DESC, w.id ASC
         LIMIT ?`
      )
      .all(maxWords) as Array<{
      id: number;
      kanji_primary: string;
      kana_primary: string;
      pos_primary: string;
      data_json: string;
    }>;

    batchState.running = true;
    batchState.targetGroup = group;
    batchState.done = 0;
    batchState.total = targets.length;
    batchState.currentWord = '';
    batchState.lastError = '';
    batchState.stopRequested = false;

    void (async () => {
      const CHUNK = 10;
      for (let i = 0; i < targets.length; i += CHUNK) {
        if (batchState.stopRequested) break;
        const slice = targets.slice(i, i + CHUNK);
        batchState.currentWord = slice.map((s) => s.kanji_primary).join('、');

        const inputItems = slice.map((r) => {
          const p = JSON.parse(r.data_json);
          return {
            id: r.id,
            kanji: r.kanji_primary,
            kana: r.kana_primary,
            pos: JSON.parse(r.pos_primary || '[]'),
            defsJp: (p.defsJp || []).slice(0, 4),
          };
        });

        const prompt = `သင်သည် ဂျပန်–မြန်မာ အဘိဓာန်ပညာရှင်ဖြစ်သည်။ အောက်ပါ ဂျပန်စကားလုံးများကို အင်္ဂလိပ်မဖြတ်ဘဲ ဂျပန်မှ စာဆန်သော မြန်မာအဘိဓာန်စာရေးဟန် (Literary Burmese — စကားပြောဟန် ဗျ/တယ်/ရဲ့/နဲ့/ဖို့/တာ လုံးဝမပါရ၊ 〜こと ဆိုလျှင် 〜ခြင်း ဖြင့်ဆုံးပါ) သို့ တိုက်ရိုက်ဘာသာပြန်ပါ။
စာလုံးတစ်လုံးချင်းစီအတွက် တကယ့်ဂျပန်လူမျိုးသုံး သဘာဝကျသော ဥပမာဝါကျ ၄ ကြောင်းစီပါ ထည့်ပေးပါ။

Input JSON:
${JSON.stringify(inputItems)}

Return JSON array matching:
[
  {
    "id": 123,
    "summaryMm": "မြန်မာအဓိပ္ပာယ် ၁၊ မြန်မာအဓိပ္ပာယ် ၂",
    "usageMm": "သုံးနှုန်းပုံမှတ်စု အတို",
    "defsMm": ["defsJp တစ်ခုချင်းစီ၏ စာဆန်သော မြန်မာပြန်"],
    "examples": [{ "jp": "ဂျပန်ဝါကျ", "mm": "မြန်မာပြန်" }]
  }
]`;

        try {
          const resArr = await callGeminiJson<
            Array<{
              id: number;
              summaryMm: string;
              usageMm?: string;
              defsMm?: string[];
              examples?: Array<{ jp: string; mm: string }>;
            }>
          >(apiKey, prompt, cfg.preferredModel);

          for (const item of resArr || []) {
            const orig = inputItems.find((x) => x.id === item.id);
            if (!orig || !item.summaryMm) continue;
            persistWordTranslation(orig.id, {
              summaryMm: item.summaryMm,
              usageMm: item.usageMm || '',
              defsJp: orig.defsJp,
              defsMm: item.defsMm || [],
              examples: item.examples || [],
              isAdminEdited: false,
            });
          }
          batchState.done += slice.length;
        } catch (err) {
          batchState.lastError = err instanceof Error ? err.message : 'Batch error';
          // Wait briefly on rate limit then continue
          await new Promise((r) => setTimeout(r, 3500));
        }
      }
      batchState.running = false;
      batchState.currentWord = '';
    })();

    res.json({ ok: true, batchState });
  });

  app.post('/api/admin/batch/stop', (_req, res) => {
    batchState.stopRequested = true;
    res.json({ ok: true });
  });

  // 6. 1-Click Export Mobile Bundle + Build Signed APK + Push Auto-Update to GitHub!
  app.post('/api/admin/publish', (req, res) => {
    const notes =
      String(req.body?.releaseNotes || '').trim() ||
      'အက်ဒမင် စိစစ်ပြင်ဆင်ထားသော မြန်မာဘာသာပြန်အသစ်များ ပါဝင်သော ဗားရှင်းသစ်။';

    const child = spawn(
      'python',
      [
        path.join(rootDir, 'scripts', 'export_mobile_bundle.py'),
      ],
      { cwd: rootDir }
    );

    let logs = '';
    child.stdout?.on('data', (d) => (logs += d.toString()));
    child.stderr?.on('data', (d) => (logs += d.toString()));

    child.on('close', (code) => {
      if (code !== 0) {
        res.status(500).json({ error: `Export failed: ${logs.slice(-300)}` });
        return;
      }
      const pub = spawn(
        'python',
        [path.join(rootDir, 'scripts', 'publish_update.py'), notes],
        { cwd: rootDir }
      );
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
}
