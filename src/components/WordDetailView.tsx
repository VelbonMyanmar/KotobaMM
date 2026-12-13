import React, { useEffect, useMemo, useState } from 'react';
import { Check, ChevronLeft, Heart, ListPlus, Pencil, Play, Share2 } from 'lucide-react';
import { isLocalAdminServer } from '../lib/adminApi';
import {
  autoTranslateWordAll,
  CURRENT_TRANS_VER,
  loadMoreNativeExamples,
  translateMissingDefsViaServerAi,
  translateSentencesViaServerAi,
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
  const [retryingSentences, setRetryingSentences] = useState(false);
  const [sentenceNotice, setSentenceNotice] = useState('');
  const [hasMoreExamples, setHasMoreExamples] = useState(true);
  const [translating, setTranslating] = useState(false);
  const [folderMenuOpen, setFolderMenuOpen] = useState(false);

  // Automatically fetch pure JP-JP definitions, direct JP->MM translations, & 10+ native Japanese sentences!
  useEffect(() => {
    let cancelled = false;
    setActiveTab('word');
    setExtraExamples([]);
    setSentenceNotice('');
    setHasMoreExamples(true);

    const cached =
      word.aiEnriched && (word.aiEnriched.transVer || 0) >= CURRENT_TRANS_VER
        ? word.aiEnriched
        : null;

    setAiData(cached);

    // Never overwrite Admin-curated or AI pre-translated entries (transVer >= 999)!
    const isLockedPreTranslated = Boolean(cached && (cached.transVer || 0) >= 999);
    const allEffectiveJpDefs = (
      cached?.defsJp && cached.defsJp.length > 0 ? cached.defsJp : word.defsJp || []
    ).filter((d) => d && d.trim());
    const anyMissingDefLine = allEffectiveJpDefs.some(
      (_, i) => !(cached?.defsMm?.[i] || '').trim()
    );
    const needFetch =
      !isLockedPreTranslated &&
      (!cached ||
        anyMissingDefLine ||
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
    } else if (isLockedPreTranslated && cached) {
      // 1) Check if ANY Japanese definition line (e.g. line 2, 3, 4) is still missing a Myanmar line!
      const effectiveJpDefs = (
        cached.defsJp && cached.defsJp.length > 0 ? cached.defsJp : word.defsJp || []
      ).filter((d) => d && d.trim());
      const hasMissingDefLine = effectiveJpDefs.some(
        (_, i) => !(cached.defsMm?.[i] || '').trim()
      );

      // 2) Check if any offline 国語辞典 (wiktExamples) are not yet translated!
      const translatedSet = new Set(
        (cached.examples || []).filter((e) => e.jp && e.mm).map((e) => e.jp)
      );
      for (const p of word.parallelSentences || []) {
        if (p.jp && p.mm) translatedSet.add(p.jp);
      }
      const missingWikt = (word.wiktExamples || []).filter((jp) => jp && !translatedSet.has(jp));

      if (hasMissingDefLine || missingWikt.length > 0) {
        setTranslating(true);
        void Promise.all([
          hasMissingDefLine
            ? translateMissingDefsViaServerAi(word.id, effectiveJpDefs)
            : Promise.resolve(null),
          missingWikt.length > 0
            ? translateSentencesViaServerAi(
                word.id,
                missingWikt.map((jp) => ({ jp, tag: '国語辞典' }))
              )
            : Promise.resolve({ items: [] }),
        ])
          .then(([filledDefsMm, sentOut]) => {
            if (cancelled) return;
            const withMm = sentOut.items.filter((f) => f.mm);
            setAiData((prev) => {
              if (!prev) return prev;
              return {
                ...prev,
                defsJp: effectiveJpDefs,
                defsMm: filledDefsMm || prev.defsMm,
                examples:
                  withMm.length > 0
                    ? [...(prev.examples || []), ...withMm]
                    : prev.examples,
              };
            });
          })
          .finally(() => {
            if (!cancelled) setTranslating(false);
          });
      } else {
        setTranslating(false);
      }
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
    setSentenceNotice('');
    try {
      const seen = new Set(allExamples.map((e) => e.jp));
      const more = await loadMoreNativeExamples(word, seen, 10);
      if (more.items.length > 0) {
        setExtraExamples((prev) => [...prev, ...more.items]);
      }
      if (more.error) {
        setSentenceNotice(more.error);
      }
      setHasMoreExamples(more.hasMore && more.items.length > 0);
    } finally {
      setLoadingMore(false);
    }
  };

  const handleRetryMissingExamples = async () => {
    const missing = allExamples.filter((e) => e.jp && !e.mm);
    if (missing.length === 0) return;
    setRetryingSentences(true);
    setSentenceNotice('');
    try {
      const { items, serverError } = await translateSentencesViaServerAi(
        word.id,
        missing.slice(0, 12).map((e) => ({ jp: e.jp, tag: e.tag }))
      );
      if (serverError) setSentenceNotice(serverError);
      const map = new Map(items.filter((x) => x.mm).map((x) => [x.jp, x.mm]));
      if (map.size > 0) {
        setExtraExamples((prev) =>
          prev.map((ex) => (map.has(ex.jp) ? { ...ex, mm: map.get(ex.jp)! } : ex))
        );
        setAiData((prev) => {
          if (!prev) return prev;
          const existing = prev.examples || [];
          const exMap = new Map(existing.map((e) => [e.jp, e]));
          for (const it of items) {
            if (it.mm) exMap.set(it.jp, it);
          }
          return { ...prev, examples: Array.from(exMap.values()) };
        });
      }
    } finally {
      setRetryingSentences(false);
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
    <div className="surface-card rounded-3xl overflow-hidden mb-6 animate-card-in">
      <div className="px-5 sm:px-6 py-3.5 bg-white/50 dark:bg-slate-900/50 border-b border-slate-900/[0.06] dark:border-white/[0.08] flex items-center justify-between gap-2">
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
            <span className="shrink-0 px-2.5 py-0.5 rounded-lg bg-rose-500/12 ring-1 ring-rose-500/25 text-rose-700 dark:text-rose-300 text-[11px] font-extrabold tabular-nums">
              N{word.jlpt}
            </span>
          )}
          {(word.categories || [])
            .filter((c) => c !== 'slang')
            .slice(0, 2)
            .map((cat) => {
              const map: Record<string, string> = {
                onomatopoeia: '擬音・擬態語',
                kotowaza: 'ことわざ',
                yoji: '四字熟語',
                idiom: '慣用句',
                net_slang: 'ネットスラング',
                street_slang: '俗語',
                manga_slang: '漫画スラング',
                colloquial: '口語',
              };
              if (!map[cat]) return null;
              return (
                <span
                  key={cat}
                  className="shrink-0 px-2 py-0.5 rounded-lg bg-violet-500/10 ring-1 ring-violet-500/25 text-violet-700 dark:text-violet-300 text-[11px] font-bold font-jp"
                >
                  {map[cat]}
                </span>
              );
            })}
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
            <div className="absolute right-0 top-12 w-56 rounded-2xl modal-glass p-1.5 z-30 animate-pop-in">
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

      <div className="grid grid-flow-col auto-cols-fr border-b border-slate-900/[0.06] dark:border-white/[0.08] bg-slate-900/[0.02] dark:bg-white/[0.02] tabular-nums">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`py-3.5 px-2 text-center border-b-2 cursor-pointer ${
              activeTab === t.id
                ? 'border-rose-500 text-slate-900 dark:text-slate-50 font-extrabold bg-white/80 dark:bg-slate-900/70 shadow-[inset_0_1px_0_rgba(255,255,255,0.6)]'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 font-semibold'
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
          translating={translating || retryingSentences}
          loadingMore={loadingMore}
          hasMore={hasMoreExamples}
          ttsSpeed={settings.ttsSpeed}
          notice={sentenceNotice}
          onRetryMissing={() => void handleRetryMissingExamples()}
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
