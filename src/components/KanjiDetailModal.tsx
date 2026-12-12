import React, { useEffect, useState } from 'react';
import { BookOpen, Layers, Volume2, X } from 'lucide-react';
import { batchTranslateKanjiDirectMm } from '../lib/aiTranslate';
import { fetchKanjiDetail } from '../lib/api';
import { speakJapanese } from '../lib/furigana';
import { getCachedDirectMm } from '../lib/jpNativeSources';
import { kanaToMyanmarPhonetic, kanaToRomaji } from '../lib/kana';
import type { AppSettings, KanjiDetail, WordSummary } from '../types';
import { KanjiStrokeViewer } from './KanjiStrokeViewer';

interface KanjiDetailModalProps {
  literal: string | null;
  settings: AppSettings;
  onClose: () => void;
  onSelectWord: (word: WordSummary) => void;
}

export const KanjiDetailModal: React.FC<KanjiDetailModalProps> = ({
  literal,
  settings,
  onClose,
  onSelectWord,
}) => {
  const [detail, setDetail] = useState<KanjiDetail | null>(null);
  const [directMm, setDirectMm] = useState<string>('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!literal) {
      setDetail(null);
      setDirectMm('');
      return;
    }
    setLoading(true);
    void fetchKanjiDetail(literal)
      .then((d) => {
        setDetail(d);
        if (d) {
          void batchTranslateKanjiDirectMm([d]).then((m) => {
            if (m[d.literal]) setDirectMm(m[d.literal]);
          });
        }
      })
      .finally(() => setLoading(false));
  }, [literal]);

  if (!literal) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center modal-backdrop p-4 sm:p-6 tabular-nums">
      <div className="relative w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-3xl modal-glass p-6 space-y-6">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <span className="text-2xl font-jp font-bold text-rose-600 dark:text-rose-400">
              {literal}
            </span>
            <h2 className="text-base font-bold text-slate-900 dark:text-white font-mm">
              ခန်းဂျိ စုတ်ချက်ဆွဲနည်းနှင့် အသေးစိတ်အချက်အလက်
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {loading || !detail ? (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 py-4">
            <div className="md:col-span-5 h-56 rounded-2xl skeleton-shimmer" />
            <div className="md:col-span-7 space-y-4">
              <div className="h-8 w-2/3 rounded-xl skeleton-shimmer" />
              <div className="h-16 w-full rounded-2xl skeleton-shimmer" />
              <div className="h-24 w-full rounded-2xl skeleton-shimmer" />
            </div>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
              {/* Left: Stroke Order Animator */}
              <div className="md:col-span-5 flex flex-col items-center">
                <KanjiStrokeViewer
                  literal={detail.literal}
                  strokes={detail.strokes}
                  size={220}
                  autoPlay={true}
                />
              </div>

              {/* Right: Meanings, Readings & Metadata */}
              <div className="md:col-span-7 space-y-4">
                <div className="flex flex-wrap gap-2">
                  <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 font-mm">
                    စုတ်ချက်: {detail.strokeCount} ချက်
                  </span>
                  {detail.jlpt && (
                    <span className="px-2.5 py-1 rounded-lg bg-rose-100 dark:bg-rose-950/70 text-xs font-bold text-rose-700 dark:text-rose-300">
                      JLPT N{detail.jlpt}
                    </span>
                  )}
                  {detail.grade && (
                    <span className="px-2.5 py-1 rounded-lg bg-amber-100 dark:bg-amber-950/60 text-xs font-semibold text-amber-800 dark:text-amber-300">
                      Grade {detail.grade}
                    </span>
                  )}
                  {detail.freq && (
                    <span className="px-2.5 py-1 rounded-lg bg-sky-100 dark:bg-sky-950/60 text-xs font-semibold text-sky-800 dark:text-sky-300">
                      အသုံးများမှု အဆင့် #{detail.freq}
                    </span>
                  )}
                </div>

                {/* Pure Direct Japanese -> Myanmar Kanji Meaning */}
                {(directMm || detail.meaningsMm.length > 0 || getCachedDirectMm(`kanji:${detail.literal}`)) && (
                  <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/50 p-4 border border-slate-200/70 dark:border-slate-800">
                    <div className="text-lg font-bold text-slate-900 dark:text-white font-mm">
                      {directMm ||
                        detail.meaningsMm.join('၊ ') ||
                        getCachedDirectMm(`kanji:${detail.literal}`)}
                    </div>
                  </div>
                )}

                {/* Onyomi & Kunyomi */}
                <div className="space-y-2.5">
                  {detail.onyomi.length > 0 && (
                    <div>
                      <span className="text-xs font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400 block mb-1 font-mm">
                        音読み (Onyomi • တရုတ်မူရင်းအသံထွက်)
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {detail.onyomi.map((on) => (
                          <button
                            key={on}
                            type="button"
                            onClick={() => speakJapanese(on, settings.ttsSpeed)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 px-2.5 py-1 text-xs transition cursor-pointer"
                          >
                            <span className="font-jp font-semibold text-slate-900 dark:text-white">
                              {on}
                            </span>
                            {settings.showRomaji && (
                              <span className="text-slate-500">({kanaToRomaji(on)})</span>
                            )}
                            {settings.showMmPhonetic && (
                              <span className="text-rose-600 dark:text-rose-400 font-mm">
                                {kanaToMyanmarPhonetic(on)}
                              </span>
                            )}
                            <Volume2 className="w-3 h-3 text-slate-400" />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {detail.kunyomi.length > 0 && (
                    <div>
                      <span className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 block mb-1 font-mm">
                        訓読み (Kunyomi • ဂျပန်မူရင်းအသံထွက်)
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {detail.kunyomi.map((kun) => {
                          const cleanKun = kun.replace(/\./g, '');
                          return (
                            <button
                              key={kun}
                              type="button"
                              onClick={() => speakJapanese(cleanKun, settings.ttsSpeed)}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 px-2.5 py-1 text-xs transition cursor-pointer"
                            >
                              <span className="font-jp font-semibold text-slate-900 dark:text-white">
                                {kun}
                              </span>
                              {settings.showRomaji && (
                                <span className="text-slate-500">({kanaToRomaji(cleanKun)})</span>
                              )}
                              {settings.showMmPhonetic && (
                                <span className="text-emerald-600 dark:text-emerald-400 font-mm">
                                  {kanaToMyanmarPhonetic(cleanKun)}
                                </span>
                              )}
                              <Volume2 className="w-3 h-3 text-slate-400" />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* Radicals / Components */}
                {detail.radicals.length > 0 && (
                  <div>
                    <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1 mb-1.5 font-mm">
                      <Layers className="w-3.5 h-3.5" />
                      ပါဝင်သော အစိတ်အပိုင်းများ (Components / Radicals)
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {detail.radicals.map((rad) => (
                        <span
                          key={rad}
                          className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-sm font-jp font-semibold text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700"
                        >
                          {rad}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Related Common Words Using This Kanji */}
            {detail.relatedWords && detail.relatedWords.length > 0 && (
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
                <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5 font-mm">
                  <BookOpen className="w-4 h-4 text-rose-500" />「{detail.literal}」ပါဝင်သော အသုံးများသည့် စကားလုံးများ
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {detail.relatedWords.map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => {
                        onSelectWord(w);
                        onClose();
                      }}
                      className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 p-2.5 text-left hover:border-rose-400 hover:bg-rose-50/40 dark:hover:bg-rose-950/20 transition cursor-pointer"
                    >
                      <div className="min-w-0 pr-2">
                        <div className="flex items-baseline gap-2">
                          <span className="text-base font-bold font-jp text-slate-900 dark:text-white">
                            {w.kanji}
                          </span>
                          <span className="text-xs font-jp text-slate-500">{w.kana}</span>
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-300 font-mm truncate">
                          {w.summaryMm || getCachedDirectMm(w.kanji) || w.defJp || ''}
                        </div>
                      </div>
                      {w.jlpt && (
                        <span className="shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-md bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300">
                          N{w.jlpt}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
