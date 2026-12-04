import React from 'react';
import type { AiEnrichmentResult, AppSettings, WordDetail } from '../../types';
import { MyanmarFlagIcon, UkFlagIcon } from '../Flags';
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
  const jpDefs = word.defsJp || [];

  return (
    <div className="p-5 sm:p-7 space-y-6">
      {/* Headword */}
      <div>
        <div className="text-4xl sm:text-5xl font-bold text-slate-900 dark:text-white tracking-tight">
          <FuriganaText
            word={word.kanji}
            reading={word.kana}
            showFurigana={settings.showFurigana}
          />
        </div>

        {word.kanjiForms.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-400 mt-2">
            <span className="font-mm">အခြားရေးထုံး:</span>
            {word.kanjiForms.slice(1).map((kf) => (
              <span
                key={kf}
                className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 font-jp text-slate-600 dark:text-slate-300"
              >
                {kf}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* 1. Reading */}
      <div className="space-y-1">
        <h3 className="text-sm font-semibold text-amber-600 dark:text-amber-400">Reading</h3>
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

      {/* 2. Meaning */}
      <div className="space-y-4">
        <h3 className="text-sm font-semibold text-amber-600 dark:text-amber-400">Meaning</h3>

        <div className="space-y-5">
          {word.senses.map((sense, idx) => {
            const aiSense = aiData?.sensesMm?.find((s) => s.senseIndex === idx);
            const mergedMm =
              aiSense && aiSense.glossMm.length > 0 ? aiSense.glossMm : sense.glossMm;
            const mergedUsage = aiSense?.usageMm || sense.usageMm;

            return (
              <div key={idx} className="space-y-2">
                {sense.pos.length > 0 && (
                  <div className="space-y-0.5 text-sm text-slate-500 dark:text-slate-400">
                    {sense.pos.map((code, pIdx) => {
                      const mapped = POS_TAKOBOTO_LABELS[code];
                      return (
                        <div key={pIdx} className="leading-snug">
                          <span>{mapped ? mapped.en : code}</span>
                          {mapped?.mm && (
                            <span className="text-xs text-slate-400 dark:text-slate-500 font-mm ml-2">
                              ({mapped.mm})
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {mergedMm.length > 0 && (
                  <div className="flex items-start gap-2.5 pt-0.5">
                    <div className="mt-1.5">
                      <MyanmarFlagIcon />
                    </div>
                    <div className="text-base font-bold text-slate-900 dark:text-white font-mm leading-relaxed">
                      {mergedMm.join('၊ ')}
                    </div>
                  </div>
                )}

                {sense.glossEn.length > 0 && (
                  <div className="flex items-start gap-2.5">
                    <div className="mt-1">
                      <UkFlagIcon />
                    </div>
                    <div className="text-base font-bold text-slate-900 dark:text-slate-100 leading-snug">
                      {sense.glossEn.join(', ')}
                    </div>
                  </div>
                )}

                {mergedUsage && (
                  <div className="text-xs text-slate-600 dark:text-slate-300 font-mm pl-6 pt-0.5 leading-relaxed">
                    💡 {mergedUsage}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 3. Definitions — Every single Japanese definition paired 1-to-1 with its Myanmar translation */}
      {jpDefs.length > 0 && (
        <div className="space-y-3 pt-1">
          <h3 className="text-sm font-semibold text-amber-600 dark:text-amber-400">
            Definitions
          </h3>
          <ul className="space-y-3.5">
            {jpDefs.map((defText, idx) => {
              const mmDef = aiData?.defsMm?.[idx];
              return (
                <li key={idx} className="space-y-1">
                  <div className="flex items-start gap-2.5 text-sm sm:text-base">
                    <span className="w-2 h-2 rounded-full bg-rose-500 ring-2 ring-rose-200 dark:ring-rose-900/60 mt-2 shrink-0" />
                    <span className="font-jp text-slate-800 dark:text-slate-100 leading-relaxed">
                      {defText}
                    </span>
                  </div>
                  {mmDef ? (
                    <div className="pl-4.5 flex items-start gap-2 text-sm">
                      <span className="w-1.5 h-1.5 rounded-full bg-sky-500 mt-2.5 shrink-0" />
                      <span className="font-mm text-slate-700 dark:text-slate-200 leading-relaxed">
                        {mmDef}
                      </span>
                    </div>
                  ) : translating ? (
                    <div className="pl-5 text-xs text-slate-400 font-mm animate-pulse">
                      မြန်မာပြန်ဆိုနေသည်...
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
};
