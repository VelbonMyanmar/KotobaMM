import React from 'react';
import type { AiEnrichmentResult, AppSettings, WordDetail } from '../../types';
import { MyanmarFlagIcon } from '../Flags';
import { FuriganaText } from '../FuriganaText';
import { PitchDiagram } from '../PitchDiagram';
import { POS_TAKOBOTO_LABELS } from './posLabels';

interface WordTabContentProps {
  word: WordDetail;
  settings: AppSettings;
  mmPhonetic: string;
  aiData: AiEnrichmentResult | null;
  translating: boolean;
}

export const WordTabContent: React.FC<WordTabContentProps> = ({
  word,
  settings,
  mmPhonetic,
  aiData,
  translating,
}) => {
  const jpDefs = (aiData?.defsJp && aiData.defsJp.length > 0 ? aiData.defsJp : word.defsJp) || [];

  // Deduplicated Japanese/Myanmar part-of-speech list (NO English labels)
  const uniquePosCodes = Array.from(
    new Set(word.senses.flatMap((s) => s.pos || []).filter(Boolean))
  );
  const curatedUsage = word.senses.find((s) => s.usageMm)?.usageMm || '';
  const directMmHeadline = aiData?.summaryMm || word.summaryMm || '';

  return (
    <div className="p-6 sm:p-8 space-y-8 animate-card-in">
      {/* Headword with subtle ambient backdrop */}
      <div className="relative">
        <div className="text-4xl sm:text-5xl font-bold text-slate-900 dark:text-slate-50 tracking-tight">
          <FuriganaText
            word={word.kanji}
            reading={word.kana}
            showFurigana={settings.showFurigana}
          />
        </div>

        {word.kanjiForms.length > 1 && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-3">
            <span className="font-mm">အခြားရေးထုံး:</span>
            {word.kanjiForms.slice(1).map((kf) => (
              <span
                key={kf}
                className="px-2.5 py-0.5 rounded-lg bg-slate-900/[0.04] dark:bg-white/[0.06] ring-1 ring-slate-900/[0.06] dark:ring-white/[0.08] font-jp text-slate-700 dark:text-slate-200"
              >
                {kf}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* 1. ဖတ်ပုံ (Reading) */}
      <div className="space-y-1">
        <h3 className="text-sm font-semibold text-amber-600 dark:text-amber-400 font-mm">
          ဖတ်ပုံနှင့် အသံနေအသံထား
        </h3>
        <div className="pt-0.5">
          <PitchDiagram kana={word.kana} pitchStr={word.pitch} />
        </div>
        <div className="space-y-0.5 pt-0.5">
          {settings.showRomaji && (
            <div className="text-sm text-slate-500 dark:text-slate-400">{word.romaji}</div>
          )}
          {settings.showMmPhonetic && (
            <div className="text-sm text-rose-600 dark:text-rose-400 font-mm font-medium">
              {mmPhonetic}
            </div>
          )}
        </div>
      </div>

      {/* 2. မြန်မာအဓိပ္ပာယ် (Direct JP -> MM ONLY — Zero English!) */}
      <div className="space-y-2.5">
        <h3 className="text-sm font-semibold text-amber-600 dark:text-amber-400 font-mm">
          မြန်မာအဓိပ္ပာယ် (ဂျပန် → မြန်မာ တိုက်ရိုက်)
        </h3>

        {uniquePosCodes.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {uniquePosCodes.map((code, pIdx) => {
              const mapped = POS_TAKOBOTO_LABELS[code];
              if (!mapped?.mm) return null;
              return (
                <span
                  key={pIdx}
                  className="px-2.5 py-1 rounded-xl bg-slate-900/[0.04] dark:bg-white/[0.06] ring-1 ring-slate-900/[0.05] dark:ring-white/[0.08] text-xs font-semibold text-slate-600 dark:text-slate-300 font-mm"
                >
                  {mapped.mm}
                </span>
              );
            })}
          </div>
        )}

        {directMmHeadline ? (
          <div className="flex items-start gap-2.5 pt-1">
            <div className="mt-1.5">
              <MyanmarFlagIcon />
            </div>
            <div className="text-lg font-bold text-slate-900 dark:text-white font-mm leading-relaxed">
              {directMmHeadline}
            </div>
          </div>
        ) : translating ? (
          <div className="h-6 w-56 rounded-lg skeleton-shimmer" />
        ) : null}

        {curatedUsage && (
          <div className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 font-mm bg-amber-500/[0.07] dark:bg-amber-500/[0.1] ring-1 ring-amber-500/20 shadow-[inset_0_1px_0_rgba(255,255,255,0.4)] rounded-2xl p-4 leading-relaxed">
            💡 {curatedUsage}
          </div>
        )}
      </div>

      {/* 3. ဂျပန်–ဂျပန် အဘိဓာန် ရှင်းလင်းချက် (国語辞典 -> Direct JP->MM) */}
      <div className="space-y-3 pt-1">
        <h3 className="text-sm font-semibold text-amber-600 dark:text-amber-400 font-mm">
          ဂျပန်–ဂျပန် အဘိဓာန် ရှင်းလင်းချက်နှင့် မြန်မာပြန် (国語辞典)
        </h3>

        {jpDefs.length > 0 ? (
          <ul className="space-y-4">
            {jpDefs.map((defText, idx) => {
              const mmDef = aiData?.defsMm?.[idx];
              return (
                <li
                  key={idx}
                  className="rounded-2xl bg-slate-900/[0.02] dark:bg-white/[0.03] ring-1 ring-slate-900/[0.05] dark:ring-white/[0.07] p-4 space-y-2"
                >
                  <div className="flex items-start gap-2.5 text-sm sm:text-base">
                    <span className="w-2 h-2 rounded-full bg-rose-500 ring-4 ring-rose-500/15 mt-2 shrink-0" />
                    <span className="font-jp text-slate-900 dark:text-slate-100 leading-relaxed">
                      {defText}
                    </span>
                  </div>
                  {mmDef ? (
                    <div className="pl-4.5 flex items-start gap-2 text-sm">
                      <span className="w-1.5 h-1.5 rounded-full bg-sky-500 mt-2.5 shrink-0" />
                      <span className="font-mm font-medium text-slate-700 dark:text-slate-200 leading-relaxed">
                        {mmDef}
                      </span>
                    </div>
                  ) : translating ? (
                    <div className="pl-5 h-4 w-3/4 rounded-md skeleton-shimmer" />
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : translating ? (
          <div className="text-xs text-slate-400 font-mm animate-pulse">
            ဂျပန်–ဂျပန် အဘိဓာန် (国語辞典) ရှင်းလင်းချက် ရယူနေသည်...
          </div>
        ) : (
          <div className="text-xs text-slate-400 font-mm">
            ဤစာလုံးအတွက် ဂျပန်–ဂျပန် ရှင်းလင်းချက် မရှိသေးပါ။
          </div>
        )}
      </div>
    </div>
  );
};
