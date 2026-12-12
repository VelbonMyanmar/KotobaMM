import React from 'react';
import { Volume2 } from 'lucide-react';
import { generateConjugations } from '../lib/conjugate';
import { speakJapanese } from '../lib/furigana';
import type { AppSettings } from '../types';

interface ConjugationTableProps {
  word: string;
  reading: string;
  posList: string[];
  settings: AppSettings;
}

export const ConjugationTable: React.FC<ConjugationTableProps> = ({
  word,
  reading,
  posList,
  settings,
}) => {
  const result = generateConjugations(word, reading, posList);
  if (!result) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-center text-sm text-slate-500 font-mm">
        ဤစကားလုံးအမျိုးအစားအတွက် ကြိယာ/နာမဝိသေသန ပုံစံပြောင်းဇယား မလိုအပ်ပါ။
      </div>
    );
  }

  return (
    <div className="rounded-2xl bg-slate-900/[0.02] dark:bg-white/[0.02] ring-1 ring-slate-900/[0.06] dark:ring-white/[0.08] overflow-hidden animate-card-in">
      <div className="px-5 py-3.5 bg-slate-900/[0.03] dark:bg-white/[0.04] border-b border-slate-900/[0.06] dark:border-white/[0.08] flex items-center justify-between">
        <span className="text-xs font-semibold text-rose-600 dark:text-rose-400 font-mm">
          {result.categoryLabel}
        </span>
        <span className="text-[11px] text-slate-500 font-mm">
          အသံထွက်နားထောင်ရန် စာလုံးဘေးရှိ စပီကာပုံကို နှိပ်ပါ
        </span>
      </div>

      <div className="divide-y divide-slate-900/[0.05] dark:divide-white/[0.06]">
        {result.forms.map((form) => (
          <div
            key={form.id}
            className="grid grid-cols-1 md:grid-cols-12 gap-3 p-4 hover:bg-slate-900/[0.02] dark:hover:bg-white/[0.03] transition"
          >
            <div className="md:col-span-4 flex flex-col justify-center">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-jp">
                  {form.titleJp}
                </span>
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {form.titleEn}
                </span>
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400 font-mm mt-0.5">
                {form.titleMm}
              </span>
            </div>

            {/* Affirmative */}
            <div className="md:col-span-4 flex items-center justify-between rounded-xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200/50 dark:border-emerald-900/40 px-3 py-2">
              <div className="min-w-0">
                <div className="text-base font-semibold font-jp text-slate-900 dark:text-slate-100">
                  {form.affirmative.kanji}
                </div>
                <div className="flex flex-wrap gap-x-2 text-[11px] text-slate-500 dark:text-slate-400">
                  {settings.showRomaji && <span>{form.affirmative.romaji}</span>}
                  {settings.showMmPhonetic && (
                    <span className="text-emerald-700 dark:text-emerald-400 font-mm">
                      • {form.affirmative.mmPhonetic}
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => speakJapanese(form.affirmative.kana, settings.ttsSpeed)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-emerald-600 hover:bg-emerald-100/60 dark:hover:bg-emerald-900/40 transition cursor-pointer shrink-0"
                title="အသံထွက်နားထောင်မည်"
              >
                <Volume2 className="w-4 h-4" />
              </button>
            </div>

            {/* Negative */}
            <div className="md:col-span-4">
              {form.negative ? (
                <div className="h-full flex items-center justify-between rounded-xl bg-rose-50/50 dark:bg-rose-950/20 border border-rose-200/50 dark:border-rose-900/40 px-3 py-2">
                  <div className="min-w-0">
                    <div className="text-base font-semibold font-jp text-slate-900 dark:text-slate-100">
                      {form.negative.kanji}
                    </div>
                    <div className="flex flex-wrap gap-x-2 text-[11px] text-slate-500 dark:text-slate-400">
                      {settings.showRomaji && <span>{form.negative.romaji}</span>}
                      {settings.showMmPhonetic && (
                        <span className="text-rose-700 dark:text-rose-400 font-mm">
                          • {form.negative.mmPhonetic}
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => speakJapanese(form.negative!.kana, settings.ttsSpeed)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-100/60 dark:hover:bg-rose-900/40 transition cursor-pointer shrink-0"
                    title="အသံထွက်နားထောင်မည်"
                  >
                    <Volume2 className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <div className="h-full flex items-center justify-center rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-400">
                  —
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
