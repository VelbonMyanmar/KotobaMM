import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Clock,
  History,
  SearchX,
  Smartphone,
  Sparkles,
  Trash2,
  Volume2,
  WifiOff,
} from 'lucide-react';
import { batchTranslateKanjiDirectMm, batchTranslateWordsDirectMm } from '../lib/aiTranslate';
import type { DbStats } from '../lib/api';
import { speakJapanese } from '../lib/furigana';
import { getCachedDirectMm } from '../lib/jpNativeSources';
import { kanaToMyanmarPhonetic } from '../lib/kana';
import type { AppSettings, SearchResponse, WordSummary } from '../types';

interface SearchResultsPaneProps {
  query: string;
  searching: boolean;
  searchRes: SearchResponse | null;
  selectedWordId?: number;
  settings: AppSettings;
  stats: DbStats | null;
  history: WordSummary[];
  onSelectWord: (w: WordSummary, recordHistory?: boolean) => void;
  onInspectKanji: (literal: string) => void;
  onClearHistory: () => void;
  onOpenDownload: () => void;
}

export const SearchResultsPane: React.FC<SearchResultsPaneProps> = ({
  query,
  searching,
  searchRes,
  selectedWordId,
  settings,
  stats,
  history,
  onSelectWord,
  onInspectKanji,
  onClearHistory,
  onOpenDownload,
}) => {
  const [directWordMm, setDirectWordMm] = useState<Record<string, string>>({});
  const [directKanjiMm, setDirectKanjiMm] = useState<Record<string, string>>({});

  useEffect(() => {
    let cancelled = false;
    if (!searchRes) return;
    if (searchRes.words.length > 0) {
      void batchTranslateWordsDirectMm(searchRes.words.slice(0, 24)).then((m) => {
        if (!cancelled) setDirectWordMm((prev) => ({ ...prev, ...m }));
      });
    }
    if (searchRes.kanjiMatches.length > 0) {
      void batchTranslateKanjiDirectMm(searchRes.kanjiMatches).then((m) => {
        if (!cancelled) setDirectKanjiMm((prev) => ({ ...prev, ...m }));
      });
    }
    return () => {
      cancelled = true;
    };
  }, [searchRes]);

  if (query.trim()) {
    return (
      <div className="space-y-4">
        {searchRes?.offlineFallback && (
          <div className="rounded-2xl bg-amber-500/10 ring-1 ring-amber-500/25 backdrop-blur-md px-4 py-2.5 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2 font-mm animate-card-in">
            <WifiOff className="w-4 h-4 shrink-0" />
            Offline ဒေတာထဲမှ ရှာဖွေပြသနေပါသည်။
          </div>
        )}

        {(searchRes?.convertedKana ||
          (searchRes?.translatedJpTerms && searchRes.translatedJpTerms.length > 0) ||
          (searchRes?.deinflectedTerms && searchRes.deinflectedTerms.length > 0)) && (
          <div className="rounded-2xl bg-indigo-500/[0.08] dark:bg-indigo-500/[0.12] ring-1 ring-indigo-500/20 backdrop-blur-md px-4 py-2.5 text-xs space-y-1 animate-card-in">
            {searchRes.translatedJpTerms && searchRes.translatedJpTerms.length > 0 && (
              <div className="text-indigo-900 dark:text-indigo-200 font-mm">
                မြန်မာ → ဂျပန် တိုက်ရိုက်ရှာဖွေမှု:{' '}
                <span className="font-bold font-jp">
                  {searchRes.translatedJpTerms.slice(0, 4).join('・')}
                </span>
              </div>
            )}
            {searchRes.convertedKana && (
              <div className="text-indigo-900 dark:text-indigo-200 font-mm">
                Romaji ဖလှယ်မှု: <span className="font-bold font-jp">{searchRes.convertedKana}</span>
              </div>
            )}
            {searchRes.deinflectedTerms?.slice(0, 2).map((d, idx) => (
              <div key={idx} className="text-indigo-800 dark:text-indigo-300 font-mm">
                မူရင်းစာလုံး: <span className="font-bold font-jp">{d.term}</span> (
                {d.reasonsMm.join(' ＋ ')})
              </div>
            ))}
          </div>
        )}

        {searchRes && searchRes.kanjiMatches.length > 0 && (
          <div className="surface-card rounded-3xl p-4 space-y-2.5 animate-card-in">
            <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 font-mm flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-rose-500" />
              တွေ့ရှိသော ခန်းဂျိ (စုတ်ချက်ကြည့်ရန် နှိပ်ပါ)
            </div>
            <div className="flex flex-wrap gap-2">
              {searchRes.kanjiMatches.map((km) => (
                <button
                  key={km.literal}
                  type="button"
                  onClick={() => onInspectKanji(km.literal)}
                  className="flex items-center gap-2.5 rounded-2xl bg-slate-900/[0.03] dark:bg-white/[0.05] ring-1 ring-slate-900/[0.06] dark:ring-white/[0.08] hover:ring-rose-500/50 hover:-translate-y-[1px] px-3.5 py-2 cursor-pointer text-left tabular-nums"
                >
                  <span className="text-2xl font-jp font-bold text-rose-600 dark:text-rose-400">
                    {km.literal}
                  </span>
                  <div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mm">
                      {km.strokeCount} ချက် {km.jlpt ? `• N${km.jlpt}` : ''}
                    </div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 font-mm max-w-[128px] truncate">
                      {directKanjiMm[km.literal] ||
                        km.meaningsMm[0] ||
                        getCachedDirectMm(`kanji:${km.literal}`) ||
                        km.kunyomi[0] ||
                        km.onyomi[0] ||
                        ''}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="space-y-2.5">
          {searching && !searchRes ? (
            <div className="space-y-2.5">
              {[0, 1, 2, 3, 4].map((idx) => (
                <div key={idx} className="surface-card rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="h-6 w-24 rounded-lg skeleton-shimmer" />
                      <div className="h-4 w-16 rounded-md skeleton-shimmer" />
                    </div>
                    <div className="h-5 w-10 rounded-md skeleton-shimmer" />
                  </div>
                  <div className="h-4 w-3/4 rounded-md skeleton-shimmer" />
                </div>
              ))}
            </div>
          ) : searchRes && searchRes.words.length === 0 ? (
            <div className="surface-card rounded-3xl p-10 text-center space-y-3 animate-card-in">
              <div className="w-12 h-12 rounded-2xl bg-rose-500/10 ring-1 ring-rose-500/20 text-rose-500 flex items-center justify-center mx-auto">
                <SearchX className="w-6 h-6" />
              </div>
              <div className="text-sm font-bold text-slate-900 dark:text-slate-100 font-mm">
                「{query}」နှင့် ကိုက်ညီသော စာလုံးမတွေ့ပါ
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-mm">
                စာလုံးပေါင်း ပြန်စစ်ကြည့်ပါ သို့မဟုတ် ခန်းဂျိအစိတ်အပိုင်း (部首) ခလုတ်ဖြင့် ရှာဖွေကြည့်ပါ။
              </p>
            </div>
          ) : (
            searchRes?.words.map((w) => {
              const isSelected = selectedWordId === w.id;
              return (
                <div
                  key={w.id}
                  onClick={() => onSelectWord(w)}
                  className={`rounded-2xl p-4 cursor-pointer animate-card-in ${
                    isSelected
                      ? 'bg-gradient-to-br from-sky-500/[0.11] via-white/95 to-rose-500/[0.06] dark:from-sky-500/[0.18] dark:via-slate-900/90 dark:to-rose-500/[0.1] ring-2 ring-sky-500/70 shadow-[inset_0_1px_0_rgba(255,255,255,0.8),0_12px_28px_-10px_rgba(14,165,233,0.22)]'
                      : 'surface-card surface-interactive'
                  }`}
                >
                  {w.deinflectChain && (
                    <div className="mb-2 inline-flex items-center gap-1 rounded-lg bg-indigo-500/12 ring-1 ring-indigo-500/25 text-indigo-700 dark:text-indigo-300 px-2.5 py-0.5 text-[11px] font-semibold font-mm">
                      {w.deinflectChain.fromSurface} → {w.kanji} (
                      {w.deinflectChain.reasonsMm.join(' + ')})
                    </div>
                  )}

                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-baseline gap-2">
                        <span className="text-xl font-bold font-jp text-slate-900 dark:text-slate-50 tracking-tight">
                          {w.kanji}
                        </span>
                        {w.kana !== w.kanji && (
                          <span className="text-sm font-jp text-slate-500 dark:text-slate-400">
                            {w.kana}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {settings.showRomaji && <span>{w.romaji}</span>}
                        {settings.showMmPhonetic && (
                          <span className="text-rose-600 dark:text-rose-400 font-mm">
                            • {kanaToMyanmarPhonetic(w.kana)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 tabular-nums">
                      {w.jlpt && (
                        <span className="px-2 py-0.5 rounded-lg bg-rose-500/12 ring-1 ring-rose-500/25 text-rose-700 dark:text-rose-300 text-[10px] font-extrabold">
                          N{w.jlpt}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          speakJapanese(w.kana, settings.ttsSpeed);
                        }}
                        className="p-2 rounded-xl text-slate-400 hover:text-sky-600 hover:bg-sky-500/10 cursor-pointer"
                        title="အသံထွက်"
                      >
                        <Volume2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {(w.summaryMm || directWordMm[w.kanji] || getCachedDirectMm(w.kanji) || w.defJp) && (
                    <div className="mt-3 pt-2.5 border-t border-slate-900/[0.05] dark:border-white/[0.06] space-y-0.5">
                      {(w.summaryMm || directWordMm[w.kanji] || getCachedDirectMm(w.kanji)) && (
                        <div className="text-sm font-bold text-slate-900 dark:text-slate-100 font-mm line-clamp-2">
                          {w.summaryMm || directWordMm[w.kanji] || getCachedDirectMm(w.kanji)}
                        </div>
                      )}
                      {w.defJp && (
                        <div className="text-xs font-jp text-slate-500 dark:text-slate-400 line-clamp-1">
                          {w.defJp}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {stats ? (
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-rose-950 text-white p-6 space-y-4 ring-1 ring-white/15 shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_20px_50px_-16px_rgba(15,23,42,0.45)] animate-card-in">
          {/* Ambient radial glow accent */}
          <div className="pointer-events-none absolute -right-12 -top-12 w-48 h-48 rounded-full bg-rose-500/25 blur-3xl" />
          <div className="pointer-events-none absolute -left-10 -bottom-14 w-44 h-44 rounded-full bg-sky-500/15 blur-3xl" />

          <div className="relative flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-extrabold text-rose-300 uppercase tracking-widest">
              <BookOpen className="w-4 h-4 text-rose-400" />
              KotobaMM Database
            </div>
            <button
              type="button"
              onClick={onOpenDownload}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 ring-1 ring-emerald-400/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] text-emerald-200 px-3 py-1.5 text-[11px] font-bold cursor-pointer font-mm"
            >
              <Smartphone className="w-3.5 h-3.5" />
              Android / iOS
            </button>
          </div>
          <div className="relative grid grid-cols-2 gap-3 tabular-nums">
            <div className="rounded-2xl bg-white/[0.06] backdrop-blur-md p-4 ring-1 ring-white/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]">
              <div className="text-2xl font-extrabold tracking-tight">
                {stats.wordCount.toLocaleString()}
              </div>
              <div className="text-[11px] text-slate-300 font-mm mt-0.5">ဂျပန်စကားလုံးများ</div>
            </div>
            <div className="rounded-2xl bg-white/[0.06] backdrop-blur-md p-4 ring-1 ring-white/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]">
              <div className="text-2xl font-extrabold tracking-tight text-rose-300">
                {stats.mmWordCount.toLocaleString()}+
              </div>
              <div className="text-[11px] text-slate-300 font-mm mt-0.5">ဂျပန်–ဂျပန် (国語辞典)</div>
            </div>
          </div>
        </div>
      ) : (
        <div className="surface-card rounded-3xl p-6 space-y-4">
          <div className="h-4 w-36 rounded-md skeleton-shimmer" />
          <div className="grid grid-cols-2 gap-3">
            <div className="h-20 rounded-2xl skeleton-shimmer" />
            <div className="h-20 rounded-2xl skeleton-shimmer" />
          </div>
        </div>
      )}

      {history.length > 0 && (
        <div className="surface-card rounded-3xl p-5 space-y-3 animate-card-in">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2 font-mm">
              <History className="w-4 h-4 text-rose-500" />
              နောက်ဆုံး ကြည့်ရှုခဲ့သော စာလုံးများ
            </span>
            <button
              type="button"
              onClick={onClearHistory}
              className="text-[11px] font-semibold text-slate-500 hover:text-rose-600 inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-rose-500/10 cursor-pointer font-mm"
            >
              <Trash2 className="w-3 h-3" /> ရှင်းမည်
            </button>
          </div>
          <div className="divide-y divide-slate-900/[0.05] dark:divide-white/[0.06]">
            {history.slice(0, 8).map((h) => (
              <button
                key={h.id}
                type="button"
                onClick={() => onSelectWord(h, false)}
                className="w-full py-2.5 flex items-center justify-between text-left hover:bg-slate-900/[0.03] dark:hover:bg-white/[0.04] rounded-xl px-2.5 cursor-pointer"
              >
                <div className="min-w-0 pr-2">
                  <span className="font-bold font-jp text-sm text-slate-900 dark:text-slate-50 mr-2">
                    {h.kanji}
                  </span>
                  <span className="text-xs font-jp text-slate-500 dark:text-slate-400">
                    {h.kana}
                  </span>
                </div>
                <span className="text-xs text-slate-500 dark:text-slate-400 font-mm truncate max-w-[168px]">
                  {h.summaryMm || getCachedDirectMm(h.kanji) || h.defJp || ''}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {stats && stats.featured.length > 0 && (
        <div className="surface-card rounded-3xl p-5 space-y-3 animate-card-in">
          <div className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2 font-mm">
            <Clock className="w-4 h-4 text-rose-500" />
            ယနေ့ လေ့လာရန် ဝေါဟာရများ
          </div>
          <div className="space-y-2">
            {stats.featured.map((fw) => (
              <button
                key={fw.id}
                type="button"
                onClick={() => onSelectWord(fw)}
                className={`w-full rounded-2xl p-3.5 text-left cursor-pointer tabular-nums ${
                  selectedWordId === fw.id
                    ? 'bg-sky-500/10 ring-2 ring-sky-500/60'
                    : 'bg-slate-900/[0.025] dark:bg-white/[0.03] ring-1 ring-slate-900/[0.05] dark:ring-white/[0.07] hover:ring-rose-400/50 hover:-translate-y-[1px]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-base font-bold font-jp text-slate-900 dark:text-slate-50 mr-2">
                      {fw.kanji}
                    </span>
                    <span className="text-xs font-jp text-slate-500 dark:text-slate-400">
                      {fw.kana}
                    </span>
                  </div>
                  {fw.jlpt && (
                    <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-lg bg-rose-500/12 ring-1 ring-rose-500/25 text-rose-700 dark:text-rose-300">
                      N{fw.jlpt}
                    </span>
                  )}
                </div>
                <div className="text-xs font-semibold text-slate-600 dark:text-slate-300 font-mm mt-1">
                  {fw.summaryMm}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
