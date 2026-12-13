import type {
  GrammarPoint,
  KanjiDetail,
  LexiconCategorySummary,
  RadicalInfo,
  SearchResponse,
  WordDetail,
  WordSummary,
} from '../types';
import { translateBurmeseToJapaneseCandidates } from './jpNativeSources';
import { isMyanmar } from './kana';
import {
  bulkSaveOfflinePack,
  cacheKanjiOffline,
  cacheWordDetailOffline,
} from './offlineDb';
import {
  standaloneCategorySummary,
  standaloneCategoryWords,
  standaloneGrammar,
  standaloneJlpt,
  standaloneKanjiDetail,
  standaloneRadicals,
  standaloneRadicalSearch,
  standaloneSearch,
  standaloneStats,
  standaloneWordDetail,
} from './standaloneEngine';

export interface DbStats {
  wordCount: number;
  mmWordCount: number;
  kanjiCount: number;
  strokeCount: number;
  sentenceCount: number;
  featured: WordSummary[];
}

export interface DownloadInfo {
  publicUrl: string | null;
  lanUrls: string[];
  androidApkReady: boolean;
  androidApkSizeMb: number | null;
  iosProfileReady: boolean;
  iosSourceZipReady: boolean;
  iosSourceZipSizeMb: number | null;
}

let serverAvailable: boolean | null =
  typeof window !== 'undefined' &&
  (window.location.hostname.endsWith('.github.io') ||
    Boolean(
      (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()
    ))
    ? false
    : null;

async function fetchApiJson<T>(url: string, init?: RequestInit): Promise<T> {
  if (serverAvailable === false) throw new Error('Standalone mode');
  const res = await fetch(url, init);
  const ct = res.headers.get('content-type') || '';
  if (!res.ok || !ct.includes('application/json')) {
    serverAvailable = false;
    throw new Error('API unavailable');
  }
  serverAvailable = true;
  return await res.json();
}

export async function fetchStats(): Promise<DbStats | null> {
  try {
    return await fetchApiJson<DbStats>('/api/stats');
  } catch {
    return await standaloneStats();
  }
}

export async function fetchDownloadInfo(): Promise<DownloadInfo | null> {
  try {
    return await fetchApiJson<DownloadInfo>('/api/downloads-info');
  } catch {
    return null;
  }
}

async function rawSearch(query: string, limit = 45): Promise<SearchResponse> {
  try {
    return await fetchApiJson<SearchResponse>(
      `/api/search?q=${encodeURIComponent(query)}&limit=${limit}`
    );
  } catch {
    return await standaloneSearch(query, limit);
  }
}

/**
 * Pure Japan-Myanmar search:
 *  - Japanese (Kanji/Kana) & Romaji search directly against the Japanese dictionary
 *  - Myanmar queries search curated direct JP-MM AND translate directly my -> ja (ZERO English!)
 *    to surface exact native Japanese entries!
 */
export async function searchDictionary(query: string): Promise<SearchResponse> {
  const trimmed = query.trim();
  if (!trimmed) {
    return { query: '', words: [], kanjiMatches: [] };
  }

  if (!isMyanmar(trimmed)) {
    return await rawSearch(trimmed, 45);
  }

  // Myanmar query: run local curated JP-MM lookup + direct my -> ja translation in parallel
  const [localRes, jpTerms] = await Promise.all([
    rawSearch(trimmed, 30),
    translateBurmeseToJapaneseCandidates(trimmed),
  ]);

  if (jpTerms.length === 0) {
    return localRes;
  }

  const jpSearches = await Promise.all(jpTerms.slice(0, 4).map((t) => rawSearch(t, 15)));
  const seenIds = new Set<number>();
  const mergedWords: WordSummary[] = [];
  const seenKanji = new Set<string>();
  const mergedKanji: KanjiDetail[] = [];

  // Exact direct JP-MM curated matches first, then direct my -> ja matched Japanese words
  for (const w of localRes.words) {
    if (!seenIds.has(w.id)) {
      seenIds.add(w.id);
      mergedWords.push(w);
    }
  }
  for (const res of jpSearches) {
    for (const w of res.words) {
      if (!seenIds.has(w.id)) {
        seenIds.add(w.id);
        mergedWords.push(w);
      }
    }
    for (const k of res.kanjiMatches) {
      if (!seenKanji.has(k.literal)) {
        seenKanji.add(k.literal);
        mergedKanji.push(k);
      }
    }
  }
  for (const k of localRes.kanjiMatches) {
    if (!seenKanji.has(k.literal)) {
      seenKanji.add(k.literal);
      mergedKanji.push(k);
    }
  }

  return {
    query: trimmed,
    translatedJpTerms: jpTerms,
    words: mergedWords.slice(0, 45),
    kanjiMatches: mergedKanji.slice(0, 10),
    offlineFallback: localRes.offlineFallback,
  };
}

export async function fetchWordDetail(id: number): Promise<WordDetail | null> {
  try {
    const detail = await fetchApiJson<WordDetail>(`/api/word/${id}`);
    void cacheWordDetailOffline(detail);
    return detail;
  } catch {
    return await standaloneWordDetail(id);
  }
}

export async function fetchKanjiDetail(literal: string): Promise<KanjiDetail | null> {
  try {
    const detail = await fetchApiJson<KanjiDetail>(
      `/api/kanji/${encodeURIComponent(literal)}`
    );
    void cacheKanjiOffline(detail);
    return detail;
  } catch {
    return await standaloneKanjiDetail(literal);
  }
}

export async function fetchRadicals(): Promise<RadicalInfo[]> {
  try {
    return await fetchApiJson<RadicalInfo[]>('/api/radicals');
  } catch {
    return await standaloneRadicals();
  }
}

export async function searchByRadicals(radicals: string[]): Promise<{
  kanji: KanjiDetail[];
  totalMatches: number;
  compatibleRadicals: string[];
}> {
  try {
    return await fetchApiJson('/api/radicals/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ radicals }),
    });
  } catch {
    return await standaloneRadicalSearch(radicals);
  }
}

