import type { AiEnrichmentResult, KanjiDetail, WordDetail, WordSummary } from '../types';
import { fetchLiveJpDefinitions, fetchMassifExamples, getCachedDirectMm } from './jpNativeSources';
import { cacheWordDetailOffline } from './offlineDb';

/**
 * Pure Pre-Translated / Admin-Curated AI Dictionary Mode (v6):
 * Google Translate (translate.googleapis.com) is 100% DISABLED so unnatural machine
 * translations NEVER appear. Meanings & Myanmar translations come exclusively from
 * AI-curated / Admin-edited SQLite & offline bundle records!
 */
export const CURRENT_TRANS_VER = 6;

export async function autoTranslateWordAll(word: WordDetail): Promise<AiEnrichmentResult> {
  // If already curated / AI pre-translated in DB or bundle, preserve it intact!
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
  const nativeExamples: Array<{ jp: string; mm: string; tag: string }> = [];

  for (const wex of word.wiktExamples || []) {
    if (wex && !seenJp.has(wex) && nativeExamples.length < 4) {
      seenJp.add(wex);
      nativeExamples.push({ jp: wex, mm: '', tag: '国語辞典' });
    }
  }

  const massif = await fetchMassifExamples(word.kanji, word.kana, seenJp, 12);
  for (const mSent of massif.items) {
    if (!seenJp.has(mSent)) {
      seenJp.add(mSent);
      nativeExamples.push({ jp: mSent, mm: '', tag: 'ဂျပန်အသုံးဝါကျ' });
    }
  }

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
    examples: nativeExamples,
  };

  await cacheWordDetailOffline({ ...word, defsJp: jpDefs, aiEnriched: result });
  return result;
}

export async function loadMoreNativeExamples(
  word: WordDetail,
  existingJpSet: Set<string>,
  batchSize = 10
): Promise<{ items: Array<{ jp: string; mm: string; tag: string }>; hasMore: boolean }> {
  const massif = await fetchMassifExamples(word.kanji, word.kana, existingJpSet, batchSize);
  return {
    items: massif.items.map((jp) => ({
      jp,
      mm: '',
      tag: 'ဂျပန်အသုံးဝါကျ',
    })),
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
