import React, { useEffect, useState } from 'react';
import {
  Bookmark,
  CheckCircle2,
  CloudDownload,
  FolderPlus,
  Loader2,
  Play,
  RotateCw,
  Trash2,
  Volume2,
} from 'lucide-react';
import { downloadAndInstallOfflinePack } from '../lib/api';
import { speakJapanese } from '../lib/furigana';
import { getCachedDirectMm } from '../lib/jpNativeSources';
import { kanaToMyanmarPhonetic } from '../lib/kana';
import { getOfflineStats } from '../lib/offlineDb';
import type { AppSettings, BookmarkItem, WordSummary } from '../types';

interface StudyCenterProps {
  settings: AppSettings;
  bookmarks: BookmarkItem[];
  folders: string[];
  activeDeck: { words: WordSummary[]; title: string } | null;
  onClearActiveDeck: () => void;
  onAddFolder: (name: string) => void;
  onRemoveBookmark: (wordId: number) => void;
  onSelectWord: (word: WordSummary) => void;
}

export const StudyCenter: React.FC<StudyCenterProps> = ({
  settings,
  bookmarks,
  folders,
  activeDeck,
  onClearActiveDeck,
  onAddFolder,
  onRemoveBookmark,
  onSelectWord,
}) => {
  const [selectedFolder, setSelectedFolder] = useState<string>('ALL');
  const [newFolderName, setNewFolderName] = useState('');
  const [flashcards, setFlashcards] = useState<WordSummary[] | null>(
    activeDeck ? activeDeck.words : null
  );
  const [deckTitle, setDeckTitle] = useState<string>(activeDeck?.title || '');
  const [cardIndex, setCardIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [knownCount, setKnownCount] = useState(0);

  // Offline Pack state
  const [offlineStats, setOfflineStats] = useState<{
    wordCount: number;
    kanjiCount: number;
    downloadedAt: number | null;
  }>({ wordCount: 0, kanjiCount: 0, downloadedAt: null });
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    void getOfflineStats().then(setOfflineStats);
  }, []);

  useEffect(() => {
    if (activeDeck) {
      setFlashcards(activeDeck.words);
      setDeckTitle(activeDeck.title);
      setCardIndex(0);
      setFlipped(false);
      setKnownCount(0);
    }
  }, [activeDeck]);

  const filteredBookmarks =
    selectedFolder === 'ALL'
      ? bookmarks
      : bookmarks.filter((b) => b.folder === selectedFolder);

  const startDeck = (words: WordSummary[], title: string) => {
    if (words.length === 0) return;
    setFlashcards(words);
    setDeckTitle(title);
    setCardIndex(0);
    setFlipped(false);
    setKnownCount(0);
  };

  const handleDownloadOffline = async () => {
    setDownloading(true);
    try {
      await downloadAndInstallOfflinePack();
      const st = await getOfflineStats();
      setOfflineStats(st);
    } finally {
      setDownloading(false);
    }
  };

  // Active Flashcard Trainer View
  if (flashcards && flashcards.length > 0) {
    const isFinished = cardIndex >= flashcards.length;
    const current = flashcards[Math.min(cardIndex, flashcards.length - 1)];

    return (
      <div className="max-w-xl mx-auto space-y-6 pb-12 tabular-nums animate-card-in">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white font-mm">
              {deckTitle}
            </h2>
            <p className="text-xs text-slate-500 font-mm">
              ကတ် {Math.min(cardIndex + 1, flashcards.length)} / {flashcards.length} • မှတ်မိပြီး: {knownCount}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setFlashcards(null);
              onClearActiveDeck();
            }}
            className="rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-1.5 text-xs font-bold cursor-pointer font-mm"
          >
            လေ့ကျင့်ခန်း ပိတ်မည်
          </button>
        </div>

        {isFinished ? (
          <div className="surface-card rounded-3xl p-8 text-center space-y-4">
            <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto" />
            <h3 className="text-xl font-bold text-slate-900 dark:text-white font-mm">
              Flashcard လေ့ကျင့်ခန်း ပြီးဆုံးပါပြီ!
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 font-mm">
              စုစုပေါင်း {flashcards.length} ကတ်တွင် {knownCount} ကတ် မှတ်မိပါသည်။
            </p>
            <div className="flex justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setCardIndex(0);
                  setFlipped(false);
                  setKnownCount(0);
                }}
                className="rounded-xl bg-rose-600 hover:bg-rose-700 text-white px-5 py-2.5 text-xs font-bold cursor-pointer font-mm"
              >
                ထပ်မံ လေ့ကျင့်မည်
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div
              onClick={() => setFlipped((f) => !f)}
              className="min-h-[304px] surface-card surface-interactive rounded-3xl p-8 flex flex-col items-center justify-center text-center cursor-pointer select-none space-y-4"
            >
              {!flipped ? (
                <>
                  <span className="text-xs font-semibold text-slate-400 font-mm">
                    အဖြေကြည့်ရန် ကတ်ကိုနှိပ်ပါ
                  </span>
                  <div className="text-5xl font-bold font-jp text-slate-900 dark:text-white py-4">
                    {current.kanji}
                  </div>
                  {current.jlpt && (
                    <span className="px-2.5 py-0.5 rounded-full bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 text-xs font-bold">
                      JLPT N{current.jlpt}
                    </span>
                  )}
                </>
              ) : (
                <>
                  <div className="text-3xl font-bold font-jp text-slate-900 dark:text-white">
                    {current.kanji}
                  </div>
                  <div className="text-lg font-jp text-rose-600 dark:text-rose-400 font-semibold">
                    {current.kana}
                  </div>
                  <div className="flex flex-wrap justify-center gap-2 text-xs text-slate-500">
                    {settings.showRomaji && <span>{current.romaji}</span>}
                    {settings.showMmPhonetic && (
                      <span className="font-mm text-rose-600 dark:text-rose-300">
                        • {kanaToMyanmarPhonetic(current.kana)}
                      </span>
                    )}
                  </div>
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 w-full space-y-1">
                    <div className="text-lg font-bold text-slate-900 dark:text-white font-mm">
                      {current.summaryMm || getCachedDirectMm(current.kanji) || current.defJp || ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      speakJapanese(current.kana, settings.ttsSpeed);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold cursor-pointer"
                  >
                    <Volume2 className="w-4 h-4 text-rose-500" /> အသံထွက်
                  </button>
                </>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setFlipped(false);
                  setCardIndex((i) => i + 1);
                }}
                className="rounded-2xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 py-3 text-xs font-bold cursor-pointer font-mm"
              >
                ပြန်လေ့ကျင့်မည်
              </button>
              <button
                type="button"
                onClick={() => setFlipped((f) => !f)}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-3 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer font-mm"
              >
                <RotateCw className="w-3.5 h-3.5" /> လှန်ကြည့်မည်
              </button>
              <button
                type="button"
                onClick={() => {
                  setKnownCount((k) => k + 1);
                  setFlipped(false);
                  setCardIndex((i) => i + 1);
                }}
                className="rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white py-3 text-xs font-bold cursor-pointer font-mm"
              >
                မှတ်မိပြီ ✓
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12 tabular-nums animate-card-in">
      {/* 1. Offline PWA Dictionary Pack Card */}
      <div className="surface-card rounded-3xl p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2 font-mm">
            <CloudDownload className="w-5 h-5 text-rose-600" />
            Offline အဘိဓာန် ဒေတာသိမ်းဆည်းစနစ် (Hybrid PWA)
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-mm">
            အင်တာနက်မရှိချိန်တွင်ပါ ရှာဖွေနိုင်ရန် အသုံးများစာလုံး ၁၀,၀၀၀+ နှင့် ခန်းဂျိစုတ်ချက်များကို Browser ထဲ သိမ်းထားနိုင်ပါသည် • လက်ရှိ သိမ်းဆည်းထားပြီး: စာလုံး ({offlineStats.wordCount.toLocaleString()}) လုံး၊ ခန်းဂျိ ({offlineStats.kanjiCount.toLocaleString()}) လုံး
          </p>
        </div>
        <button
          type="button"
          disabled={downloading}
          onClick={handleDownloadOffline}
          className="shrink-0 inline-flex items-center gap-2 rounded-2xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-4 py-2.5 text-xs font-bold hover:opacity-90 transition cursor-pointer disabled:opacity-50 font-mm"
        >
          {downloading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              ဒေါင်းလုဒ်ဆွဲနေသည်...
            </>
          ) : (
            <>
              <CloudDownload className="w-4 h-4" />
              {offlineStats.downloadedAt ? 'Offline Pack အသစ်ပြန်ဆွဲမည်' : 'Offline Pack ဒေါင်းလုဒ်ဆွဲမည်'}
            </>
          )}
        </button>
      </div>

      {/* 2. Bookmarks & Custom Word Lists */}
      <div className="surface-card rounded-3xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2 font-mm">
              <Bookmark className="w-5 h-5 text-amber-500" />
              မှတ်သားထားသော စာလုံးစာရင်းများ (Bookmarks & Lists)
            </h3>
            <p className="text-xs text-slate-500 font-mm">
              သိမ်းဆည်းထားသော စကားလုံး ({filteredBookmarks.length}) လုံး
            </p>
          </div>

          <div className="flex items-center gap-2">
            {filteredBookmarks.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  startDeck(
                    filteredBookmarks.map((b) => b.word),
                    `${selectedFolder === 'ALL' ? 'မှတ်သားထားသမျှ' : selectedFolder} Flashcards`
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white px-4 py-2 text-xs font-bold cursor-pointer font-mm"
              >
                <Play className="w-3.5 h-3.5" />
                Flashcard လေ့ကျင့်မည်
              </button>
            )}
          </div>
        </div>

        {/* Folder Filter & Create Folder */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedFolder('ALL')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer font-mm ${
                selectedFolder === 'ALL'
                  ? 'bg-rose-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              အားလုံး ({bookmarks.length})
            </button>
            {folders.map((f) => {
              const count = bookmarks.filter((b) => b.folder === f).length;
              return (
                <button
                  key={f}
                  type="button"
                  onClick={() => setSelectedFolder(f)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer font-mm ${
                    selectedFolder === f
                      ? 'bg-rose-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {f} ({count})
                </button>
              );
            })}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newFolderName.trim()) return;
              onAddFolder(newFolderName.trim());
              setNewFolderName('');
            }}
            className="flex items-center gap-1.5"
          >
            <input
              type="text"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="Folder အသစ်အမည်..."
              className="rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-xs focus:outline-none font-mm w-36"
            />
            <button
              type="submit"
              className="p-1.5 rounded-xl bg-slate-200 dark:bg-slate-800 hover:bg-rose-600 hover:text-white transition cursor-pointer"
              title="စာရင်းအသစ် ထည့်ရန်"
            >
              <FolderPlus className="w-4 h-4" />
            </button>
          </form>
        </div>

        {filteredBookmarks.length === 0 ? (
          <div className="py-12 text-center space-y-2">
            <div className="w-11 h-11 rounded-2xl bg-amber-500/10 ring-1 ring-amber-500/20 text-amber-500 flex items-center justify-center mx-auto">
              <Bookmark className="w-5 h-5" />
            </div>
            <div className="text-sm text-slate-500 dark:text-slate-400 font-mm">
              မှတ်သားထားသော စာလုံး မရှိသေးပါ။ စကားလုံးအသေးစိတ်စာမျက်နှာရှိ အသည်းပုံခလုတ်ဖြင့် သိမ်းဆည်းနိုင်ပါသည်။
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredBookmarks.map((b) => (
              <div
                key={b.word.id}
                className="flex items-center justify-between rounded-2xl bg-slate-900/[0.02] dark:bg-white/[0.03] ring-1 ring-slate-900/[0.06] dark:ring-white/[0.08] p-4 hover:ring-rose-400/60 transition"
              >
                <button
                  type="button"
                  onClick={() => onSelectWord(b.word)}
                  className="flex-1 text-left min-w-0 pr-2 cursor-pointer"
                >
                  <div className="flex items-baseline gap-2">
                    <span className="text-lg font-bold font-jp text-slate-900 dark:text-white">
                      {b.word.kanji}
                    </span>
                    <span className="text-xs font-jp text-slate-500">{b.word.kana}</span>
                    <span className="text-[10px] px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 font-mm">
                      {b.folder}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-300 font-mm truncate mt-0.5">
                    {b.word.summaryMm || getCachedDirectMm(b.word.kanji) || b.word.defJp || ''}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onRemoveBookmark(b.word.id)}
                  className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                  title="ဖျက်မည်"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
