import type { AiEnrichmentResult, WordDetail } from '../types';
import { cacheWordDetailOffline } from './offlineDb';

export const CURRENT_TRANS_VER = 2;

/**
 * Converts imperative/infinitive machine-translation endings into proper Burmese lexicographical
 * dictionary definitions:
 *  - Japanese nominalized definitions ending in 〜こと / 〜すること -> "...ခြင်း။" (never "...ပါ။" or "...ရန်။")
 *  - Japanese plain verb dictionary definitions (without imperative ください/なさい) -> "...သည်။" (never "...ပါ။")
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
      // Turn trailing "...ပါတယ် / ...ပါသည် / ...ပါ / ...ရန် / ...ဖို့ / ...သည် / ...တယ်" into "...ခြင်း"
      if (/(?:ပါတယ်|ပါသည်|ပါ|ရန်|ဖို့|သည်|တယ်)$/.test(mc)) {
        return mc.replace(/(?:ပါတယ်|ပါသည်|ပါ|ရန်|ဖို့|သည်|တယ်)$/, 'ခြင်း');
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

async function translateLinesBatch(lines: string[], sl: 'ja' | 'en'): Promise<string[]> {
  if (lines.length === 0) return [];
  const joined = lines.map((l) => l.replace(/\n+/g, ' ').trim()).join('\n');
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${sl}&tl=my&dt=t&q=${encodeURIComponent(
    joined
  )}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Translate HTTP ${res.status}`);
  const data = await res.json();
  const fullMm: string = Array.isArray(data?.[0])
    ? data[0].map((seg: unknown[]) => (typeof seg?.[0] === 'string' ? seg[0] : '')).join('')
    : '';

  const split = fullMm.split('\n').map((s) => s.trim());
  if (split.length === lines.length) {
    return split;
  }

  return await Promise.all(
    lines.map(async (line) => {
      const u = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${sl}&tl=my&dt=t&q=${encodeURIComponent(
        line
      )}`;
      const r = await fetch(u);
      if (!r.ok) return '';
      const d = await r.json();
      return Array.isArray(d?.[0])
        ? d[0]
            .map((seg: unknown[]) => (typeof seg?.[0] === 'string' ? seg[0] : ''))
            .join('')
            .trim()
        : '';
    })
  );
}

/**
 * Automatically translates ALL Japanese Definitions (with 〜ခြင်း nominalization),
 * missing Sense Meanings, and Example Sentences into Myanmar Unicode.
 */
export async function autoTranslateWordAll(word: WordDetail): Promise<AiEnrichmentResult> {
  const jpDefs = word.defsJp || [];
  const rawDefsMmPromise =
    jpDefs.length > 0 ? translateLinesBatch(jpDefs, 'ja') : Promise.resolve([]);

  const missingSenseIndices: number[] = [];
  const missingSenseInputs: string[] = [];
  word.senses.forEach((s, idx) => {
    if (s.glossMm.length === 0 && s.glossEn.length > 0) {
      missingSenseIndices.push(idx);
      missingSenseInputs.push(s.glossEn.slice(0, 3).join(', '));
    }
  });
  const translatedSensesPromise =
    missingSenseInputs.length > 0
      ? translateLinesBatch(missingSenseInputs, 'en')
      : Promise.resolve([]);

  const rawExamples: Array<{ jp: string; en?: string }> = [];
  const seenJp = new Set<string>((word.parallelSentences || []).map((p) => p.jp));
  for (const s of word.senses) {
    for (const ex of s.examples || []) {
      if (ex.jp && !ex.mm && !seenJp.has(ex.jp) && rawExamples.length < 8) {
        seenJp.add(ex.jp);
        rawExamples.push({ jp: ex.jp, en: ex.en });
      }
    }
  }
  const translatedExPromise =
    rawExamples.length > 0
      ? translateLinesBatch(
          rawExamples.map((e) => e.jp),
          'ja'
        )
      : Promise.resolve([]);

  const [rawDefsMm, translatedSenses, translatedExMm] = await Promise.all([
    rawDefsMmPromise,
    translatedSensesPromise,
    translatedExPromise,
  ]);

  const defsMm = jpDefs.map((jd, idx) =>
    normalizeMmDictionaryDef(jd, rawDefsMm[idx] || '')
  );

  const missingMap = new Map<number, string>();
  missingSenseIndices.forEach((sIdx, i) => {
    if (translatedSenses[i]) missingMap.set(sIdx, translatedSenses[i]);
  });

  const sensesMm = word.senses.map((s, idx) => {
    if (s.glossMm.length > 0) {
      return { senseIndex: idx, glossMm: s.glossMm, usageMm: s.usageMm };
    }
    const mm = missingMap.get(idx) || '';
    return {
      senseIndex: idx,
      glossMm: mm ? mm.split(/[၊,;]/).map((x) => x.trim()).filter(Boolean) : [],
      usageMm: s.usageMm,
    };
  });

  const examples = rawExamples
    .map((ex, i) => ({
      jp: ex.jp,
      mm: translatedExMm[i] || '',
      en: ex.en,
    }))
    .filter((e) => Boolean(e.mm));

  const summaryMm =
    word.summaryMm ||
    sensesMm
      .flatMap((s) => s.glossMm)
      .slice(0, 3)
      .join('၊ ');

  const result: AiEnrichmentResult = {
    transVer: CURRENT_TRANS_VER,
    summaryMm,
    defsMm,
    sensesMm,
    examples,
  };

  await cacheWordDetailOffline({ ...word, aiEnriched: result });
  return result;
}
