import type {
  AiEnrichmentResult,
  ExampleSentence,
  KanjiDetail,
  RadicalInfo,
  SearchResponse,
  WordDetail,
  WordSense,
  WordSummary,
} from '../types';
import {
  getWordSentencePatterns,
  isJapanese,
  isKanji,
  isMyanmar,
  isRomajiOnly,
  romajiToHiragana,
} from './kana';
import { deinflectJapanese } from './deinflect';
import { CURRENT_TRANS_VER } from './aiTranslate';
import { getOfflineWordDetail } from './offlineDb';

interface BundledWord extends WordSummary {
  kanjiForms: string[];
  kanaForms: string[];
  defsJp?: string[];
  wiktExamples?: string[];
  senses: WordSense[];
  aiEnriched?: AiEnrichmentResult | null;
}

interface BundledRadical {
  radical: string;
  strokeCount: number;
  kanji: string[];
}

interface MobileBundle {
  words: BundledWord[];
  wordById: Map<number, BundledWord>;
  kanjiList: KanjiDetail[];
  kanjiByLit: Map<string, KanjiDetail>;
  radicals: Array<{ radical: string; strokeCount: number; kanjiSet: Set<string> }>;
  sentences: ExampleSentence[];
}

let bundlePromise: Promise<MobileBundle> | null = null;

export function loadMobileBundle(): Promise<MobileBundle> {
  if (!bundlePromise) {
    bundlePromise = (async () => {
      const [wordsRes, kanjiRes, radRes, sentRes] = await Promise.all([
        fetch('./data/mobile-words.json'),
        fetch('./data/mobile-kanji.json'),
        fetch('./data/mobile-radicals.json'),
        fetch('./data/mobile-sentences.json'),
      ]);

      const words: BundledWord[] = await wordsRes.json();
      const kanjiList: KanjiDetail[] = await kanjiRes.json();
      const rawRads: BundledRadical[] = await radRes.json();
      const sentences: ExampleSentence[] = await sentRes.json();

      const wordById = new Map<number, BundledWord>();
      for (const w of words) wordById.set(w.id, w);

      const kanjiByLit = new Map<string, KanjiDetail>();
      for (const k of kanjiList) kanjiByLit.set(k.literal, k);

      const radicals = rawRads.map((r) => ({
        radical: r.radical,
        strokeCount: r.strokeCount,
        kanjiSet: new Set(r.kanji),
      }));

      return { words, wordById, kanjiList, kanjiByLit, radicals, sentences };
    })();
  }
  return bundlePromise;
}

function toSummary(w: BundledWord): WordSummary {
  return {
    id: w.id,
    kanji: w.kanji,
    kana: w.kana,
    romaji: w.romaji,
    isCommon: w.isCommon,
    jlpt: w.jlpt,
    pitch: w.pitch,
    posPrimary: w.posPrimary,
    summaryMm: w.summaryMm,
    summaryEn: '',
    defJp: w.defJp || w.defsJp?.[0] || '',
  };
}

export async function standaloneStats() {
  const b = await loadMobileBundle();
  const candidates = b.words.filter((w) => w.summaryMm && w.kanji !== w.kana);
  const offset =
    candidates.length > 6
      ? (Math.floor(Date.now() / 86400000) * 3) % (candidates.length - 6)
      : 0;
  const featured = candidates.slice(offset, offset + 6).map(toSummary);

  return {
    wordCount: b.words.length,
    mmWordCount: b.words.filter((w) => Boolean(w.defJp || w.defsJp?.length)).length,
    kanjiCount: b.kanjiList.length,
    strokeCount: b.kanjiList.filter((k) => k.strokes.length > 0).length,
    sentenceCount: b.sentences.length,
    featured,
  };
}

