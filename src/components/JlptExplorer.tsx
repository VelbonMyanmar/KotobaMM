import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, GraduationCap, Play, Search } from 'lucide-react';
import { batchTranslateKanjiDirectMm, batchTranslateWordsDirectMm } from '../lib/aiTranslate';
import { fetchJlptItems } from '../lib/api';
import { getCachedDirectMm } from '../lib/jpNativeSources';
import { kanaToMyanmarPhonetic } from '../lib/kana';
import type { AppSettings, KanjiDetail, WordSummary } from '../types';

interface JlptExplorerProps {
  settings: AppSettings;
  onSelectWord: (word: WordSummary) => void;
  onInspectKanji: (literal: string) => void;
  onStartFlashcards: (words: WordSummary[], title: string) => void;
}

export const JlptExplorer: React.FC<JlptExplorerProps> = ({
  settings,
  onSelectWord,
  onInspectKanji,
  onStartFlashcards,
}) => {
  const [level, setLevel] = useState<number>(5);
  const [mode, setMode] = useState<'words' | 'kanji'>('words');
  const [offset, setOffset] = useState<number>(0);
  const [filter, setFilter] = useState<string>('');
  const [total, setTotal] = useState<number>(0);
  // Strictly separate typed arrays so switching tabs NEVER mismatches WordSummary vs KanjiDetail!
  const [wordItems, setWordItems] = useState<WordSummary[]>([]);
  const [kanjiItems, setKanjiItems] = useState<KanjiDetail[]>([]);
  const [directWordMm, setDirectWordMm] = useState<Record<string, string>>({});
  const [directKanjiMm, setDirectKanjiMm] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void fetchJlptItems(level, mode, offset, mode === 'words' ? filter : '')
      .then((res) => {
        if (cancelled) return;
        setTotal(res.total || 0);
        if (mode === 'words') {
          const wList = (res.items as WordSummary[]) || [];
          setWordItems(wList);
          void batchTranslateWordsDirectMm(wList.slice(0, 24)).then((m) => {
            if (!cancelled) setDirectWordMm((prev) => ({ ...prev, ...m }));
          });
        } else {
          const kList = (res.items as KanjiDetail[]) || [];
          setKanjiItems(kList);
          void batchTranslateKanjiDirectMm(kList.slice(0, 24)).then((m) => {
            if (!cancelled) setDirectKanjiMm((prev) => ({ ...prev, ...m }));
          });
        }
      })
      .catch(() => {
        if (cancelled) return;
        setTotal(0);
        if (mode === 'words') setWordItems([]);
        else setKanjiItems([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [level, mode, offset, filter]);

  const handleSelectLevel = (lvl: number) => {
    if (lvl === level) return;
    setLoading(true);
    setOffset(0);
    setLevel(lvl);
  };

  const handleSelectMode = (nextMode: 'words' | 'kanji') => {
    if (nextMode === mode) return;
    setLoading(true);
    setOffset(0);
    setMode(nextMode);
  };

  const pageSize = 48;

  return (
    <div className="space-y-6 pb-12 tabular-nums animate-card-in">
      {/* Level Header */}
      <div className="surface-card rounded-3xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2 font-mm">
              <GraduationCap className="w-5 h-5 text-rose-600" />
              JLPT N5 – N1 အဆင့်အလိုက် လေ့လာရန်စာရင်း
            </h2>
            <p className="text-xs text-slate-500 font-mm">
              JLPT N{level} တွင် စုစုပေါင်း {mode === 'words' ? 'စကားလုံး' : 'ခန်းဂျိ'} ({total.toLocaleString()}) ခု ပါဝင်ပါသည်
            </p>
          </div>

          {mode === 'words' && wordItems.length > 0 && (
            <button
              type="button"
              onClick={() =>
                onStartFlashcards(wordItems, `JLPT N${level} ဝေါဟာရ လေ့ကျင့်ခန်း`)
              }
              className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-b from-rose-500 to-rose-600 hover:from-rose-600 hover:to-rose-700 text-white px-4 py-2.5 text-xs font-extrabold btn-elevated cursor-pointer font-mm"
            >
              <Play className="w-3.5 h-3.5" />
              ဤစာမျက်နှာဖြင့် Flashcard လေ့ကျင့်မည်
            </button>
          )}
        </div>

        {/* N5..N1 Pills & Words/Kanji Switch */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            {[5, 4, 3, 2, 1].map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => handleSelectLevel(lvl)}
                className={`px-4 py-2 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                  level === lvl
                    ? 'bg-rose-600 text-white shadow-xs'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                }`}
              >
                N{lvl}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
              <button
                type="button"
                onClick={() => handleSelectMode('words')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer font-mm ${
                  mode === 'words'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-500'
                }`}
              >
                ဝေါဟာရ (Words)
              </button>
              <button
                type="button"
                onClick={() => handleSelectMode('kanji')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer font-mm ${
                  mode === 'kanji'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-500'
                }`}
              >
                ခန်းဂျိ (Kanji)
              </button>
            </div>

            {mode === 'words' && (
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={filter}
                  onChange={(e) => {
                    setOffset(0);
                    setFilter(e.target.value);
                  }}
                  placeholder="N အဆင့်အတွင်း ရှာရန်..."
                  className="rounded-xl bg-slate-100 dark:bg-slate-800 pl-8 pr-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500 font-mm w-44 sm:w-56"
                />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Grid Content */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((idx) => (
            <div key={idx} className="surface-card rounded-2xl p-4 space-y-3">
              <div className="flex justify-between">
                <div className="h-6 w-24 rounded-lg skeleton-shimmer" />
                <div className="h-4 w-14 rounded-md skeleton-shimmer" />
              </div>
              <div className="h-4 w-4/5 rounded-md skeleton-shimmer" />
            </div>
          ))}
        </div>
      ) : mode === 'words' ? (
        wordItems.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-400 font-mm">
            စကားလုံး မတွေ့ပါ။
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {wordItems.map((w) => (
              <button
                key={w.id}
                type="button"
                onClick={() => onSelectWord(w)}
                className="surface-card surface-interactive rounded-2xl p-4 text-left cursor-pointer flex flex-col justify-between gap-2.5"
              >
                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xl font-bold font-jp text-slate-900 dark:text-white">
                      {w.kanji}
                    </span>
                    <span className="text-xs font-jp text-slate-500">{w.kana}</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-[11px] text-slate-400 mt-0.5">
                    {settings.showRomaji && <span>{w.romaji}</span>}
                    {settings.showMmPhonetic && w.kana && (
                      <span className="text-rose-600 dark:text-rose-400 font-mm">
                        • {kanaToMyanmarPhonetic(w.kana)}
                      </span>
                    )}
                  </div>
                </div>
                <div className="pt-1 border-t border-slate-100 dark:border-slate-800/80 space-y-0.5">
                  {(w.summaryMm || directWordMm[w.kanji] || getCachedDirectMm(w.kanji)) && (
                    <div className="text-sm font-semibold text-slate-800 dark:text-slate-100 font-mm line-clamp-1">
                      {w.summaryMm || directWordMm[w.kanji] || getCachedDirectMm(w.kanji)}
                    </div>
                  )}
                  {w.defJp && (
                    <div className="text-xs font-jp text-slate-500 line-clamp-1">{w.defJp}</div>
                  )}
                </div>
              </button>
            ))}
          </div>
        )
      ) : kanjiItems.length === 0 ? (
        <div className="py-12 text-center text-sm text-slate-400 font-mm">
          ဤအဆင့်အတွက် ခန်းဂျိစာရင်း မတွေ့ပါ။
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-4">
          {kanjiItems.map((k) => (
            <button
              key={k.literal}
              type="button"
              onClick={() => onInspectKanji(k.literal)}
              className="surface-card surface-interactive rounded-2xl p-4 text-center cursor-pointer space-y-2"
            >
              <div className="text-4xl font-jp font-bold text-slate-900 dark:text-white">
                {k.literal}
              </div>
              <div className="text-[11px] text-slate-400 font-mm">
                {k.strokeCount ?? 0} ချက်
              </div>
              <div className="text-xs font-semibold text-rose-700 dark:text-rose-300 font-mm truncate">
                {directKanjiMm[k.literal] ||
                  k.meaningsMm?.[0] ||
                  getCachedDirectMm(`kanji:${k.literal}`) ||
                  k.kunyomi?.[0] ||
                  k.onyomi?.[0] ||
                  ''}
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Pagination */}
      {total > pageSize && (
        <div className="flex items-center justify-center gap-3 pt-2">
          <button
            type="button"
            disabled={offset === 0}
            onClick={() => setOffset((o) => Math.max(0, o - pageSize))}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-bold disabled:opacity-40 cursor-pointer font-mm"
          >
            <ChevronLeft className="w-4 h-4" /> ရှေ့သို့
          </button>
          <span className="text-xs font-semibold text-slate-500">
            {offset + 1} – {Math.min(offset + pageSize, total)} / {total.toLocaleString()}
          </span>
          <button
            type="button"
            disabled={offset + pageSize >= total}
            onClick={() => setOffset((o) => o + pageSize)}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-bold disabled:opacity-40 cursor-pointer font-mm"
          >
            နောက်သို့ <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
};
