import type { AiEnrichmentResult, KanjiDetail, WordDetail, WordSummary } from '../types';
import {
  fetchLiveJpDefinitions,
  fetchMassifExamples,
  getCachedDirectMm,
  setCachedDirectMm,
} from './jpNativeSources';
import { cacheWordDetailOffline } from './offlineDb';

// v4: Cross-reference resolved JP-JP definitions + Strict Literary Burmese (စာရေးဟန်) normalizer
export const CURRENT_TRANS_VER = 5;

/**
 * Converts colloquial spoken Burmese (စကားပြောဟန်) into formal, clear, easy-to-read
 * Literary Burmese dictionary prose (စာဆန်သော အဘိဓာန်စာရေးဟန်).
 * Never allows spoken endings like ဗျ / တယ် / ရဲ့ / နဲ့ / ဖို့ / ဘူး / တာ in definitions!
 */
export function toLiteraryBurmese(raw: string): string {
  let s = raw.trim();
  if (!s) return '';

  // 1. Remove ALL colloquial interjections / spoken politeness particles
  s = s.replace(
    /(?:ဗျာ|ဗျို့|ဗျား|ဗျ|ရှင့်|နော်|ကွာ|ကွယ်|ကွ|ပေါ့|ဟေ့|နော)(?=[။\s,၊!?]|$)/g,
    ''
  );

  // 2. Replace colloquial connectors & postpositions with clean literary Burmese
  s = s
    .replace(/ဒါပေမယ့်|ဒါပေမဲ့/g, 'သို့သော်')
    .replace(/ဘာလို့လဲဆိုတော့|ဘာကြောင့်လဲဆိုတော့/g, 'အကြောင်းမှာ')
    .replace(/လိုမျိုး/g, 'ကဲ့သို့')
    .replace(/အဲ့ဒီ|အဲဒီ/g, 'ထို')
    .replace(/ဒီလို/g, 'ဤသို့')
    .replace(/ဘယ်လို/g, 'မည်သို့')
    .replace(/ဖို့အတွက်/g, 'ရန်အတွက်')
    .replace(/ဖို့(?=[။\s,၊]|$)/g, 'ရန်')
    .replace(/ကနေ(?=[။\s,၊]|$)/g, 'မှ')
    .replace(/ရဲ့(?=[။\s,၊]|$)/g, '၏')
    .replace(/နဲ့(?=[။\s,၊]|$)/g, 'နှင့်')
    .replace(/ဆိုတာ(?=[။\s,၊]|$)/g, 'ဆိုသည်မှာ')
    .replace(/(ဖြစ်|ရှိ|နေ|မဟုတ်|မရှိ|မဖြစ်)လို့(?=[။\s,၊]|$)/g, '$1သောကြောင့်')
    .replace(/ခေါ်လို့(?=[။\s,၊]|$)/g, 'ခေါ်၍')
    .replace(/ဆိုလို့(?=[။\s,၊]|$)/g, 'ဟုဆို၍')
    .replace(
      /(အရာ|လူ|စကားလုံး|စာလုံး|အချက်|အချိန်|နေရာ|ပစ္စည်း|ကိစ္စ|အကြောင်းအရာ|ခံစားချက်|အပြုအမူ|အခြေအနေ|အရာဝတ္ထု)တွေ/g,
      '$1များ'
    )
    .replace(
      /(နေ|ဖြစ်|ရှိ|ခဲ့|လိုက်|ထား|ပေး|လုပ်|သုံး|ပြော|ကြိုက်|နှစ်သက်|စား|သောက်|မြင်|ကြား|သိ|ရ|သွား|လာ|ခံစား|ထင်|ယူ|ပြ)တဲ့/g,
      '$1သော'
    )
    .replace(/မယ့်/g, 'မည့်');

  // 3. Upgrade overly casual "ကြိုက်" verb phrasing to polished "ကြိုက်နှစ်သက်"
  s = s.replace(/ကြိုက်(တယ်|သည်|တာ|ခြင်း|ပါ)/g, 'ကြိုက်နှစ်သက်$1');

  return s.replace(/\s{2,}/g, ' ').trim();
}

/**
 * Normalizes a translated Japanese-to-Japanese (国語辞典) definition into formal,
 * natural Literary Burmese dictionary prose:
 *  - 〜こと / 〜事 -> "...ခြင်း။" (or "...မှု။")
 *  - 〜さま / 〜様子 / 〜状態 / 〜状況 -> literary "...အခြေအနေ။" / "...ပုံစံ။"
 *  - Plain verb definitions -> "...သည်။" (never spoken "...တယ်" or imperative "...ပါ။")
 */
