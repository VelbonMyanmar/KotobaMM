import React, { useEffect, useState } from 'react';
import { batchTranslateKanjiDirectMm } from '../../lib/aiTranslate';
import { getCachedDirectMm } from '../../lib/jpNativeSources';
import type { KanjiDetail } from '../../types';
import { MyanmarFlagIcon } from '../Flags';
import { KanjiStrokeViewer } from '../KanjiStrokeViewer';

interface KanjiTabContentProps {
  kanjiDetails: KanjiDetail[];
  onInspectKanji: (literal: string) => void;
}

export const KanjiTabContent: React.FC<KanjiTabContentProps> = ({
  kanjiDetails,
  onInspectKanji,
}) => {
  const [directMmMap, setDirectMmMap] = useState<Record<string, string>>({});

  useEffect(() => {
    let cancelled = false;
    if (kanjiDetails.length === 0) return;
    void batchTranslateKanjiDirectMm(kanjiDetails).then((m) => {
      if (!cancelled) setDirectMmMap(m);
    });
    return () => {
      cancelled = true;
    };
  }, [kanjiDetails]);

  if (kanjiDetails.length === 0) {
    return (
      <div className="p-8 text-center text-sm text-slate-400 font-mm">
        ဤစကားလုံးတွင် ခန်းဂျိ မပါဝင်ပါ။
      </div>
    );
  }

  return (
    <div className="p-5 sm:p-6 space-y-4">
      {kanjiDetails.map((kd, kIdx) => {
        const directMm =
          directMmMap[kd.literal] ||
          kd.meaningsMm.join('၊ ') ||
          getCachedDirectMm(`kanji:${kd.literal}`);

        return (
          <div
            key={kd.literal}
            className="w-full overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 p-4 sm:p-5 flex flex-col sm:flex-row items-center sm:items-start gap-5"
          >
            <div className="shrink-0">
              <KanjiStrokeViewer
                literal={kd.literal}
                strokes={kd.strokes}
                size={185}
                autoPlay={kIdx === 0}
              />
            </div>

            <div className="min-w-0 flex-1 w-full space-y-3 text-left">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-3xl font-jp font-bold text-slate-900 dark:text-white">
                  {kd.literal}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="px-2.5 py-0.5 rounded-lg bg-slate-200/80 dark:bg-slate-800 text-xs font-semibold font-mm whitespace-nowrap">
                    {kd.strokeCount} ချက်
                  </span>
                  {kd.jlpt && (
                    <span className="px-2.5 py-0.5 rounded-lg bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 text-xs font-bold whitespace-nowrap">
                      JLPT N{kd.jlpt}
                    </span>
                  )}
                  {kd.grade && (
                    <span className="px-2.5 py-0.5 rounded-lg bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-xs font-semibold whitespace-nowrap">
                      Grade {kd.grade}
                    </span>
                  )}
                </div>
              </div>

              {directMm && (
                <div className="flex items-start gap-2">
                  <div className="mt-1">
                    <MyanmarFlagIcon />
                  </div>
                  <div className="text-sm sm:text-base font-bold text-slate-900 dark:text-white font-mm break-words leading-relaxed">
                    {directMm}
                  </div>
                </div>
              )}

              <div className="space-y-1 pt-1">
                {kd.onyomi.length > 0 && (
                  <div className="text-xs sm:text-sm break-words">
                    <span className="font-bold text-rose-600 dark:text-rose-400 mr-1.5">
                      音読み (On):
                    </span>
                    <span className="font-jp text-slate-800 dark:text-slate-200">
                      {kd.onyomi.join('、')}
                    </span>
                  </div>
                )}
                {kd.kunyomi.length > 0 && (
                  <div className="text-xs sm:text-sm break-words">
                    <span className="font-bold text-emerald-600 dark:text-emerald-400 mr-1.5">
                      訓読み (Kun):
                    </span>
                    <span className="font-jp text-slate-800 dark:text-slate-200">
                      {kd.kunyomi.join('、')}
                    </span>
                  </div>
                )}
              </div>

              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => onInspectKanji(kd.literal)}
                  className="inline-flex items-center gap-1 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-sky-400 px-3.5 py-1.5 text-xs font-semibold text-sky-600 dark:text-sky-400 transition cursor-pointer font-mm"
                >
                  ခန်းဂျိအသေးစိတ်နှင့် တွဲလုံးများကြည့်ရန် →
                </button>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};
