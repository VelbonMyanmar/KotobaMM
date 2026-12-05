import type { AiEnrichmentResult, KanjiDetail, WordDetail, WordSummary } from '../types';
import {
  fetchLiveJpDefinitions,
  fetchMassifExamples,
  getCachedDirectMm,
  setCachedDirectMm,
} from './jpNativeSources';
import { cacheWordDetailOffline } from './offlineDb';

// Bump version whenever translation / sentence architecture improves so stale caches refresh
export const CURRENT_TRANS_VER = 3;

/**
 * Converts machine-translation endings into accurate Burmese lexicographical dictionary phrasing:
 *  - Japanese nominalized definitions ending in 〜こと / 〜事 -> "...ခြင်း။" (never "...ပါ။")
 *  - Japanese plain dictionary definitions (without imperative ください/なさい) -> "...သည်။"
 */
export function normalizeMmDictionaryDef(jpDef: string, rawMm: string): string {
  if (!rawMm.trim()) return '';

  const jpClauses = jpDef
    .split('。')
    .map((s) => s.trim())
    .filter(Boolean);
  const mmClauses = rawMm
    .split('။')
    .map((s) => s.trim())
    .filter(Boolean);

  const fixed = mmClauses.map((mc, idx) => {
    const jc = jpClauses[Math.min(idx, jpClauses.length - 1)] || jpDef;
    const isKotoNominal = /(?:こと|事)[）)]*$/.test(jc);
    const isTrueImperative = /(?:ください|なさい|しろ|せよ)$/.test(jc);

    if (isKotoNominal) {
      if (/(?:ပါတယ်|ပါသည်|ပါ|စေရန်|ရန်|ဖို့|သည်|တယ်)$/.test(mc)) {
        return mc.replace(/(?:ပါတယ်|ပါသည်|ပါ|စေရန်|ရန်|ဖို့|သည်|တယ်)$/, 'ခြင်း');
      }
      return mc;
    }

    if (!isTrueImperative && /ပါ$/.test(mc)) {
      return mc.replace(/ပါ$/, 'သည်');
    }

    return mc;
  });

  return fixed.join('။ ') + '။';
}

