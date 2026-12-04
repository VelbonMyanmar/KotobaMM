import type {
  AppSettings,
  BookmarkItem,
  KanjiDetail,
  WordDetail,
  WordSummary,
} from '../types';
import { isJapanese, isRomajiOnly, romajiToHiragana } from './kana';
import { deinflectJapanese } from './deinflect';

const SETTINGS_KEY = 'kotobamm_settings_v1';
const BOOKMARKS_KEY = 'kotobamm_bookmarks_v1';
const HISTORY_KEY = 'kotobamm_history_v1';
const FOLDERS_KEY = 'kotobamm_folders_v1';

export const DEFAULT_SETTINGS: AppSettings = {
  showRomaji: true,
  showMmPhonetic: true,
  showFurigana: true,
  ttsSpeed: 0.9,
  theme: 'dark',
  updateServerUrl: '',
};

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

export function loadBookmarks(): BookmarkItem[] {
  try {
    const raw = localStorage.getItem(BOOKMARKS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveBookmarks(items: BookmarkItem[]): void {
  localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(items));
}

export function loadFolders(): string[] {
  try {
    const raw = localStorage.getItem(FOLDERS_KEY);
    const parsed: string[] = raw ? JSON.parse(raw) : [];
    const base = ['Favorites', 'JLPT လေ့လာရန်', 'နေ့စဉ်သုံး စကားလုံးများ'];
    return Array.from(new Set([...base, ...parsed]));
  } catch {
    return ['Favorites', 'JLPT လေ့လာရန်', 'နေ့စဉ်သုံး စကားလုံးများ'];
  }
}

export function saveFolders(folders: string[]): void {
  localStorage.setItem(FOLDERS_KEY, JSON.stringify(folders));
}

export function loadHistory(): WordSummary[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function pushHistory(word: WordSummary): WordSummary[] {
  const prev = loadHistory().filter((w) => w.id !== word.id);
  const next = [word, ...prev].slice(0, 60);
  localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  return next;
}

export function clearHistory(): void {
  localStorage.removeItem(HISTORY_KEY);
}

// --- IndexedDB Offline Dictionary Store ---
const DB_NAME = 'kotobamm_offline_db';
const DB_VERSION = 1;

function openOfflineIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('words')) {
        db.createObjectStore('words', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('details')) {
        db.createObjectStore('details', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('kanji')) {
        db.createObjectStore('kanji', { keyPath: 'literal' });
      }
      if (!db.objectStoreNames.contains('meta')) {
        db.createObjectStore('meta', { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function cacheWordDetailOffline(detail: WordDetail): Promise<void> {
  try {
    const db = await openOfflineIdb();
    const tx = db.transaction(['words', 'details', 'kanji'], 'readwrite');
    tx.objectStore('words').put({
      id: detail.id,
      kanji: detail.kanji,
      kana: detail.kana,
      romaji: detail.romaji,
      isCommon: detail.isCommon,
      jlpt: detail.jlpt,
      pitch: detail.pitch,
      posPrimary: detail.posPrimary,
      summaryMm: detail.summaryMm,
      summaryEn: detail.summaryEn,
    } satisfies WordSummary);
    tx.objectStore('details').put(detail);
    for (const k of detail.kanjiDetails || []) {
      tx.objectStore('kanji').put(k);
    }
  } catch {
    // Ignore quota errors silently
  }
}

export async function cacheKanjiOffline(kanji: KanjiDetail): Promise<void> {
  try {
    const db = await openOfflineIdb();
    const tx = db.transaction('kanji', 'readwrite');
    tx.objectStore('kanji').put(kanji);
  } catch {
    // Ignore
  }
}

export async function getOfflineWordDetail(id: number): Promise<WordDetail | null> {
  try {
    const db = await openOfflineIdb();
    return await new Promise((resolve) => {
      const req = db.transaction('details', 'readonly').objectStore('details').get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function getOfflineKanji(literal: string): Promise<KanjiDetail | null> {
  try {
    const db = await openOfflineIdb();
    return await new Promise((resolve) => {
      const req = db.transaction('kanji', 'readonly').objectStore('kanji').get(literal);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function bulkSaveOfflinePack(
  words: WordSummary[],
  kanji: KanjiDetail[]
): Promise<void> {
  const db = await openOfflineIdb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(['words', 'kanji', 'meta'], 'readwrite');
    const wStore = tx.objectStore('words');
    for (const w of words) {
      wStore.put(w);
    }
    const kStore = tx.objectStore('kanji');
    for (const k of kanji) {
      kStore.put(k);
    }
    tx.objectStore('meta').put({
      key: 'pack_info',
      wordCount: words.length,
      kanjiCount: kanji.length,
      downloadedAt: Date.now(),
    });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getOfflineStats(): Promise<{
  wordCount: number;
  kanjiCount: number;
  downloadedAt: number | null;
}> {
  try {
    const db = await openOfflineIdb();
    return await new Promise((resolve) => {
      const tx = db.transaction(['words', 'kanji', 'meta'], 'readonly');
      const wCountReq = tx.objectStore('words').count();
      const kCountReq = tx.objectStore('kanji').count();
      const metaReq = tx.objectStore('meta').get('pack_info');
      tx.oncomplete = () => {
        resolve({
          wordCount: wCountReq.result || 0,
          kanjiCount: kCountReq.result || 0,
          downloadedAt: metaReq.result?.downloadedAt || null,
        });
      };
      tx.onerror = () => resolve({ wordCount: 0, kanjiCount: 0, downloadedAt: null });
    });
  } catch {
    return { wordCount: 0, kanjiCount: 0, downloadedAt: null };
  }
}

export async function searchOfflineIdb(query: string): Promise<{
  words: WordSummary[];
  kanjiMatches: KanjiDetail[];
}> {
  const q = query.trim().toLowerCase();
  if (!q) return { words: [], kanjiMatches: [] };

  const hira = isRomajiOnly(q) ? romajiToHiragana(q) : q;
  const deinflected = isJapanese(hira) ? deinflectJapanese(hira).map((d) => d.term) : [];
  const targets = new Set([q, hira, ...deinflected]);

  const db = await openOfflineIdb();
  return new Promise((resolve) => {
    const tx = db.transaction(['words', 'kanji'], 'readonly');
    const allWordsReq = tx.objectStore('words').getAll();
    const allKanjiReq = tx.objectStore('kanji').getAll();

    tx.oncomplete = () => {
      const allWords: WordSummary[] = allWordsReq.result || [];
      const allKanji: KanjiDetail[] = allKanjiReq.result || [];

      const scored: Array<{ w: WordSummary; score: number }> = [];
      for (const w of allWords) {
        let score = 0;
        if (targets.has(w.kanji) || targets.has(w.kana) || w.romaji === q) {
          score = 100;
        } else if (
          w.kanji.startsWith(hira) ||
          w.kana.startsWith(hira) ||
          w.romaji.startsWith(q)
        ) {
          score = 70;
        } else if (
          w.summaryMm.toLowerCase().includes(q) ||
          w.summaryEn.toLowerCase().includes(q)
        ) {
          score = 50;
        }
        if (score > 0) {
          if (w.isCommon) score += 10;
          if (w.jlpt) score += w.jlpt;
          scored.push({ w, score });
        }
      }
      scored.sort((a, b) => b.score - a.score);

      const kanjiChars = Array.from(query).filter((c) => /[\u4e00-\u9fff]/.test(c));
      const kanjiMatches = allKanji.filter(
        (k) =>
          kanjiChars.includes(k.literal) ||
          k.meaningsMm.some((m) => m.includes(q)) ||
          k.meaningsEn.some((m) => m.toLowerCase() === q)
      );

      resolve({
        words: scored.slice(0, 40).map((s) => s.w),
        kanjiMatches: kanjiMatches.slice(0, 12),
      });
    };
    tx.onerror = () => resolve({ words: [], kanjiMatches: [] });
  });
}