export function normalizeMmDictionaryDef(jpDef: string, rawMm: string): string {
  if (!rawMm.trim()) return '';

  const jpClauses = jpDef
    .split('。')
    .map((s) => s.trim())
    .filter(Boolean);
  const mmClauses = rawMm
    .split('။')
    .map((s) => toLiteraryBurmese(s))
    .filter(Boolean);

  const fixed = mmClauses.map((mc, idx) => {
    const jc = jpClauses[Math.min(idx, jpClauses.length - 1)] || jpDef;
    const isKotoNominal = /(?:こと|事)[）)]*$/.test(jc);
    const isStateNominal = /(?:さま|様|様子|状態|状況)[）)]*$/.test(jc);
    const isTrueImperative = /(?:ください|なさい|しろ|せよ)$/.test(jc);

    // Strip any lingering spoken negative endings first
    let out = mc
      .replace(/မဟုတ်ဘူး$/, 'မဟုတ်ပေ')
      .replace(/မရှိဘူး$/, 'မရှိပေ')
      .replace(/မဖြစ်ဘူး$/, 'မဖြစ်ပေ')
      .replace(/မရဘူး$/, 'မရပေ')
      .replace(/ပါဘူး$/, 'ပါချေ')
      .replace(/ဘူး$/, 'ပေ');

    if (isKotoNominal) {
      if (/(?:ပါတယ်|ပါသည်|နေတယ်|နေသည်|နေတာ|ခဲ့တယ်|ခဲ့သည်|လိုက်ပါ|လိုက်တယ်|ပါ|စေရန်|ရန်|ဖို့|သည်|တယ်|တာ|မယ်|မည်)$/.test(out)) {
        out = out.replace(
          /(?:ပါတယ်|ပါသည်|နေတယ်|နေသည်|နေတာ|ခဲ့တယ်|ခဲ့သည်|လိုက်ပါ|လိုက်တယ်|ပါ|စေရန်|ရန်|ဖို့|သည်|တယ်|တာ|မယ်|မည်)$/,
          'ခြင်း'
        );
      }
      return out;
    }

    if (isStateNominal) {
      if (!/(?:အခြေအနေ|ပုံစံ|အမူအရာ|ဟန်|သဘော|ခြင်း|မှု)$/.test(out)) {
        if (/(?:နေတယ်|နေသည်|နေတာ)$/.test(out)) {
          return out.replace(/(?:နေတယ်|နေသည်|နေတာ)$/, 'နေသော အခြေအနေ');
        }
        if (/(?:ပါတယ်|ပါသည်|တယ်|သည်|တာ)$/.test(out)) {
          return out.replace(/(?:ပါတယ်|ပါသည်|တယ်|သည်|တာ)$/, 'သော အခြေအနေ');
        }
      }
      return out;
    }

    // Standard literary dictionary sentence endings
    out = out
      .replace(/ပါတယ်$/, 'သည်')
      .replace(/နေတယ်$/, 'နေသည်')
      .replace(/ခဲ့တယ်$/, 'ခဲ့သည်')
      .replace(/လိုက်တယ်$/, 'သည်')
      .replace(/(?<!ဟို|မို)တယ်$/, 'သည်')
      .replace(/မယ်$/, 'မည်')
      .replace(/နေတာ$/, 'နေခြင်း')
      .replace(/ဖြစ်တာ$/, 'ဖြစ်ခြင်း')
      .replace(/လုပ်တာ$/, 'ပြုလုပ်ခြင်း')
      .replace(/တာ$/, 'ခြင်း');

    if (!isTrueImperative && /(?:လိုက်ပါ|ပါ)$/.test(out)) {
      out = out.replace(/(?:လိုက်ပါ|ပါ)$/, 'သည်');
    }

    return out;
  });

  return fixed.join('။ ') + '။';
}

/**
 * Normalizes concise headword translations (e.g. 好き -> ကြိုက်နှစ်သက်ခြင်း, 食べる -> စားသည်)
 * so headword meanings are ALWAYS clean literary Burmese, never colloquial!
 */