export async function standaloneSearch(rawQuery: string, limit = 45): Promise<SearchResponse> {
  const q = rawQuery.trim();
  if (!q) return { query: '', words: [], kanjiMatches: [] };

  const b = await loadMobileBundle();
  const seen = new Set<number>();
  const out: WordSummary[] = [];

  const push = (
    w: BundledWord,
    chain?: { fromSurface: string; reasons: string[]; reasonsMm: string[] }
  ) => {
    if (!seen.has(w.id) && out.length < limit) {
      seen.add(w.id);
      const s = toSummary(w);
      out.push(chain ? { ...s, deinflectChain: chain } : s);
    }
  };

  if (isMyanmar(q)) {
    const exact: BundledWord[] = [];
    const primary: BundledWord[] = [];
    const partial: BundledWord[] = [];
    for (const w of b.words) {
      if (!w.summaryMm) continue;
      if (w.summaryMm === q) exact.push(w);
      else if (w.summaryMm.startsWith(`${q}၊`)) primary.push(w);
      else if (w.summaryMm.includes(q)) partial.push(w);
    }
    for (const w of [...exact, ...primary, ...partial]) push(w);

    const kanjiMatches = b.kanjiList
      .filter((k) => k.meaningsMm.some((m) => m.includes(q)))
      .slice(0, 10);

    return { query: q, words: out, kanjiMatches, offlineFallback: true };
  }

  if (isJapanese(q)) {
    for (const w of b.words) {
      if (w.kanji === q || w.kana === q || w.kanjiForms.includes(q) || w.kanaForms.includes(q)) {
        push(w);
      }
    }

    const cands = deinflectJapanese(q);
    const matchedCands: typeof cands = [];
    for (const cand of cands) {
      let hit = false;
      for (const w of b.words) {
        if (w.kanji === cand.term || w.kana === cand.term) {
          push(w, { fromSurface: q, reasons: cand.reasons, reasonsMm: cand.reasonsMm });
          hit = true;
        }
      }
      if (hit) matchedCands.push(cand);
    }

    if (out.length < limit) {
      for (const w of b.words) {
        if (w.kanji.startsWith(q) || w.kana.startsWith(q)) push(w);
        if (out.length >= limit) break;
      }
    }

    const kanjiMatches = Array.from(new Set(Array.from(q).filter(isKanji)))
      .map((c) => b.kanjiByLit.get(c))
      .filter((k): k is KanjiDetail => Boolean(k));

    return {
      query: q,
      deinflectedTerms: matchedCands,
      words: out,
      kanjiMatches,
      offlineFallback: true,
    };
  }

  if (isRomajiOnly(q)) {
    const qLow = q.toLowerCase();
    const hira = romajiToHiragana(qLow);
    const convertedKana = isJapanese(hira) ? hira : undefined;

    for (const w of b.words) {
      if (w.romaji === qLow) push(w);
    }

    const deinflectedTerms: Array<{ term: string; reasons: string[]; reasonsMm: string[] }> = [];
    if (convertedKana) {
      for (const cand of deinflectJapanese(convertedKana)) {
        let hit = false;
        for (const w of b.words) {
          if (w.kanji === cand.term || w.kana === cand.term) {
            push(w, {
              fromSurface: `${q} (${convertedKana})`,
              reasons: cand.reasons,
              reasonsMm: cand.reasonsMm,
            });
            hit = true;
          }
        }
        if (hit) deinflectedTerms.push(cand);
      }
    }

    // Pure Japanese Romaji / Kana prefix matching (zero English gloss matching)
    if (convertedKana) {
      for (const w of b.words) {
        if (w.kana.startsWith(convertedKana) || w.kanji.startsWith(convertedKana)) push(w);
        if (out.length >= limit) break;
      }
    }
    if (out.length < limit) {
      for (const w of b.words) {
        if (w.romaji.startsWith(qLow)) push(w);
        if (out.length >= limit) break;
      }
    }

    return {
      query: q,
      convertedKana,
      deinflectedTerms,
      words: out,
      kanjiMatches: [],
      offlineFallback: true,
    };
  }

  return { query: q, words: [], kanjiMatches: [], offlineFallback: true };
}