export async function fetchJlptItems(
  level: number,
  type: 'words' | 'kanji',
  offset = 0,
  query = ''
): Promise<{ total: number; items: WordSummary[] | KanjiDetail[] }> {
  try {
    return await fetchApiJson(
      `/api/jlpt/${level}?type=${type}&offset=${offset}&limit=48&q=${encodeURIComponent(query)}`
    );
  } catch {
    return await standaloneJlpt(level, type, offset, query);
  }
}

export async function fetchCategorySummary(): Promise<LexiconCategorySummary | null> {
  try {
    return await fetchApiJson<LexiconCategorySummary>('/api/categories/summary');
  } catch {
    return await standaloneCategorySummary();
  }
}

export async function fetchCategoryWords(
  cat: 'onomatopoeia' | 'kotowaza' | 'slang',
  sub = 'all',
  offset = 0,
  query = ''
): Promise<{ total: number; items: WordSummary[] }> {
  try {
    return await fetchApiJson(
      `/api/categories/words?cat=${encodeURIComponent(cat)}&sub=${encodeURIComponent(
        sub
      )}&offset=${offset}&limit=48&q=${encodeURIComponent(query)}`
    );
  } catch {
    return await standaloneCategoryWords(cat, sub, offset, query);
  }
}

export async function fetchGrammarPoints(
  jlpt = 0,
  offset = 0,
  query = ''
): Promise<{ total: number; items: GrammarPoint[] }> {
  try {
    return await fetchApiJson(
      `/api/grammar?jlpt=${jlpt}&offset=${offset}&limit=48&q=${encodeURIComponent(query)}`
    );
  } catch {
    return await standaloneGrammar(jlpt, offset, query);
  }
}

export async function downloadAndInstallOfflinePack(): Promise<{
  wordCount: number;
  kanjiCount: number;
}> {
  try {
    const data = await fetchApiJson<{ words: WordSummary[]; kanji: KanjiDetail[] }>(
      '/api/offline-pack'
    );
    await bulkSaveOfflinePack(data.words, data.kanji);
    return { wordCount: data.words.length, kanjiCount: data.kanji.length };
  } catch {
    const st = await standaloneStats();
    return { wordCount: st.wordCount, kanjiCount: st.kanjiCount };
  }
}
