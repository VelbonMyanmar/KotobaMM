import type {
  KanjiDetail,
  RadicalInfo,
  SearchResponse,
  WordDetail,
  WordSummary,
} from '../types';
import {
  bulkSaveOfflinePack,
  cacheKanjiOffline,
  cacheWordDetailOffline,
} from './offlineDb';
import {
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

let serverAvailable: boolean | null = null;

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

export async function searchDictionary(query: string): Promise<SearchResponse> {
  try {
    return await fetchApiJson<SearchResponse>(
      `/api/search?q=${encodeURIComponent(query)}&limit=45`
    );
  } catch {
    return await standaloneSearch(query, 45);
  }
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
