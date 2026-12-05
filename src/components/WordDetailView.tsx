import React, { useEffect, useMemo, useState } from 'react';
import { Check, ChevronLeft, Heart, ListPlus, Pencil, Play, Share2 } from 'lucide-react';
import { isLocalAdminServer } from '../lib/adminApi';
import {
  autoTranslateWordAll,
  CURRENT_TRANS_VER,
  loadMoreNativeExamples,
} from '../lib/aiTranslate';
import { generateConjugations } from '../lib/conjugate';
import { speakJapanese } from '../lib/furigana';
import { kanaToMyanmarPhonetic } from '../lib/kana';
import type {
  AiEnrichmentResult,
  AppSettings,
  BookmarkItem,
  WordDetail,
  WordSummary,
} from '../types';
import { ConjugationTable } from './ConjugationTable';
import { AdminWordEditorModal } from './AdminWordEditorModal';
import { KanjiTabContent } from './word/KanjiTabContent';
import { type PhraseItem, PhrasesTabContent } from './word/PhrasesTabContent';
import { WordTabContent } from './word/WordTabContent';

interface WordDetailViewProps {
  word: WordDetail;
  settings: AppSettings;
  bookmarks: BookmarkItem[];
  folders: string[];
  onToggleBookmark: (word: WordSummary, folder: string) => void;
  onInspectKanji: (literal: string) => void;
  onQuickSearch: (query: string) => void;
  onBackMobile?: () => void;
  onAdminUpdatedWord?: (wordId: number, summaryMm: string, aiEnriched: AiEnrichmentResult) => void;
}

type DetailTab = 'word' | 'kanji' | 'conj' | 'phrases';

