import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Flame,
  Play,
  Quote,
  Search,
  SearchX,
  Volume2,
  X,
} from 'lucide-react';
import {
  fetchCategorySummary,
  fetchCategoryWords,
  fetchGrammarPoints,
  fetchWordDetail,
} from '../lib/api';
import { speakJapanese } from '../lib/furigana';
import { kanaToMyanmarPhonetic } from '../lib/kana';
import type {
  AppSettings,
  BookmarkItem,
  GrammarPoint,
  LexiconCategorySummary,
  WordDetail,
  WordSummary,
} from '../types';
import { GrammarDetailView } from './GrammarDetailView';
import { WordDetailView } from './WordDetailView';

export type LexiconTab = 'grammar' | 'onomatopoeia' | 'slang' | 'kotowaza';

interface SpecialLexiconExplorerProps {
  settings: AppSettings;
  bookmarks: BookmarkItem[];
  folders: string[];
  onToggleBookmark: (word: WordSummary, folder: string) => void;
  onInspectKanji: (literal: string) => void;
  onQuickSearch: (query: string) => void;
  onStartFlashcards: (words: WordSummary[], title: string) => void;
}

const CAT_BADGE_LABELS: Record<string, { label: string; cls: string }> = {
  onomatopoeia: {
    label: '擬音・擬態語',
    cls: 'bg-amber-500/12 text-amber-700 dark:text-amber-300 ring-amber-500/25',
  },
  kotowaza: {
    label: 'ことわざ',
    cls: 'bg-rose-500/12 text-rose-700 dark:text-rose-300 ring-rose-500/25',
  },
  yoji: {
    label: '四字熟語',
    cls: 'bg-violet-500/12 text-violet-700 dark:text-violet-300 ring-violet-500/25',
  },
  idiom: {
    label: '慣用句',
    cls: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 ring-emerald-500/25',
  },
  net_slang: {
    label: 'ネットスラング',
    cls: 'bg-sky-500/12 text-sky-700 dark:text-sky-300 ring-sky-500/25',
  },
  street_slang: {
    label: '俗語',
    cls: 'bg-fuchsia-500/12 text-fuchsia-700 dark:text-fuchsia-300 ring-fuchsia-500/25',
  },
  manga_slang: {
    label: '漫画語',
    cls: 'bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 ring-indigo-500/25',
  },
  colloquial: {
    label: '口語',
    cls: 'bg-slate-500/12 text-slate-700 dark:text-slate-300 ring-slate-500/25',
  },
};

