import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Clock,
  History,
  Smartphone,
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
      <div className="space-y-3">
        {searchRes?.offlineFallback && (
          <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 px-3.5 py-2 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2 font-mm">
            <WifiOff className="w-4 h-4 shrink-0" />
            Offline ဒေတာထဲမှ ရှာဖွေပြသနေပါသည်။
          </div>
        )}

        {(searchRes?.convertedKana ||
          (searchRes?.translatedJpTerms && searchRes.translatedJpTerms.length > 0) ||
          (searchRes?.deinflectedTerms && searchRes.deinflectedTerms.length > 0)) && (
          <div className="rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-900/50 px-3.5 py-2 text-xs space-y-1">
            {searchRes.translatedJpTerms && searchRes.translatedJpTerms.length > 0 && (
              <div className="text-indigo-800 dark:text-indigo-200 font-mm">
                မြန်မာ → ဂျပန် တိုက်ရိုက်ရှာဖွေမှု:{' '}
                <span className="font-bold font-jp">
                  {searchRes.translatedJpTerms.slice(0, 4).join('・')}
                </span>
              </div>
            )}
            {searchRes.convertedKana && (
              <div className="text-indigo-800 dark:text-indigo-200 font-mm">
                Romaji ဖလှယ်မှု: <span className="font-bold font-jp">{searchRes.convertedKana}</span>
              </div>
            )}
            {searchRes.deinflectedTerms?.slice(0, 2).map((d, idx) => (
              <div key={idx} className="text-indigo-700 dark:text-indigo-300 font-mm">
                မူရင်းစာလုံး: <span className="font-bold font-jp">{d.term}</span> (
                {d.reasonsMm.join(' ＋ ')})
              </div>
            ))}
          </div>
        )}

        {searchRes && searchRes.kanjiMatches.length > 0 && (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-2">
            <div className="text-[11px] font-bold text-slate-400 font-mm">
              တွေ့ရှိသော ခန်းဂျိ (စုတ်ချက်ကြည့်ရန် နှိပ်ပါ)
            </div>
            <div className="flex flex-wrap gap-2">
              {searchRes.kanjiMatches.map((km) => (
                <button
                  key={km.literal}
                  type="button"
                  onClick={() => onInspectKanji(km.literal)}
                  className="flex items-center gap-2 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 hover:border-rose-500 px-3 py-1.5 transition cursor-pointer text-left"
                >
                  <span className="text-2xl font-jp font-bold text-rose-600 dark:text-rose-400">
                    {km.literal}
                  </span>
                  <div>
                    <div className="text-[10px] text-slate-400 font-mm">
                      {km.strokeCount} ချက် {km.jlpt ? `• N${km.jlpt}` : ''}
                    </div>
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 font-mm max-w-[120px] truncate">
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

        <div className="space-y-2">
          {searching && !searchRes ? (
            <div className="py-12 text-center text-sm text-slate-400 font-mm">ရှာဖွေနေပါသည်...</div>
          ) : searchRes && searchRes.words.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500 font-mm">
              「{query}」နှင့် ကိုက်ညီသော စာလုံးမတွေ့ပါ။
            </div>
          ) : (
            searchRes?.words.map((w) => {
              const isSelected = selectedWordId === w.id;
              return (
                <div
                  key={w.id}
                  onClick={() => onSelectWord(w)}
                  className={`rounded-2xl border p-3.5 transition cursor-pointer ${
                    isSelected
                      ? 'border-sky-500 bg-sky-50/40 dark:bg-sky-950/20 shadow-xs'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-sky-300'
                  }`}
                >
                  {w.deinflectChain && (
                    <div className="mb-1.5 inline-flex items-center gap-1 rounded-md bg-indigo-100 dark:bg-indigo-950/80 text-indigo-700 dark:text-indigo-300 px-2 py-0.5 text-[11px] font-semibold font-mm">
                      {w.deinflectChain.fromSurface} → {w.kanji} (
                      {w.deinflectChain.reasonsMm.join(' + ')})
                    </div>
                  )}

                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-baseline gap-2">
                        <span className="text-xl font-bold font-jp text-slate-900 dark:text-white">
                          {w.kanji}
                        </span>
                        {w.kana !== w.kanji && (
                          <span className="text-sm font-jp text-slate-500 dark:text-slate-400">
                            {w.kana}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-slate-400 mt-0.5">
                        {settings.showRomaji && <span>{w.romaji}</span>}
                        {settings.showMmPhonetic && (
                          <span className="text-rose-600 dark:text-rose-400 font-mm">
                            • {kanaToMyanmarPhonetic(w.kana)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {w.jlpt && (
                        <span className="px-1.5 py-0.5 rounded-md bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 text-[10px] font-bold">
                          N{w.jlpt}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          speakJapanese(w.kana, settings.ttsSpeed);
                        }}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-sky-600 cursor-pointer"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800/70 space-y-0.5">
                    {(w.summaryMm || directWordMm[w.kanji] || getCachedDirectMm(w.kanji)) && (
                      <div className="text-sm font-bold text-slate-800 dark:text-slate-100 font-mm line-clamp-2">
                        {w.summaryMm || directWordMm[w.kanji] || getCachedDirectMm(w.kanji)}
                      </div>
                    )}
                    {w.defJp && (
                      <div className="text-xs font-jp text-slate-500 dark:text-slate-400 line-clamp-1">
                        {w.defJp}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {stats && (
        <div className="rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-rose-950 text-white p-5 space-y-3 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-rose-400 uppercase tracking-wider">
              <BookOpen className="w-4 h-4" />
              KotobaMM Database
            </div>
            <button
              type="button"
              onClick={onOpenDownload}
              className="inline-flex items-center gap-1 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-300 px-2.5 py-1 text-[11px] font-bold cursor-pointer font-mm"
            >
              <Smartphone className="w-3.5 h-3.5" />
              Android / iOS
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-2xl bg-white/5 p-3 border border-white/10">
              <div className="text-xl font-extrabold">{stats.wordCount.toLocaleString()}</div>
              <div className="text-[11px] text-slate-300 font-mm">ဂျပန်စကားလုံးများ</div>
            </div>
            <div className="rounded-2xl bg-white/5 p-3 border border-white/10">
              <div className="text-xl font-extrabold text-rose-400">
                {stats.mmWordCount.toLocaleString()}+
              </div>
              <div className="text-[11px] text-slate-300 font-mm">ဂျပန်–ဂျပန် (国語辞典)</div>
            </div>
          </div>
        </div>
      )}

      {history.length > 0 && (
        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1.5 font-mm">
              <History className="w-3.5 h-3.5 text-rose-500" />
              နောက်ဆုံး ကြည့်ရှုခဲ့သော စာလုံးများ
            </span>
            <button
              type="button"
              onClick={onClearHistory}
              className="text-[11px] text-slate-400 hover:text-rose-500 inline-flex items-center gap-1 cursor-pointer font-mm"
            >
              <Trash2 className="w-3 h-3" /> ရှင်းမည်
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {history.slice(0, 8).map((h) => (
              <button
                key={h.id}
                type="button"
                onClick={() => onSelectWord(h, false)}
                className="w-full py-2 flex items-center justify-between text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 rounded-lg px-2 cursor-pointer"
              >
                <div className="min-w-0 pr-2">
                  <span className="font-bold font-jp text-sm text-slate-900 dark:text-white mr-2">
                    {h.kanji}
                  </span>
                  <span className="text-xs font-jp text-slate-400">{h.kana}</span>
                </div>
                <span className="text-xs text-slate-600 dark:text-slate-300 font-mm truncate max-w-[160px]">
                  {h.summaryMm || getCachedDirectMm(h.kanji) || h.defJp || ''}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {stats && stats.featured.length > 0 && (
        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5">
          <div className="text-xs font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1.5 font-mm">
            <Clock className="w-3.5 h-3.5 text-rose-500" />
            ယနေ့ လေ့လာရန် ဝေါဟာရများ
          </div>
          <div className="space-y-2">
            {stats.featured.map((fw) => (
              <button
                key={fw.id}
                type="button"
                onClick={() => onSelectWord(fw)}
                className={`w-full rounded-2xl border p-3 text-left transition cursor-pointer ${
                  selectedWordId === fw.id
                    ? 'border-sky-500 bg-sky-50/40 dark:bg-sky-950/20'
                    : 'border-slate-100 dark:border-slate-800 hover:border-sky-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-base font-bold font-jp text-slate-900 dark:text-white mr-2">
                      {fw.kanji}
                    </span>
                    <span className="text-xs font-jp text-slate-500">{fw.kana}</span>
                  </div>
                  {fw.jlpt && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300">
                      N{fw.jlpt}
                    </span>
                  )}
                </div>
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 font-mm mt-1">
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