export const WordDetailView: React.FC<WordDetailViewProps> = ({
  word,
  settings,
  bookmarks,
  folders,
  onToggleBookmark,
  onInspectKanji,
  onQuickSearch,
  onBackMobile,
  onAdminUpdatedWord,
}) => {
  const isAdmin = isLocalAdminServer();
  const [activeTab, setActiveTab] = useState<DetailTab>('word');
  const [aiData, setAiData] = useState<AiEnrichmentResult | null>(
    (word.aiEnriched?.transVer || 0) >= CURRENT_TRANS_VER ? word.aiEnriched || null : null
  );
  const [adminEditOpen, setAdminEditOpen] = useState(false);
  const [extraExamples, setExtraExamples] = useState<PhraseItem[]>([]);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMoreExamples, setHasMoreExamples] = useState(true);
  const [translating, setTranslating] = useState(false);
  const [folderMenuOpen, setFolderMenuOpen] = useState(false);

  // Automatically fetch pure JP-JP definitions, direct JP->MM translations, & 10+ native Japanese sentences!
  useEffect(() => {
    let cancelled = false;
    setActiveTab('word');
    setExtraExamples([]);
    setHasMoreExamples(true);

    const cached =
      word.aiEnriched && (word.aiEnriched.transVer || 0) >= CURRENT_TRANS_VER
        ? word.aiEnriched
        : null;

    setAiData(cached);

    // Never overwrite Admin-curated or AI pre-translated entries (transVer >= 999)!
    const isLockedPreTranslated = Boolean(cached && (cached.transVer || 0) >= 999);
    const needFetch =
      !isLockedPreTranslated &&
      (!cached ||
        (cached.defsJp?.length || word.defsJp?.length || 0) > (cached.defsMm?.length || 0) ||
        (cached.examples?.length || 0) + (word.parallelSentences?.length || 0) < 10);

    if (needFetch) {
      setTranslating(true);
      void autoTranslateWordAll(word)
        .then((res) => {
          if (!cancelled) setAiData(res);
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setTranslating(false);
        });
    } else {
      setTranslating(false);
    }

    return () => {
      cancelled = true;
    };
  }, [word]);

  const hasConjugations = useMemo(
    () => Boolean(generateConjugations(word.kanji, word.kana, word.posPrimary)),
    [word.kanji, word.kana, word.posPrimary]
  );

  const bookmarkedEntry = bookmarks.find((b) => b.word.id === word.id);
  const mmPhonetic = useMemo(() => kanaToMyanmarPhonetic(word.kana), [word.kana]);

  const allExamples = useMemo(() => {
    const list: PhraseItem[] = [];
    const seenJp = new Set<string>();

    // 1. Human-verified JP-MM parallel sentences (TALPCo / Curated)
    for (const p of word.parallelSentences || []) {
      if (p.jp && !seenJp.has(p.jp)) {
        seenJp.add(p.jp);
        list.push({
          jp: p.jp,
          mm: p.mm,
          tag: p.source === 'curated' ? 'အသုံးများဝါကျ' : 'TALPCo',
        });
      }
    }

    // 2. Authentic Native Japanese sentences (Japanese Wiktionary + Massif 30M corpus)
    for (const ex of aiData?.examples || []) {
      if (ex.jp && !seenJp.has(ex.jp)) {
        seenJp.add(ex.jp);
        list.push({
          jp: ex.jp,
          mm: ex.mm || '',
          tag: ex.tag || 'ဂျပန်အသုံးဝါကျ',
        });
      }
    }

    // 3. Offline Wiktionary native examples (while translating or offline)
    for (const wex of word.wiktExamples || []) {
      if (wex && !seenJp.has(wex)) {
        seenJp.add(wex);
        list.push({
          jp: wex,
          mm: '',
          tag: '国語辞典',
        });
      }
    }

    // 4. Extra user-requested Massif batches
    for (const ex of extraExamples) {
      if (ex.jp && !seenJp.has(ex.jp)) {
        seenJp.add(ex.jp);
        list.push(ex);
      }
    }

    return list;
  }, [word.parallelSentences, word.wiktExamples, aiData, extraExamples]);

  const handleLoadMoreExamples = async () => {
    setLoadingMore(true);
    try {
      const seen = new Set(allExamples.map((e) => e.jp));
      const more = await loadMoreNativeExamples(word, seen, 10);
      if (more.items.length > 0) {
        setExtraExamples((prev) => [...prev, ...more.items]);
      }
      setHasMoreExamples(more.hasMore && more.items.length > 0);
    } finally {
      setLoadingMore(false);
    }
  };

  const handleShare = async () => {
    const text = `${word.kanji} (${word.kana})\n${aiData?.summaryMm || word.summaryMm || word.defJp || ''}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: word.kanji, text });
        return;
      } catch {
        // Ignore
      }
    }
    await navigator.clipboard?.writeText(text).catch(() => {});
  };

  const tabs: Array<{ id: DetailTab; labelJp: string; labelMm: string }> = [
    { id: 'word', labelJp: '語義', labelMm: 'စကားလုံး' },
    { id: 'kanji', labelJp: '漢字', labelMm: `ခန်းဂျိ (${word.kanjiDetails.length})` },
    ...(hasConjugations
      ? [{ id: 'conj' as DetailTab, labelJp: '活用', labelMm: 'ပြောင်းနည်း' }]
      : []),
    { id: 'phrases', labelJp: '例文', labelMm: `ဥပမာ (${allExamples.length})` },
  ];

  return (
    <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs overflow-hidden mb-6">
      <div className="px-4 sm:px-6 py-3 bg-slate-50/90 dark:bg-slate-900 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {onBackMobile && (
            <button
              type="button"
              onClick={onBackMobile}
              className="lg:hidden p-1.5 -ml-1 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
              title="နောက်သို့"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
          )}
          <span className="text-lg font-bold font-jp text-slate-900 dark:text-white truncate">
            {word.kanji}
          </span>
          {word.jlpt && (
            <span className="shrink-0 px-2 py-0.5 rounded-md bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 text-[11px] font-bold">
              N{word.jlpt}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0 relative">
          {isAdmin && (
            <button
              type="button"
              onClick={() => setAdminEditOpen(true)}
              className="inline-flex items-center gap-1 rounded-xl bg-amber-100 dark:bg-amber-950/70 hover:bg-amber-200 text-amber-800 dark:text-amber-300 px-2.5 py-1.5 text-xs font-bold mr-1 cursor-pointer font-mm"
              title="မြန်မာဘာသာပြန် ကိုယ်တိုင်ပြင်ရန် (Admin)"
            >
              <Pencil className="w-3.5 h-3.5" />
              ပြင်မည်
            </button>
          )}
          <button
            type="button"
            onClick={() => speakJapanese(word.kana || word.kanji, settings.ttsSpeed)}
            className="p-2 rounded-full hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
            title="အသံထွက်"
          >
            <Play className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => void handleShare()}
            className="p-2 rounded-full hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
            title="မျှဝေရန်"
          >
            <Share2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() =>
              onToggleBookmark(
                { ...word, summaryMm: aiData?.summaryMm || word.summaryMm },
                bookmarkedEntry?.folder || 'Favorites'
              )
            }
            className={`p-2 rounded-full hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer ${
              bookmarkedEntry ? 'text-rose-600' : 'text-slate-600 dark:text-slate-300'
            }`}
            title="မှတ်သားရန်"
          >
            <Heart className="w-5 h-5" fill={bookmarkedEntry ? 'currentColor' : 'none'} />
          </button>
          <button
            type="button"
            onClick={() => setFolderMenuOpen((o) => !o)}
            className="p-2 rounded-full hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
            title="စာရင်းရွေးရန်"
          >
            <ListPlus className="w-5 h-5" />
          </button>

          {folderMenuOpen && (
            <div className="absolute right-0 top-11 w-52 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl p-1.5 z-30">
              {folders.map((folder) => (
                <button
                  key={folder}
                  type="button"
                  onClick={() => {
                    onToggleBookmark(
                      { ...word, summaryMm: aiData?.summaryMm || word.summaryMm },
                      folder
                    );
                    setFolderMenuOpen(false);
                  }}
                  className="w-full flex items-center justify-between rounded-xl px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer font-mm"
                >
                  <span>{folder}</span>
                  {bookmarkedEntry?.folder === folder && (
                    <Check className="w-3.5 h-3.5 text-rose-600" />
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-flow-col auto-cols-fr border-b border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/60">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`py-3 px-2 text-center border-b-[3px] transition cursor-pointer ${
              activeTab === t.id
                ? 'border-sky-500 text-slate-900 dark:text-white font-extrabold bg-white dark:bg-slate-900'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 font-semibold'
            }`}
          >
            <div className="text-xs font-jp tracking-wider">{t.labelJp}</div>
            <div className="text-[11px] font-mm opacity-85">{t.labelMm}</div>
          </button>
        ))}
      </div>

      {activeTab === 'word' && (
        <WordTabContent
          word={word}
          settings={settings}
          mmPhonetic={mmPhonetic}
          aiData={aiData}
          translating={translating}
        />
      )}

      {activeTab === 'kanji' && (
        <KanjiTabContent
          kanjiDetails={word.kanjiDetails}
          onInspectKanji={onInspectKanji}
        />
      )}

      {activeTab === 'conj' && hasConjugations && (
        <div className="p-4 sm:p-6">
          <ConjugationTable
            word={word.kanji}
            reading={word.kana}
            posList={word.posPrimary}
            settings={settings}
          />
        </div>
      )}

      {activeTab === 'phrases' && (
        <PhrasesTabContent
          headword={word.kanji}
          examples={allExamples}
          translating={translating}
          loadingMore={loadingMore}
          hasMore={hasMoreExamples}
          ttsSpeed={settings.ttsSpeed}
          onLoadMore={() => void handleLoadMoreExamples()}
          onQuickSearch={onQuickSearch}
        />
      )}

      {isAdmin && (
        <AdminWordEditorModal
          open={adminEditOpen}
          word={word}
          currentAiData={aiData}
          currentExamples={allExamples}
          onClose={() => setAdminEditOpen(false)}
          onSaved={(updatedAi, updatedSummaryMm) => {
            setAiData(updatedAi);
            onAdminUpdatedWord?.(word.id, updatedSummaryMm, updatedAi);
          }}
        />
      )}
    </div>
  );
};
