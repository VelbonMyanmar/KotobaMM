import type { AiEnrichmentResult, KanjiDetail, WordDetail, WordSummary } from '../types';
import { fetchLiveJpDefinitions, fetchMassifExamples, getCachedDirectMm } from './jpNativeSources';
import { cacheWordDetailOffline } from './offlineDb';

/**
 * Pure Natural Gemini AI / Admin-Curated Dictionary Mode (v7):
 * - Zero Google Translate machine hallucinations!
 * - Missing 1-to-1 Definition lines (`defsMm`), untranslated `国語辞典` examples,
 *   and "Load 10 More" Massif examples automatically translate via the server's Gemini AI
 *   endpoints and persist permanently into SQLite + IndexedDB!
 */
export const CURRENT_TRANS_VER = 7;

export async function translateMissingDefsViaServerAi(
  wordId: number,
  defsJp: string[]
): Promise<string[] | null> {
  if (!wordId || defsJp.length === 0) return null;
  try {
    const res = await fetch(`/api/word/${wordId}/translate-missing-defs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ defsJp }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { ok?: boolean; defsMm?: string[] };
    if (data.ok && Array.isArray(data.defsMm) && data.defsMm.length > 0) {
      return data.defsMm;
    }
  } catch {
    // Offline / standalone fallback
  }
  return null;
}

export async function translateSentencesViaServerAi(
  wordId: number,
  sentences: Array<{ jp: string; tag?: string }>
): Promise<{ items: Array<{ jp: string; mm: string; tag: string }>; serverError?: string }> {
  if (sentences.length === 0) return { items: [] };
  try {
    const res = await fetch('/api/sentences/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ wordId, sentences }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
      items?: Array<{ jp: string; mm: string; tag: string }>;
    };
    if (res.ok && data.ok && Array.isArray(data.items) && data.items.length > 0) {
      return { items: data.items };
    }
    return {
      items: sentences.map((s) => ({ jp: s.jp, mm: '', tag: s.tag || 'ဂျပန်အသုံးဝါကျ' })),
      serverError:
        data.error ||
        'Server မှ ဘာသာပြန် API ခေတ္တပြည့်နေသည် သို့မဟုတ် Offline ဖြစ်နေပါသည်။',
    };
  } catch {
    return {
      items: sentences.map((s) => ({ jp: s.jp, mm: '', tag: s.tag || 'ဂျပန်အသုံးဝါကျ' })),
      serverError: 'Server နှင့် ချိတ်ဆက်မရပါ (Offline ဖြစ်နေပါက ဂျပန်ဝါကျသာ ပြသပါမည်)။',
    };
  }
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

  const [defsMmFilled, sentOut] = await Promise.all([
    jpDefs.length > 0 ? translateMissingDefsViaServerAi(word.id, jpDefs) : Promise.resolve(null),
    translateSentencesViaServerAi(word.id, rawList.slice(0, 12)),
  ]);

  const result: AiEnrichmentResult = {
    transVer: CURRENT_TRANS_VER,
    summaryMm: word.summaryMm || defsMmFilled?.[0] || '',
    defsJp: jpDefs,
    defsMm: defsMmFilled || [],
    sensesMm: word.senses.map((s, idx) => ({
      senseIndex: idx,
      glossMm: s.glossMm,
      usageMm: s.usageMm,
    })),
    examples: sentOut.items,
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
): Promise<{
  items: Array<{ jp: string; mm: string; tag: string }>;
  hasMore: boolean;
  error?: string;
}> {
  const massif = await fetchMassifExamples(word.kanji, word.kana, existingJpSet, batchSize);
  if (massif.items.length === 0) {
    return { items: [], hasMore: false };
  }
  const { items, serverError } = await translateSentencesViaServerAi(
    word.id,
    massif.items.map((jp) => ({ jp, tag: 'ဂျပန်အသုံးဝါကျ' }))
  );
  return {
    items,
    hasMore: massif.totalAvailable > massif.items.length,
    error: serverError,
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