export const SpecialLexiconExplorer: React.FC<SpecialLexiconExplorerProps> = ({
  settings,
  bookmarks,
  folders,
  onToggleBookmark,
  onInspectKanji,
  onQuickSearch,
  onStartFlashcards,
}) => {
  const [tab, setTab] = useState<LexiconTab>('grammar');
  const [summary, setSummary] = useState<LexiconCategorySummary | null>(null);

  const [grammarLevel, setGrammarLevel] = useState<number>(0);
  const [subFilter, setSubFilter] = useState<string>('all');
  const [query, setQuery] = useState<string>('');
  const [offset, setOffset] = useState<number>(0);

  const [loading, setLoading] = useState<boolean>(true);
  const [total, setTotal] = useState<number>(0);
  const [grammarItems, setGrammarItems] = useState<GrammarPoint[]>([]);
  const [wordItems, setWordItems] = useState<WordSummary[]>([]);

  // Inline Right-Pane Master-Detail Selection (identical to Dictionary view — NO modal popup!)
  const [selectedGrammar, setSelectedGrammar] = useState<GrammarPoint | null>(null);
  const [selectedWordDetail, setSelectedWordDetail] = useState<WordDetail | null>(null);
  const [loadingWordDetail, setLoadingWordDetail] = useState<boolean>(false);
  const [mobileShowDetail, setMobileShowDetail] = useState<boolean>(false);

  useEffect(() => {
    void fetchCategorySummary().then((s) => {
      if (s) setSummary(s);
    });
  }, []);

  const loadRightPaneWord = async (w: WordSummary, openMobile: boolean) => {
    if (openMobile) setMobileShowDetail(true);
    setLoadingWordDetail(true);
    try {
      const det = await fetchWordDetail(w.id);
      if (det) setSelectedWordDetail(det);
    } finally {
      setLoadingWordDetail(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    const timer = setTimeout(() => {
      if (tab === 'grammar') {
        void fetchGrammarPoints(grammarLevel, offset, query)
          .then((res) => {
            if (cancelled) return;
            const list = res.items || [];
            setTotal(res.total || 0);
            setGrammarItems(list);
            if (list.length > 0) {
              setSelectedGrammar((prev) =>
                prev && list.some((g) => g.id === prev.id) ? prev : list[0]
              );
            } else {
              setSelectedGrammar(null);
            }
          })
          .finally(() => {
            if (!cancelled) setLoading(false);
          });
      } else {
        void fetchCategoryWords(tab, subFilter, offset, query)
          .then((res) => {
            if (cancelled) return;
            const list = res.items || [];
            setTotal(res.total || 0);
            setWordItems(list);
            if (list.length > 0) {
              void loadRightPaneWord(list[0], false);
            } else {
              setSelectedWordDetail(null);
            }
          })
          .finally(() => {
            if (!cancelled) setLoading(false);
          });
      }
    }, 100);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [tab, grammarLevel, subFilter, offset, query]);

  const switchTab = (next: LexiconTab) => {
    setTab(next);
    setSubFilter('all');
    setOffset(0);
    setMobileShowDetail(false);
  };

  const tabMeta: Array<{
    id: LexiconTab;
    label: string;
    count: number;
    icon: React.ReactNode;
  }> = [
    {
      id: 'grammar',
      label: 'သဒ္ဒါ (文法)',
      count: summary?.grammarTotal || 0,
      icon: <BookOpen className="w-3.5 h-3.5" />,
    },
    {
      id: 'onomatopoeia',
      label: 'မြည်သံစွဲ (擬音語)',
      count: summary?.onomatopoeiaTotal || 0,
      icon: <Volume2 className="w-3.5 h-3.5" />,
    },
    {
      id: 'slang',
      label: 'ဗန်းစကား (スラング)',
      count: summary?.slangAllTotal || 0,
      icon: <Flame className="w-3.5 h-3.5" />,
    },
    {
      id: 'kotowaza',
      label: 'စကားပုံ (ことわざ)',
      count: summary?.kotowazaAllTotal || 0,
      icon: <Quote className="w-3.5 h-3.5" />,
    },
  ];

  const currentTabTitle =
    tab === 'grammar'
      ? 'JLPT သဒ္ဒါ (文法)'
      : tab === 'onomatopoeia'
      ? 'မြည်သံစွဲ (擬音・擬態語)'
      : tab === 'slang'
      ? 'ဗန်းစကား (スラング)'
      : 'စကားပုံ (ことわざ)';

  return (
    <div className="space-y-5 animate-card-in tabular-nums">
      {/* Compact Top Filter & Omnibox Bar */}
      <div className="surface-card rounded-3xl p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* 4 Segmented Pill Tabs */}
          <div className="flex flex-wrap items-center gap-1.5">
            {tabMeta.map((tm) => {
              const active = tab === tm.id;
              return (
                <button
                  key={tm.id}
                  type="button"
                  onClick={() => switchTab(tm.id)}
                  className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-extrabold cursor-pointer active:scale-[0.98] font-mm ${
                    active
                      ? 'bg-gradient-to-b from-rose-500 to-rose-600 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.3),0_4px_14px_-3px_rgba(225,29,72,0.45)]'
                      : 'bg-slate-900/[0.04] dark:bg-white/[0.06] text-slate-700 dark:text-slate-200 hover:bg-slate-900/[0.08]'
                  }`}
                >
                  {tm.icon}
                  <span>{tm.label}</span>
                  {tm.count > 0 && (
                    <span
                      className={`px-1.5 py-0.2 rounded-md text-[10px] ${
                        active
                          ? 'bg-white/20 text-white'
                          : 'bg-slate-900/[0.06] dark:bg-white/[0.1] text-slate-500 dark:text-slate-300'
                      }`}
                    >
                      {tm.count.toLocaleString()}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {tab !== 'grammar' && wordItems.length > 0 && (
            <button
              type="button"
              onClick={() => onStartFlashcards(wordItems, currentTabTitle)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 px-3.5 py-2 text-xs font-bold cursor-pointer active:scale-[0.98] font-mm"
            >
              <Play className="w-3 h-3 fill-current" />
              Flashcard လေ့ကျင့်မည် ({wordItems.length})
            </button>
          )}
        </div>

        {/* Level / Sub-category Filter Pills + Search Input */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {tab === 'grammar' &&
              [
                { lvl: 0, label: 'အားလုံး' },
                { lvl: 5, label: 'N5' },
                { lvl: 4, label: 'N4' },
                { lvl: 3, label: 'N3' },
                { lvl: 2, label: 'N2' },
                { lvl: 1, label: 'N1' },
              ].map((b) => {
                const cnt =
                  b.lvl === 0
                    ? summary?.grammarTotal
                    : summary?.grammarByLevel?.[String(b.lvl)];
                const active = grammarLevel === b.lvl;
                return (
                  <button
                    key={b.lvl}
                    type="button"
                    onClick={() => {
                      setGrammarLevel(b.lvl);
                      setOffset(0);
                      setMobileShowDetail(false);
                    }}
                    className={`px-3 py-1 rounded-xl text-xs font-bold cursor-pointer font-mm ${
                      active
                        ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950 shadow-2xs'
                        : 'bg-slate-900/[0.04] dark:bg-white/[0.06] text-slate-600 dark:text-slate-300 hover:bg-slate-900/[0.08]'
                    }`}
                  >
                    {b.label} {cnt ? `(${cnt})` : ''}
                  </button>
                );
              })}

            {tab === 'kotowaza' &&
              [
                { id: 'all', label: 'အားလုံး', cnt: summary?.kotowazaAllTotal },
                { id: 'kotowaza', label: 'ことわざ', cnt: summary?.kotowazaSub.kotowaza },
                { id: 'yoji', label: '四字熟語', cnt: summary?.kotowazaSub.yoji },
                { id: 'idiom', label: '慣用句', cnt: summary?.kotowazaSub.idiom },
              ].map((sf) => (
                <button
                  key={sf.id}
                  type="button"
                  onClick={() => {
                    setSubFilter(sf.id);
                    setOffset(0);
                    setMobileShowDetail(false);
                  }}
                  className={`px-3 py-1 rounded-xl text-xs font-bold cursor-pointer font-mm ${
                    subFilter === sf.id
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950 shadow-2xs'
                      : 'bg-slate-900/[0.04] dark:bg-white/[0.06] text-slate-600 dark:text-slate-300 hover:bg-slate-900/[0.08]'
                  }`}
                >
                  {sf.label} {sf.cnt ? `(${sf.cnt.toLocaleString()})` : ''}
                </button>
              ))}

            {tab === 'slang' &&
              [
                { id: 'all', label: 'အားလုံး', cnt: summary?.slangAllTotal },
                { id: 'net_slang', label: 'ネットスラング', cnt: summary?.slangSub.net_slang },
                { id: 'street_slang', label: '俗語', cnt: summary?.slangSub.street_slang },
                { id: 'manga_slang', label: '漫画語', cnt: summary?.slangSub.manga_slang },
                { id: 'colloquial', label: '口語', cnt: summary?.slangSub.colloquial },
              ].map((sf) => (
                <button
                  key={sf.id}
                  type="button"
                  onClick={() => {
                    setSubFilter(sf.id);
                    setOffset(0);
                    setMobileShowDetail(false);
                  }}
                  className={`px-3 py-1 rounded-xl text-xs font-bold cursor-pointer font-mm ${
                    subFilter === sf.id
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950 shadow-2xs'
                      : 'bg-slate-900/[0.04] dark:bg-white/[0.06] text-slate-600 dark:text-slate-300 hover:bg-slate-900/[0.08]'
                  }`}
                >
                  {sf.label} {sf.cnt ? `(${sf.cnt.toLocaleString()})` : ''}
                </button>
              ))}
          </div>

          <div className="relative w-full sm:w-72 shrink-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setOffset(0);
                setMobileShowDetail(false);
              }}
              placeholder="ဂျပန် သို့မဟုတ် မြန်မာလို ရှာရန်..."
              className="w-full rounded-2xl bg-slate-900/[0.035] dark:bg-white/[0.05] ring-1 ring-slate-900/[0.08] dark:ring-white/[0.1] focus:ring-2 focus:ring-rose-500/50 pl-9 pr-8 py-2 text-xs font-mm focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setOffset(0);
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Split Master-Detail View — 100% Identical to Dictionary Word Search Layout! */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left List Pane (lg:col-span-5) — Identical row style to SearchResultsPane */}
        <div className={`lg:col-span-5 space-y-2.5 ${mobileShowDetail ? 'hidden lg:block' : 'block'}`}>
          {loading ? (
            <div className="space-y-2.5">
              {[0, 1, 2, 3, 4, 5].map((idx) => (
                <div key={idx} className="surface-card rounded-2xl p-4 space-y-2.5">
                  <div className="flex justify-between">
                    <div className="h-6 w-28 rounded-lg skeleton-shimmer" />
                    <div className="h-5 w-12 rounded-md skeleton-shimmer" />
                  </div>
                  <div className="h-4 w-3/4 rounded-md skeleton-shimmer" />
                </div>
              ))}
            </div>
          ) : tab === 'grammar' ? (
            grammarItems.length === 0 ? (
              <div className="surface-card rounded-3xl p-10 text-center space-y-2">
                <SearchX className="w-7 h-7 text-rose-500 mx-auto" />
                <div className="text-sm font-bold font-mm">သဒ္ဒါပုံစံ မတွေ့ပါ</div>
              </div>
            ) : (
              grammarItems.map((gp) => {
                const isSelected = selectedGrammar?.id === gp.id;
                const cleanSpeak =
                  gp.pattern
                    .replace(/[〜～（）()／/]/g, ' ')
                    .trim()
                    .split(/\s+/)[0] || gp.pattern;
                return (
                  <div
                    key={gp.id}
                    onClick={() => {
                      setSelectedGrammar(gp);
                      setMobileShowDetail(true);
                    }}
                    className={`rounded-2xl p-4 cursor-pointer animate-card-in ${
                      isSelected
                        ? 'bg-gradient-to-br from-sky-500/[0.11] via-white/95 to-rose-500/[0.06] dark:from-sky-500/[0.18] dark:via-slate-900/90 dark:to-rose-500/[0.1] ring-2 ring-sky-500/70 shadow-[inset_0_1px_0_rgba(255,255,255,0.8),0_12px_28px_-10px_rgba(14,165,233,0.22)]'
                        : 'surface-card surface-interactive'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-baseline gap-2">
                          <span className="text-lg sm:text-xl font-bold font-jp text-slate-900 dark:text-slate-50 tracking-tight">
                            {gp.pattern}
                          </span>
                          {gp.kana && (
                            <span className="text-xs font-jp text-slate-500 dark:text-slate-400">
                              {gp.kana}
                            </span>
                          )}
                        </div>
                        {gp.formationJp && (
                          <div className="text-[11px] font-jp text-slate-500 dark:text-slate-400 truncate mt-0.5">
                            接続: {gp.formationJp}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="px-2 py-0.5 rounded-lg bg-rose-500/12 ring-1 ring-rose-500/25 text-rose-700 dark:text-rose-300 text-[10px] font-extrabold">
                          N{gp.jlpt}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            speakJapanese(cleanSpeak, settings.ttsSpeed);
                          }}
                          className="p-1.5 rounded-xl hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.08] text-slate-400 hover:text-rose-500 cursor-pointer"
                          title="အသံထွက်"
                        >
                          <Volume2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {gp.meaningMm && (
                      <div className="text-sm font-semibold text-slate-800 dark:text-slate-100 font-mm line-clamp-1 mt-1.5">
                        {gp.meaningMm}
                      </div>
                    )}
                  </div>
                );
              })
            )
          ) : wordItems.length === 0 ? (
            <div className="surface-card rounded-3xl p-10 text-center space-y-2">
              <SearchX className="w-7 h-7 text-rose-500 mx-auto" />
              <div className="text-sm font-bold font-mm">စကားလုံး မတွေ့ပါ</div>
            </div>
          ) : (
            wordItems.map((w) => {
              const isSelected = selectedWordDetail?.id === w.id;
              const badge = (w.categories || []).find(
                (c) => c !== 'slang' && CAT_BADGE_LABELS[c]
              );
              return (
                <div
                  key={w.id}
                  onClick={() => void loadRightPaneWord(w, true)}
                  className={`rounded-2xl p-4 cursor-pointer animate-card-in ${
                    isSelected
                      ? 'bg-gradient-to-br from-sky-500/[0.11] via-white/95 to-rose-500/[0.06] dark:from-sky-500/[0.18] dark:via-slate-900/90 dark:to-rose-500/[0.1] ring-2 ring-sky-500/70 shadow-[inset_0_1px_0_rgba(255,255,255,0.8),0_12px_28px_-10px_rgba(14,165,233,0.22)]'
                      : 'surface-card surface-interactive'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-baseline gap-2">
                        <span className="text-xl font-bold font-jp text-slate-900 dark:text-slate-50 tracking-tight">
                          {w.kanji}
                        </span>
                        {w.kana && w.kana !== w.kanji && (
                          <span className="text-sm font-jp text-slate-500 dark:text-slate-400">
                            {w.kana}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {settings.showRomaji && w.romaji && <span>{w.romaji}</span>}
                        {settings.showMmPhonetic && w.kana && (
                          <span className="text-rose-600 dark:text-rose-400 font-mm">
                            • {kanaToMyanmarPhonetic(w.kana)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {w.jlpt && (
                        <span className="px-2 py-0.5 rounded-lg bg-rose-500/12 ring-1 ring-rose-500/25 text-rose-700 dark:text-rose-300 text-[10px] font-extrabold">
                          N{w.jlpt}
                        </span>
                      )}
                      {badge && (
                        <span
                          className={`px-2 py-0.5 rounded-lg text-[10px] font-bold font-jp ring-1 ${CAT_BADGE_LABELS[badge].cls}`}
                        >
                          {CAT_BADGE_LABELS[badge].label}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          speakJapanese(w.kana || w.kanji, settings.ttsSpeed);
                        }}
                        className="p-1.5 rounded-xl hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.08] text-slate-400 hover:text-rose-500 cursor-pointer"
                        title="အသံထွက်"
                      >
                        <Volume2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {(w.summaryMm || w.defJp) && (
                    <div className="text-sm font-semibold text-slate-800 dark:text-slate-100 font-mm line-clamp-1 mt-1.5">
                      {w.summaryMm || w.defJp}
                    </div>
                  )}
                </div>
              );
            })
          )}

          {/* Left-Pane Pagination */}
          {total > 48 && (
            <div className="flex items-center justify-between surface-card rounded-2xl px-3.5 py-2.5">
              <button
                type="button"
                disabled={offset === 0}
                onClick={() => setOffset(Math.max(0, offset - 48))}
                className="inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold bg-slate-900/[0.04] dark:bg-white/[0.06] disabled:opacity-35 cursor-pointer font-mm"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                ရှေ့သို့
              </button>
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300 font-mm">
                {offset + 1}–{Math.min(total, offset + 48)} / {total.toLocaleString()}
              </span>
              <button
                type="button"
                disabled={offset + 48 >= total}
                onClick={() => setOffset(offset + 48)}
                className="inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold bg-slate-900/[0.04] dark:bg-white/[0.06] disabled:opacity-35 cursor-pointer font-mm"
              >
                နောက်သို့
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Right Detail Pane (lg:col-span-7) — Sticky Inline WordDetailView / GrammarDetailView */}
        <div
          className={`lg:col-span-7 lg:sticky lg:top-20 ${
            mobileShowDetail ? 'block' : 'hidden lg:block'
          }`}
        >
          {tab === 'grammar' ? (
            selectedGrammar ? (
              <GrammarDetailView
                grammar={selectedGrammar}
                settings={settings}
                onInspectKanji={onInspectKanji}
                onQuickSearch={onQuickSearch}
                onBackMobile={() => setMobileShowDetail(false)}
                onUpdatedGrammar={(updated) => {
                  setSelectedGrammar(updated);
                  setGrammarItems((prev) =>
                    prev.map((x) => (x.id === updated.id ? updated : x))
                  );
                }}
              />
            ) : null
          ) : loadingWordDetail ? (
            <div className="surface-card rounded-3xl p-8 space-y-6">
              <div className="flex items-center justify-between">
                <div className="h-10 w-40 rounded-xl skeleton-shimmer" />
                <div className="flex gap-2">
                  <div className="h-9 w-9 rounded-full skeleton-shimmer" />
                  <div className="h-9 w-9 rounded-full skeleton-shimmer" />
                </div>
              </div>
              <div className="h-10 w-full rounded-xl skeleton-shimmer" />
              <div className="space-y-3">
                <div className="h-5 w-2/3 rounded-lg skeleton-shimmer" />
                <div className="h-5 w-5/6 rounded-lg skeleton-shimmer" />
                <div className="h-5 w-1/2 rounded-lg skeleton-shimmer" />
              </div>
            </div>
          ) : selectedWordDetail ? (
            <WordDetailView
              word={selectedWordDetail}
              settings={settings}
              bookmarks={bookmarks}
              folders={folders}
              onToggleBookmark={onToggleBookmark}
              onInspectKanji={onInspectKanji}
              onQuickSearch={onQuickSearch}
              onBackMobile={() => setMobileShowDetail(false)}
              onAdminUpdatedWord={(wordId, summaryMm, aiEnriched) => {
                setSelectedWordDetail((prev) =>
                  prev && prev.id === wordId ? { ...prev, summaryMm, aiEnriched } : prev
                );
                setWordItems((prev) =>
                  prev.map((w) => (w.id === wordId ? { ...w, summaryMm } : w))
                );
              }}
            />
          ) : null}
        </div>
      </div>
    </div>
  );
};
