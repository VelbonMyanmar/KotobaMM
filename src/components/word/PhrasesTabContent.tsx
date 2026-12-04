import React from 'react';
import { Search, Volume2 } from 'lucide-react';
import { speakJapanese } from '../../lib/furigana';

export interface PhraseItem {
  jp: string;
  reading?: string;
  mm: string;
  en?: string;
  tag: string;
}

interface PhrasesTabContentProps {
  examples: PhraseItem[];
  translating: boolean;
  ttsSpeed: number;
  onQuickSearch: (query: string) => void;
}

export const PhrasesTabContent: React.FC<PhrasesTabContentProps> = ({
  examples,
  translating,
  ttsSpeed,
  onQuickSearch,
}) => {
  if (examples.length === 0) {
    return (
      <div className="p-8 text-center text-sm text-slate-500 font-mm">
        ဤစာလုံးအတွက် ဥပမာစာကြောင်း မရှိသေးပါ။
      </div>
    );
  }

  return (
    <div className="p-5 sm:p-6">
      <div className="divide-y divide-slate-100 dark:divide-slate-800">
        {examples.map((ex, idx) => (
          <div
            key={idx}
            className="py-3.5 first:pt-0 last:pb-0 flex items-start justify-between gap-3"
          >
            <div className="space-y-1 min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-base font-jp font-semibold text-slate-900 dark:text-white leading-relaxed break-words">
                  {ex.jp}
                </span>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-500">
                  {ex.tag}
                </span>
              </div>
              {ex.reading && (
                <div className="text-xs font-jp text-slate-400 break-words">{ex.reading}</div>
              )}
              {ex.mm ? (
                <div className="text-sm font-semibold text-rose-700 dark:text-rose-300 font-mm break-words">
                  {ex.mm}
                </div>
              ) : translating ? (
                <div className="text-xs text-slate-400 font-mm animate-pulse">
                  မြန်မာပြန်ဆိုနေသည်...
                </div>
              ) : null}
              {ex.en && (
                <div className="text-xs text-slate-500 dark:text-slate-400 break-words">
                  {ex.en}
                </div>
              )}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => speakJapanese(ex.jp, ttsSpeed)}
                className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-sky-600 transition cursor-pointer"
                title="ဝါကျအသံထွက် နားထောင်မည်"
              >
                <Volume2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onQuickSearch(ex.jp)}
                className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-indigo-500 transition cursor-pointer"
                title="ဝါကျထဲမှ ခန်းဂျိများကို ရှာမည်"
              >
                <Search className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