export async function standaloneWordDetail(id: number): Promise<WordDetail | null> {
  const cachedIdb = await getOfflineWordDetail(id);
  if ((cachedIdb?.aiEnriched?.transVer || 0) >= CURRENT_TRANS_VER) return cachedIdb;

  const b = await loadMobileBundle();
  const w = b.wordById.get(id);
  if (!w) return cachedIdb;

  const kanjiLiterals = Array.from(new Set(Array.from(w.kanji).filter(isKanji)));
  const targets =
    kanjiLiterals.length > 0
      ? kanjiLiterals
      : Array.from(new Set(Array.from(w.kana))).slice(0, 6);

  const kanjiDetails = targets
    .map((lit) => b.kanjiByLit.get(lit))
    .filter((k): k is KanjiDetail => Boolean(k));

  const patterns = getWordSentencePatterns(w.kanji, w.posPrimary);
  const parallelSentences = b.sentences
    .filter((s) => patterns.some((pat) => s.jp.includes(pat)))
    .slice(0, 14);

  return {
    ...toSummary(w),
    kanjiForms: w.kanjiForms,
    kanaForms: w.kanaForms,
    defsJp: w.defsJp || [],
    wiktExamples: w.wiktExamples || [],
    senses: w.senses,
    kanjiDetails,
    parallelSentences,
    aiEnriched:
      w.aiEnriched ||
      ((cachedIdb?.aiEnriched?.transVer || 0) >= CURRENT_TRANS_VER ? cachedIdb?.aiEnriched : null),
  };
}

export async function standaloneKanjiDetail(literal: string): Promise<KanjiDetail | null> {
  const b = await loadMobileBundle();
  const k = b.kanjiByLit.get(literal);
  if (!k) return null;

  const relatedWords = b.words
    .filter((w) => w.kanji.includes(literal))
    .slice(0, 24)
    .map(toSummary);

  return { ...k, relatedWords };
}

export async function standaloneRadicals(): Promise<RadicalInfo[]> {
  const b = await loadMobileBundle();
  return b.radicals.map((r) => ({
    radical: r.radical,
    strokeCount: r.strokeCount,
    count: r.kanjiSet.size,
  }));
}

const RAD_VAR: Record<string, string> = {
  '氵': '汁', '亻': '化', '扌': '扎', '忄': '忙', '艹': '艾',
  '辶': '込', '刂': '刈', '犭': '犯', '礻': '礼', '衤': '初',
  '罒': '買', '⺌': '尚',
};

export async function standaloneRadicalSearch(rawSelected: string[]) {
  const b = await loadMobileBundle();
  const selected = rawSelected.map((r) => RAD_VAR[r] || r);
  if (selected.length === 0) {
    return {
      kanji: [],
      totalMatches: 0,
      compatibleRadicals: b.radicals.map((r) => r.radical),
    };
  }

  let inter: Set<string> | null = null;
  for (const rad of selected) {
    const entry = b.radicals.find((r) => r.radical === rad);
    if (!entry) {
      inter = new Set();
      break;
    }
    if (inter === null) {
      inter = new Set(entry.kanjiSet);
    } else {
      const next = new Set<string>();
      for (const ch of inter) {
        if (entry.kanjiSet.has(ch)) next.add(ch);
      }
      inter = next;
    }
  }

  const matched = Array.from(inter || []);
  const compatibleRadicals = b.radicals
    .filter((r) => matched.some((m) => r.kanjiSet.has(m)))
    .map((r) => r.radical);

  const kanji = matched
    .map((lit) => b.kanjiByLit.get(lit))
    .filter((k): k is KanjiDetail => Boolean(k))
    .sort((a, b) => a.strokeCount - b.strokeCount || (a.freq || 9999) - (b.freq || 9999))
    .slice(0, 100);

  return { kanji, totalMatches: matched.length, compatibleRadicals };
}

export async function standaloneJlpt(
  level: number,
  type: 'words' | 'kanji',
  offset = 0,
  query = ''
) {
  const b = await loadMobileBundle();
  const q = query.trim().toLowerCase();

  if (type === 'kanji') {
    const list = b.kanjiList.filter((k) => k.jlpt === level);
    return { total: list.length, items: list.slice(offset, offset + 48) };
  }

  let list = b.words.filter((w) => w.jlpt === level);
  if (q) {
    list = list.filter(
      (w) =>
        w.kanji.includes(q) ||
        w.kana.includes(q) ||
        w.romaji.includes(q) ||
        w.summaryMm.toLowerCase().includes(q) ||
        (w.defJp || '').toLowerCase().includes(q)
    );
  }
  return {
    total: list.length,
    items: list.slice(offset, offset + 48).map(toSummary),
  };
}