export function normalizeMmHeadword(rawMm: string, posPrimary: string[] = []): string {
  let s = toLiteraryBurmese(rawMm).replace(/[။。]+$/g, '').trim();
  if (!s) return '';

  const isPureVerb = posPrimary.some((p) => /^v[15k]|^vs-i$/.test(p));
  const isNounOrNaAdj =
    !isPureVerb && posPrimary.some((p) => p === 'n' || p === 'adj-na' || p === 'vs');

  s = s
    .replace(/မဟုတ်ဘူး$/, 'မဟုတ်ပေ')
    .replace(/မရှိဘူး$/, 'မရှိပေ')
    .replace(/ပါဘူး$/, 'ပါချေ')
    .replace(/ဘူး$/, 'ပေ')
    .replace(/ပါတယ်$/, isNounOrNaAdj ? 'ခြင်း' : 'သည်')
    .replace(/နေတယ်$/, isNounOrNaAdj ? 'နေခြင်း' : 'နေသည်')
    .replace(/(?<!ဟို|မို)တယ်$/, isNounOrNaAdj ? 'ခြင်း' : 'သည်')
    .replace(/မယ်$/, 'မည်')
    .replace(/တာ$/, 'ခြင်း')
    .replace(/(?:လိုက်ပါ|ပါ)$/, isNounOrNaAdj ? 'ခြင်း' : 'သည်');

  if (isNounOrNaAdj && /သည်$/.test(s)) {
    s = s.replace(/သည်$/, 'ခြင်း');
  }
  if (s === 'ကြိုက်') {
    s = 'ကြိုက်နှစ်သက်ခြင်း';
  }
  return s;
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
 * Pure Japanese-to-Japanese (国語辞典) -> Direct Literary Burmese (ja -> my) enrichment:
 *  1. Uses cross-reference-resolved JP-JP definitions (or live ja.wiktionary.org fallback)
 *  2. Directly translates the Japanese headword + ALL JP-JP definitions into Literary Burmese
 *  3. Gathers at least 10-12 authentic native Japanese sentences (TALPCo + Wiktionary + Massif 30M)
 *     and translates ALL of them directly ja -> my!
 */
export async function autoTranslateWordAll(word: WordDetail): Promise<AiEnrichmentResult> {
  // 1. Ensure clean non-stub Japanese-to-Japanese (国語辞典) definitions exist
  let jpDefs = (word.defsJp || []).filter(
    (d) => d && !/(?:参照|を見よ|の漢字表記|の別表記)[。.]?$/.test(d)
  );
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

  for (const wex of word.wiktExamples || []) {
    if (wex && !seenJp.has(wex) && nativeRawExamples.length < 4) {
      seenJp.add(wex);
      nativeRawExamples.push({ jp: wex, tag: '国語辞典' });
    }
  }

  const targetAdditional = Math.max(12 - existingParallelCount - nativeRawExamples.length, 10);
  const massif = await fetchMassifExamples(word.kanji, word.kana, seenJp, targetAdditional);
  for (const mSent of massif.items) {
    if (!seenJp.has(mSent)) {
      seenJp.add(mSent);
      nativeRawExamples.push({ jp: mSent, tag: 'ဂျပန်အသုံးဝါကျ' });
    }
  }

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

  // 3. Direct Japanese -> Myanmar fallback (use kana for 'uk' / rare-kanji words like 擽ったい -> くすぐったい!)
  const isUsuallyKana = word.senses.some((s) => (s.misc || []).includes('uk')) || !word.isCommon;
  const jpHeadQuery = isUsuallyKana && word.kana ? word.kana : word.kanji;
  const cachedDirectHead = getCachedDirectMm(word.kanji);
  const needDirectHeadword = !word.summaryMm && !cachedDirectHead;

  const headPromise = needDirectHeadword
    ? translateJaToMmBatch([jpHeadQuery])
    : Promise.resolve([word.summaryMm || cachedDirectHead]);
  const defsPromise = jpDefs.length > 0 ? translateJaToMmBatch(jpDefs) : Promise.resolve([]);
  const exPromise =
    nativeRawExamples.length > 0
      ? translateJaToMmBatch(nativeRawExamples.map((e) => e.jp))
      : Promise.resolve([]);

  const [headArr, rawDefsMm, exMmArr] = await Promise.all([headPromise, defsPromise, exPromise]);

  const headMmClean = word.summaryMm || normalizeMmHeadword(headArr[0] || '', word.posPrimary);
  const defsMm = jpDefs.map((jd, idx) => normalizeMmDictionaryDef(jd, rawDefsMm[idx] || ''));

  const finalSummaryMm = headMmClean || defsMm[0]?.replace(/။$/, '') || '';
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
 * Translates visible search / JLPT cards directly Japanese -> Literary Myanmar in one batch.
 */
export async function batchTranslateWordsDirectMm(
  words: WordSummary[]
): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const missing: WordSummary[] = [];
  const seenMissing = new Set<string>();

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
    if (!seenMissing.has(w.kanji)) {
      seenMissing.add(w.kanji);
      missing.push(w);
    }
  }

  if (missing.length > 0) {
    const batch = missing.slice(0, 24);
    const translated = await translateJaToMmBatch(
      batch.map((b) => (!b.isCommon && b.kana ? b.kana : b.kanji))
    );
    batch.forEach((w, idx) => {
      const clean = normalizeMmHeadword(translated[idx] || '', w.posPrimary);
      if (clean) {
        setCachedDirectMm(w.kanji, clean);
        out[w.kanji] = clean;
      }
    });
  }

  return out;
}

/**
 * Translates Kanji directly from Japanese (literal / kunyomi) -> Literary Myanmar (ZERO English!).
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
      const clean = normalizeMmHeadword(mmArr[idx] || '');
      if (clean) {
        setCachedDirectMm(`kanji:${item.literal}`, clean);
        out[item.literal] = clean;
      }
    });
  }

  return out;
}
