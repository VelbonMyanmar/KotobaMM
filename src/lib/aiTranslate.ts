import type { AiEnrichmentResult, KanjiDetail, WordDetail, WordSummary } from '../types';
import { fetchLiveJpDefinitions, fetchMassifExamples, getCachedDirectMm } from './jpNativeSources';
import { cacheWordDetailOffline } from './offlineDb';

/**
 * Pure Natural Gemini AI / Admin-Curated Dictionary Mode (v7):
 * - Zero Google Translate machine hallucinations!
 * - Untranslated Wiktionary (国語辞典) examples and "Load 10 More" Massif examples
 *   automatically translate via the server's Gemini AI endpoint (/api/sentences/translate)
 *   when connected to the server, and save permanently to SQLite + IndexedDB!
 */
export const CURRENT_TRANS_VER = 7;

export async function translateSentencesViaServerAi(
  wordId: number,
  sentences: Array<{ jp: string; tag?: string }>
): Promise<Array<{ jp: string; mm: string; tag: string }>> {
  if (sentences.length === 0) return [];
  try {
    const res = await fetch('/api/sentences/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ wordId, sentences }),
    });
    if (!res.ok) {
      return sentences.map((s) => ({ jp: s.jp, mm: '', tag: s.tag || 'ဂျပန်အသုံးဝါကျ' }));
    }
    const data = (await res.json()) as {
      ok?: boolean;
      items?: Array<{ jp: string; mm: string; tag: string }>;
    };
    if (data.ok && Array.isArray(data.items) && data.items.length > 0) {
      return data.items;
    }
  } catch {
    // Offline / standalone mobile fallback: return Japanese sentences cleanly
  }
  return sentences.map((s) => ({ jp: s.jp, mm: '', tag: s.tag || 'ဂျပန်အသုံးဝါကျ' }));
}

export async function autoTranslateWordAll(word: WordDetail): Promise<AiEnrichmentResult> {
  if (word.aiEnriched && word.aiEnriched.summaryMm) {
    return word.aiEnriched;
  }

  let jpDefs = (word.defsJp || []).filter(
    (d) => d && !/(?:参照|を見よ|の漢字表記|の別表記)[。.]?$/.test(d)
  );
  if (jpDefs.length === 0) {
    jpDefs = await fetchLiveJpDefinitions(word.kanji, word.kana);
  }

  const seenJp = new Set<string>((word.parallelSentences || []).map((p) => p.jp));
  const rawList: Array<{ jp: string; tag: string }> = [];

  for (const wex of word.wiktExamples || []) {
    if (wex && !seenJp.has(wex) && rawList.length < 4) {
      seenJp.add(wex);
      rawList.push({ jp: wex, tag: '国語辞典' });
    }
  }

  const massif = await fetchMassifExamples(word.kanji, word.kana, seenJp, 10);
  for (const mSent of massif.items) {
    if (!seenJp.has(mSent)) {
      seenJp.add(mSent);
      rawList.push({ jp: mSent, tag: 'ဂျပန်အသုံးဝါကျ' });
    }
  }

  const translatedExamples = await translateSentencesViaServerAi(word.id, rawList.slice(0, 12));

  const result: AiEnrichmentResult = {
    transVer: CURRENT_TRANS_VER,
    summaryMm: word.summaryMm || '',
    defsJp: jpDefs,
    defsMm: [],
    sensesMm: word.senses.map((s, idx) => ({
      senseIndex: idx,
      glossMm: s.glossMm,
      usageMm: s.usageMm,
    })),
    examples: translatedExamples,
  };

  await cacheWordDetailOffline({ ...word, defsJp: jpDefs, aiEnriched: result });
  return result;
}

/**
 * Fetches 10 new native Japanese sentences from Massif.la AND automatically translates
 * them into natural Burmese via the server's Gemini AI endpoint (saving to DB)!
 */
export async function loadMoreNativeExamples(
  word: WordDetail,
  existingJpSet: Set<string>,
  batchSize = 10
): Promise<{ items: Array<{ jp: string; mm: string; tag: string }>; hasMore: boolean }> {
  const massif = await fetchMassifExamples(word.kanji, word.kana, existingJpSet, batchSize);
  if (massif.items.length === 0) {
    return { items: [], hasMore: false };
  }
  const translated = await translateSentencesViaServerAi(
    word.id,
    massif.items.map((jp) => ({ jp, tag: 'ဂျပန်အသုံးဝါကျ' }))
  );
  return {
    items: translated,
    hasMore: massif.totalAvailable > massif.items.length,
  };
}

export async function batchTranslateWordsDirectMm(
  words: WordSummary[]
): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const w of words) {
    const mm = w.summaryMm || getCachedDirectMm(w.kanji);
    if (mm) out[w.kanji] = mm;
  }
  return out;
}

export async function batchTranslateKanjiDirectMm(
  kanjiList: KanjiDetail[]
): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const k of kanjiList) {
    if (k.meaningsMm && k.meaningsMm.length > 0) {
      out[k.literal] = k.meaningsMm.join('၊ ');
      continue;
    }
    const cached = getCachedDirectMm(`kanji:${k.literal}`);
    if (cached) out[k.literal] = cached;
  }
  return out;
}
