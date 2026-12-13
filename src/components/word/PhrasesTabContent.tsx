import React from 'react';
import { Loader2, PlusCircle, Search, Sparkles, Volume2 } from 'lucide-react';
import { speakJapanese } from '../../lib/furigana';

export interface PhraseItem {
  jp: string;
  reading?: string;
  mm: string;
  tag: string;
}

interface PhrasesTabContentProps {
  headword: string;
  examples: PhraseItem[];
  translating: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  ttsSpeed: number;
  notice?: string;
  onRetryMissing?: () => void;
  onLoadMore: () => void;
  onQuickSearch: (query: string) => void;
}

function renderHighlightedJp(sentence: string, headword: string) {
  if (!headword || !sentence.includes(headword)) return sentence;
  const parts = sentence.split(headword);
  return parts.map((part, i) => (
    <React.Fragment key={i}>
      {part}
      {i < parts.length - 1 && (
        <span className="text-rose-600 dark:text-rose-400 underline decoration-rose-300 dark:decoration-rose-700 underline-offset-4">
          {headword}
        </span>
      )}
    </React.Fragment>
  ));
}

export const PhrasesTabContent: React.FC<PhrasesTabContentProps> = ({
  headword,
  examples,
  translating,
  loadingMore,
  hasMore,
  ttsSpeed,
  notice,
  onRetryMissing,
  onLoadMore,
  onQuickSearch,
}) => {
  const missingMmCount = examples.filter((e) => e.jp && !e.mm).length;
  if (examples.length === 0 && translating) {
    return (
      <div className="p-6 space-y-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="space-y-2 py-2">
            <div className="h-5 w-4/5 rounded-lg skeleton-shimmer" />
            <div className="h-4 w-3/5 rounded-md skeleton-shimmer" />
          </div>
        ))}
      </div>
    );
  }

  if (examples.length === 0) {
    return (
      <div className="p-8 text-center text-sm text-slate-500 font-mm">
        ဤစာလုံးအတွက် ဥပမာစာကြောင်း မတွေ့သေးပါ။
      </div>
    );
  }

  return (
    <div className="p-6 space-y-4 animate-card-in tabular-nums">
      <div className="text-xs text-slate-500 dark:text-slate-400 font-mm flex items-center justify-between">
        <span>
          တကယ့်ဂျပန်လူမျိုးများ သုံးနှုန်းသော ဥပမာစာကြောင်း ({examples.length}) ခု (ဂျပန် → မြန်မာ တိုက်ရိုက်)
        </span>
      </div>

      <div className="divide-y divide-slate-900/[0.06] dark:divide-white/[0.07]">
        {examples.map((ex, idx) => (
          <div
            key={idx}
            className="py-4 first:pt-0 last:pb-0 flex items-start justify-between gap-3 rounded-xl transition-colors hover:bg-slate-900/[0.015] dark:hover:bg-white/[0.02] px-1"
          >
            <div className="space-y-1 min-w-0 flex-1">
              <div className="flex items-start gap-2 flex-wrap">
                <span className="text-xs font-bold text-slate-400 mt-1 shrink-0">
                  {idx + 1}.
                </span>
                <span className="text-base font-jp font-semibold text-slate-900 dark:text-white leading-relaxed break-words flex-1">
                  {renderHighlightedJp(ex.jp, headword)}
                </span>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-500 font-mm shrink-0">
                  {ex.tag}
                </span>
              </div>
              {ex.mm ? (
                <div className="pl-5 text-sm font-semibold text-rose-700 dark:text-rose-300 font-mm break-words leading-relaxed">
                  {ex.mm}
                </div>
              ) : translating ? (
                <div className="pl-5 text-xs text-slate-400 font-mm animate-pulse">
                  မြန်မာပြန်ဆိုနေသည်...
                </div>
              ) : null}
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

      {missingMmCount > 0 && onRetryMissing && !translating && (
        <div className="rounded-2xl bg-amber-500/10 ring-1 ring-amber-500/25 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-amber-800 dark:text-amber-200 font-mm">
            {notice || `မြန်မာဘာသာပြန် မပါသေးသော ဥပမာဝါကျ (${missingMmCount}) ကြောင်း ရှိနေပါသည်။`}
          </span>
          <button
            type="button"
            onClick={onRetryMissing}
            className="inline-flex items-center gap-1 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 px-3 py-1.5 text-xs font-extrabold cursor-pointer font-mm"
          >
            <Sparkles className="w-3.5 h-3.5" />
            AI ဖြင့် မြန်မာပြန်မည်
          </button>
        </div>
      )}

      {hasMore && (
        <div className="pt-2">
          <button
            type="button"
            disabled={loadingMore}
            onClick={onLoadMore}
            className="w-full inline-flex items-center justify-center gap-2 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:border-sky-400 hover:text-sky-600 px-4 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-200 transition cursor-pointer disabled:opacity-50 font-mm"
          >
            {loadingMore ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                ဂျပန်ဥပမာအသစ်များ ထပ်ယူနေသည်...
              </>
            ) : (
              <>
                <PlusCircle className="w-4 h-4" />
                နောက်ထပ် ဂျပန်ဥပမာ ၁၀ ခု ထပ်ကြည့်မည်
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
};
