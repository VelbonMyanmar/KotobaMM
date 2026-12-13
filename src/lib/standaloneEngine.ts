import type {
  AiEnrichmentResult,
  ExampleSentence,
  GrammarPoint,
  KanjiDetail,
  LexiconCategorySummary,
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
import { APP_VERSION_CODE } from './appUpdater';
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
  grammarList: GrammarPoint[];
}

let bundlePromise: Promise<MobileBundle> | null = null;

const OFFLINE_DATA_REV = 'k2';

async function fetchBundleJson<T>(filename: string, optionalFallback?: T): Promise<T> {
  const rawBase = import.meta.env.BASE_URL || './';
  const base = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
  const vQuery = `?v=${APP_VERSION_CODE}-${OFFLINE_DATA_REV}`;

  const tryFetch = async (url: string): Promise<T | null> => {
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const buf = await res.arrayBuffer();
      const u8 = new Uint8Array(buf);
      if (u8.length >= 2 && u8[0] === 0x1f && u8[1] === 0x8b) {
        if (typeof DecompressionStream !== 'undefined') {
          const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'));
          return (await new Response(stream).json()) as T;
        }
        return null;
      }
      const text = new TextDecoder('utf-8').decode(u8);
      if (!text.trim() || text.trim().startsWith('<')) return null;
      return JSON.parse(text) as T;
    } catch {
      return null;
    }
  };

  // Prefer compact .json.gz (~18 MB total for entire 38k-word offline dictionary) with plain .json fallback
  const fromGz = await tryFetch(`${base}data/${filename}.gz${vQuery}`);
  if (fromGz !== null) return fromGz;

  const fromPlain = await tryFetch(`${base}data/${filename}${vQuery}`);
  if (fromPlain !== null) return fromPlain;

  if (optionalFallback !== undefined) return optionalFallback;
  throw new Error(`Failed to load offline bundle: ${filename}`);
}

export function loadMobileBundle(): Promise<MobileBundle> {
  if (!bundlePromise) {
    bundlePromise = (async () => {
      const [words, kanjiList, rawRads, sentences, grammarList] = await Promise.all([
        fetchBundleJson<BundledWord[]>('mobile-words.json'),
        fetchBundleJson<KanjiDetail[]>('mobile-kanji.json'),
        fetchBundleJson<BundledRadical[]>('mobile-radicals.json'),
        fetchBundleJson<ExampleSentence[]>('mobile-sentences.json'),
        fetchBundleJson<GrammarPoint[]>('mobile-grammar.json', []),
      ]);

      const wordById = new Map<number, BundledWord>();
      for (const w of words) wordById.set(w.id, w);

      const kanjiByLit = new Map<string, KanjiDetail>();
      for (const k of kanjiList) kanjiByLit.set(k.literal, k);

      const radicals = rawRads.map((r) => ({
        radical: r.radical,
        strokeCount: r.strokeCount,
        kanjiSet: new Set(r.kanji),
      }));

      return { words, wordById, kanjiList, kanjiByLit, radicals, sentences, grammarList };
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
    categories: w.categories || [],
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

function getWordCats(w: BundledWord): string[] {
  if (w.categories && w.categories.length > 0) return w.categories;
  const out = new Set<string>();
  for (const s of w.senses || []) {
    for (const m of s.misc || []) {
      if (m === 'on-mim') out.add('onomatopoeia');
      if (m === 'proverb') out.add('kotowaza');
      if (m === 'yoji') out.add('yoji');
      if (m === 'id') out.add('idiom');
      if (m === 'net-sl') {
        out.add('slang');
        out.add('net_slang');
      }
      if (m === 'sl' || m === 'vulg') {
        out.add('slang');
        out.add('street_slang');
      }
      if (m === 'm-sl') {
        out.add('slang');
        out.add('manga_slang');
      }
      if (m === 'col') {
        out.add('slang');
        out.add('colloquial');
      }
    }
  }
  return Array.from(out);
}

export async function standaloneCategorySummary(): Promise<LexiconCategorySummary> {
  const b = await loadMobileBundle();
  const grammarByLevel: Record<string, number> = { '5': 0, '4': 0, '3': 0, '2': 0, '1': 0 };
  for (const g of b.grammarList) {
    grammarByLevel[String(g.jlpt)] = (grammarByLevel[String(g.jlpt)] || 0) + 1;
  }
  const has = (w: BundledWord, tag: string) => getWordCats(w).includes(tag);
  return {
    grammarTotal: b.grammarList.length,
    grammarByLevel,
    onomatopoeiaTotal: b.words.filter((w) => has(w, 'onomatopoeia')).length,
    kotowazaAllTotal: b.words.filter(
      (w) => has(w, 'kotowaza') || has(w, 'yoji') || has(w, 'idiom')
    ).length,
    kotowazaSub: {
      kotowaza: b.words.filter((w) => has(w, 'kotowaza')).length,
      yoji: b.words.filter((w) => has(w, 'yoji')).length,
      idiom: b.words.filter((w) => has(w, 'idiom')).length,
    },
    slangAllTotal: b.words.filter((w) => has(w, 'slang')).length,
    slangSub: {
      net_slang: b.words.filter((w) => has(w, 'net_slang')).length,
      street_slang: b.words.filter((w) => has(w, 'street_slang')).length,
      manga_slang: b.words.filter((w) => has(w, 'manga_slang')).length,
      colloquial: b.words.filter((w) => has(w, 'colloquial')).length,
    },
  };
}

export async function standaloneCategoryWords(
  cat: 'onomatopoeia' | 'kotowaza' | 'slang',
  sub = 'all',
  offset = 0,
  query = ''
): Promise<{ total: number; items: WordSummary[] }> {
  const b = await loadMobileBundle();
  const q = query.trim().toLowerCase();

  let list = b.words.filter((w) => {
    const cs = getWordCats(w);
    if (cat === 'onomatopoeia') return cs.includes('onomatopoeia');
    if (cat === 'kotowaza') {
      if (sub !== 'all') return cs.includes(sub);
      return cs.includes('kotowaza') || cs.includes('yoji') || cs.includes('idiom');
    }
    if (sub !== 'all') return cs.includes(sub);
    return cs.includes('slang');
  });

  if (q) {
    list = list.filter(
      (w) =>
        w.kanji.toLowerCase().includes(q) ||
        w.kana.toLowerCase().includes(q) ||
        w.summaryMm.toLowerCase().includes(q) ||
        (w.defJp || '').toLowerCase().includes(q)
    );
  }

  return {
    total: list.length,
    items: list.slice(offset, offset + 48).map((w) => ({
      ...toSummary(w),
      categories: getWordCats(w),
    })),
  };
}

export async function standaloneGrammar(
  jlpt = 0,
  offset = 0,
  query = ''
): Promise<{ total: number; items: GrammarPoint[] }> {
  const b = await loadMobileBundle();
  const q = query.trim().toLowerCase();
  let list = b.grammarList;
  if (jlpt >= 1 && jlpt <= 5) {
    list = list.filter((g) => g.jlpt === jlpt);
  }
  if (q) {
    list = list.filter(
      (g) =>
        g.pattern.toLowerCase().includes(q) ||
        g.kana.toLowerCase().includes(q) ||
        g.formationJp.toLowerCase().includes(q) ||
        g.meaningMm.toLowerCase().includes(q) ||
        g.explanationMm.toLowerCase().includes(q)
    );
  }
  return {
    total: list.length,
    items: list.slice(offset, offset + 48),
  };
}