async function fetchJaToMmRaw(text: string): Promise<string> {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=ja&tl=my&dt=t&q=${encodeURIComponent(
    text
  )}`;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 9000);
      const res = await fetch(url, { signal: ctrl.signal });
      clearTimeout(timer);
      if (!res.ok) continue;
      const data = await res.json();
      if (Array.isArray(data?.[0])) {
        return data[0]
          .map((seg: unknown[]) => (typeof seg?.[0] === 'string' ? seg[0] : ''))
          .join('');
      }
    } catch {
      // Retry once on transient timeout
    }
  }
  return '';
}

/**
 * Direct Japanese (ja) -> Myanmar (my) batch translator ONLY. ZERO English pivot!
 */
export async function translateJaToMmBatch(lines: string[]): Promise<string[]> {
  if (lines.length === 0) return [];

  // Process in safe chunks of up to 14 lines so URL length & line alignment stay rock-solid
  const results: string[] = [];
  const CHUNK_SIZE = 14;

  for (let i = 0; i < lines.length; i += CHUNK_SIZE) {
    const chunk = lines.slice(i, i + CHUNK_SIZE).map((l) => l.replace(/\n+/g, ' ').trim());
    const joined = chunk.join('\n');
    const fullMm = await fetchJaToMmRaw(joined);
    const split = fullMm.split('\n').map((s) => s.trim());

    if (split.length === chunk.length && split.every(Boolean)) {
      results.push(...split);
    } else {
      const singles = await Promise.all(chunk.map((line) => fetchJaToMmRaw(line)));
      results.push(...singles.map((s) => s.trim()));
    }
  }

  return results;
}

/**
 * Pure Japanese-to-Japanese (国語辞典) -> Direct Japanese-to-Myanmar (ja -> my) enrichment:
 *  1. Uses offline Japanese Wiktionary definitions (or fetches live ja.wiktionary.org if missing)
 *  2. Directly translates the Japanese headword + ALL JP-JP definitions (ja -> my ONLY!)
 *  3. Gathers at least 10-12 authentic native Japanese sentences (TALPCo + Wiktionary + Massif 30M)
 *     and translates ALL of them directly ja -> my!
 */
export async function autoTranslateWordAll(word: WordDetail): Promise<AiEnrichmentResult> {
  // 1. Ensure Japanese-to-Japanese (国語辞典) definitions exist
  let jpDefs = [...(word.defsJp || [])];
  if (jpDefs.length === 0) {
    jpDefs = await fetchLiveJpDefinitions(word.kanji, word.kana);
  }

  // 2. Gather native Japanese example pool (Target: at least 12 authentic Japanese sentences!)
  const seenJp = new Set<string>();
  const existingParallelCount = (word.parallelSentences || []).filter((p) => {
    if (!p.jp || seenJp.has(p.jp)) return false;
    seenJp.add(p.jp);
    return true;
  }).length;

  const nativeRawExamples: Array<{ jp: string; tag: string }> = [];

  // 2a. Authentic Japanese Wiktionary usage examples (offline)
  for (const wex of word.wiktExamples || []) {
    if (wex && !seenJp.has(wex) && nativeRawExamples.length < 4) {
      seenJp.add(wex);
      nativeRawExamples.push({ jp: wex, tag: '国語辞典' });
    }
  }

  // 2b. Authentic Native Japanese sentences from Massif.la (30M corpus ranked by naturalness)
  const targetAdditional = Math.max(12 - existingParallelCount - nativeRawExamples.length, 10);
  const massif = await fetchMassifExamples(word.kanji, word.kana, seenJp, targetAdditional);
  for (const mSent of massif.items) {
    if (!seenJp.has(mSent)) {
      seenJp.add(mSent);
      nativeRawExamples.push({ jp: mSent, tag: 'ဂျပန်အသုံးဝါကျ' });
    }
  }

  // 2c. Offline Japanese Tatoeba fallback ONLY if completely offline and Massif returned 0
  if (nativeRawExamples.length + existingParallelCount < 5) {
    for (const s of word.senses) {
      for (const ex of s.examples || []) {
        if (ex.jp && !seenJp.has(ex.jp) && nativeRawExamples.length < 10) {
          seenJp.add(ex.jp);
          nativeRawExamples.push({ jp: ex.jp, tag: 'ဂျပန်ဥပမာ' });
        }
      }
    }
  }

  // 3. Direct Japanese -> Myanmar translation (ZERO English!)
  const cachedDirectHead = getCachedDirectMm(word.kanji);
  const needDirectHeadword = !word.summaryMm && !cachedDirectHead;

  const headPromise = needDirectHeadword
    ? translateJaToMmBatch([word.kanji])
    : Promise.resolve([word.summaryMm || cachedDirectHead]);
  const defsPromise = jpDefs.length > 0 ? translateJaToMmBatch(jpDefs) : Promise.resolve([]);
  const exPromise =
    nativeRawExamples.length > 0
      ? translateJaToMmBatch(nativeRawExamples.map((e) => e.jp))
      : Promise.resolve([]);

  const [headArr, rawDefsMm, exMmArr] = await Promise.all([headPromise, defsPromise, exPromise]);

  const headMmRaw = (headArr[0] || '').replace(/[။。]+$/g, '').trim();
  const defsMm = jpDefs.map((jd, idx) => normalizeMmDictionaryDef(jd, rawDefsMm[idx] || ''));

  // Cache clean direct JP->MM summary for Search Results / JLPT / History / Bookmarks
  const finalSummaryMm = word.summaryMm || headMmRaw || defsMm[0] || '';
  if (finalSummaryMm && !word.summaryMm) {
    setCachedDirectMm(word.kanji, finalSummaryMm);
  }

  const examples = nativeRawExamples
    .map((ex, idx) => ({
      jp: ex.jp,
      mm: exMmArr[idx] || '',
      tag: ex.tag,
    }))
    .filter((e) => Boolean(e.jp));

  const result: AiEnrichmentResult = {
    transVer: CURRENT_TRANS_VER,
    summaryMm: finalSummaryMm,
    defsJp: jpDefs,
    defsMm,
    sensesMm: word.senses.map((s, idx) => ({
      senseIndex: idx,
      glossMm: s.glossMm,
      usageMm: s.usageMm,
    })),
    examples,
  };

  await cacheWordDetailOffline({ ...word, defsJp: jpDefs, aiEnriched: result });
  return result;
}

/**
 * Loads and translates the next batch of 10 real native Japanese sentences from Massif.la.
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
  const mmArr = await translateJaToMmBatch(massif.items);
  return {
    items: massif.items.map((jp, idx) => ({
      jp,
      mm: mmArr[idx] || '',
      tag: 'ဂျပန်အသုံးဝါကျ',
    })),
    hasMore: massif.totalAvailable > massif.items.length,
  };
}

/**
 * Translates visible search / JLPT cards directly Japanese -> Myanmar in a single fast batch.
 */
export async function batchTranslateWordsDirectMm(
  words: WordSummary[]
): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const missing: string[] = [];

  for (const w of words) {
    if (w.summaryMm) {
      out[w.kanji] = w.summaryMm;
      continue;
    }
    const cached = getCachedDirectMm(w.kanji);
    if (cached) {
      out[w.kanji] = cached;
      continue;
    }
    if (!missing.includes(w.kanji)) {
      missing.push(w.kanji);
    }
  }

  if (missing.length > 0) {
    const batch = missing.slice(0, 24);
    const translated = await translateJaToMmBatch(batch);
    batch.forEach((kanji, idx) => {
      const clean = (translated[idx] || '').replace(/[။。]+$/g, '').trim();
      if (clean) {
        setCachedDirectMm(kanji, clean);
        out[kanji] = clean;
      }
    });
  }

  return out;
}

/**
 * Translates Kanji directly from Japanese (literal / kunyomi) -> Myanmar (ZERO English!).
 */
export async function batchTranslateKanjiDirectMm(
  kanjiList: KanjiDetail[]
): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const toTranslate: Array<{ literal: string; jpInput: string }> = [];

  for (const k of kanjiList) {
    if (k.meaningsMm && k.meaningsMm.length > 0) {
      out[k.literal] = k.meaningsMm.join('၊ ');
      continue;
    }
    const cacheKey = `kanji:${k.literal}`;
    const cached = getCachedDirectMm(cacheKey);
    if (cached) {
      out[k.literal] = cached;
      continue;
    }
    // Translate using primary Japanese kunyomi (e.g. たべる, あらわす) or Kanji literal directly
    const cleanKuns = (k.kunyomi || [])
      .map((x) => x.replace(/[-.]/g, '').trim())
      .filter((x) => x.length >= 2)
      .slice(0, 2);
    const jpInput = cleanKuns.length > 0 ? `${k.literal}（${cleanKuns.join('、')}）` : k.literal;
    toTranslate.push({ literal: k.literal, jpInput });
  }

  if (toTranslate.length > 0) {
    const batch = toTranslate.slice(0, 20);
    const mmArr = await translateJaToMmBatch(batch.map((b) => b.jpInput));
    batch.forEach((item, idx) => {
      const clean = (mmArr[idx] || '').replace(/[။。]+$/g, '').trim();
      if (clean) {
        setCachedDirectMm(`kanji:${item.literal}`, clean);
        out[item.literal] = clean;
      }
    });
  }

  return out;
}
