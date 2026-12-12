export interface ExampleSentence {
  jp: string;
  mm: string;
  en?: string;
  source?: string;
}

export interface WordSense {
  pos: string[];
  posMm: string[];
  misc: string[];
  glossEn: string[];
  glossMm: string[];
  usageMm: string;
  examples: ExampleSentence[];
}

export interface WordSummary {
  id: number;
  kanji: string;
  kana: string;
  romaji: string;
  isCommon: boolean;
  jlpt: number | null;
  pitch: string | null;
  posPrimary: string[];
  summaryMm: string;
  summaryEn: string;
  defJp?: string;
  categories?: string[];
  deinflectChain?: {
    fromSurface: string;
    reasons: string[];
    reasonsMm: string[];
  };
}

export interface GrammarPoint {
  id: number;
  pattern: string;
  kana: string;
  jlpt: number;
  formationJp: string;
  meaningMm: string;
  explanationMm: string;
  nuanceJp: string;
  examples: Array<{ jp: string; mm: string }>;
}

export interface LexiconCategorySummary {
  grammarTotal: number;
  grammarByLevel: Record<string, number>;
  onomatopoeiaTotal: number;
  kotowazaAllTotal: number;
  kotowazaSub: {
    kotowaza: number;
    yoji: number;
    idiom: number;
  };
  slangAllTotal: number;
  slangSub: {
    net_slang: number;
    street_slang: number;
    manga_slang: number;
    colloquial: number;
  };
}

export interface StrokePath {
  d: string;
  t: string;
  p: [number, number];
}

export interface KanjiDetail {
  literal: string;
  strokeCount: number;
  grade: number | null;
  jlpt: number | null;
  freq: number | null;
  onyomi: string[];
  kunyomi: string[];
  nanori: string[];
  meaningsEn: string[];
  meaningsMm: string[];
  radicals: string[];
  strokes: StrokePath[];
  relatedWords?: WordSummary[];
}

export interface AiEnrichmentResult {
  transVer?: number;
  summaryMm: string;
  defsJp?: string[];
  defsMm: string[];
  sensesMm: Array<{
    senseIndex: number;
    glossMm: string[];
    usageMm: string;
  }>;
  examples: Array<{
    jp: string;
    reading?: string;
    mm: string;
    tag?: string;
  }>;
}

export interface WordDetail extends WordSummary {
  kanjiForms: string[];
  kanaForms: string[];
  defsJp?: string[];
  wiktExamples?: string[];
  senses: WordSense[];
  kanjiDetails: KanjiDetail[];
  parallelSentences: ExampleSentence[];
  aiEnriched?: AiEnrichmentResult | null;
}

export interface RadicalInfo {
  radical: string;
  strokeCount: number;
  count: number;
}

export interface SearchResponse {
  query: string;
  convertedKana?: string;
  translatedJpTerms?: string[];
  deinflectedTerms?: Array<{
    term: string;
    reasons: string[];
    reasonsMm: string[];
  }>;
  words: WordSummary[];
  kanjiMatches: KanjiDetail[];
  offlineFallback?: boolean;
}

export interface AppSettings {
  showRomaji: boolean;
  showMmPhonetic: boolean;
  showFurigana: boolean;
  ttsSpeed: number;
  theme: 'light' | 'dark';
  updateServerUrl?: string;
}

export interface BookmarkItem {
  word: WordSummary;
  folder: string;
  addedAt: number;
  srsLevel: number;
  nextReviewAt: number;
}
