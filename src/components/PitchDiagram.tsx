import React from 'react';
import { computePitchPattern } from '../lib/pitchAccent';

interface PitchDiagramProps {
  kana: string;
  pitchStr: string | null;
}

/**
 * Renders Takoboto-style inline pitch accent step contour directly on the bold Kana reading
 * (matching Takoboto's exact cyan/sky line over high morae and vertical step at rise/drop).
 */
export const PitchDiagram: React.FC<PitchDiagramProps> = ({ kana, pitchStr }) => {
  if (!kana) return null;

  if (!pitchStr) {
    return (
      <div className="text-2xl font-bold font-jp text-slate-900 dark:text-white tracking-wide">
        {kana}
      </div>
    );
  }

  const drops = pitchStr
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => !Number.isNaN(n))
    .slice(0, 2);

  if (drops.length === 0) {
    return (
      <div className="text-2xl font-bold font-jp text-slate-900 dark:text-white tracking-wide">
        {kana}
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-4">
      {drops.map((drop, dIdx) => {
        const info = computePitchPattern(kana, drop);
        if (info.morae.length === 0) return null;

        return (
          <div key={`${drop}-${dIdx}`} className="inline-flex items-baseline gap-2" title={info.typeMm}>
            <div className="inline-flex items-stretch select-none">
              {info.morae.map((mora, i) => {
                const currH = info.heights[i] === 'H';
                const nextH = info.heights[i + 1] === 'H';
                const hasTransition = currH !== nextH;

                return (
                  <span
                    key={i}
                    className={[
                      'px-[2px] py-[1px] text-2xl font-extrabold font-jp text-slate-900 dark:text-white leading-snug',
                      currH
                        ? 'border-t-[2.5px] border-sky-500 dark:border-sky-400'
                        : 'border-b-[2px] border-sky-500/75 dark:border-sky-400/75',
                      hasTransition
                        ? 'border-r-[2.5px] border-sky-500 dark:border-sky-400'
                        : '',
                    ].join(' ')}
                  >
                    {mora}
                  </span>
                );
              })}
            </div>
            {drops.length > 1 && dIdx < drops.length - 1 && (
              <span className="text-slate-300 dark:text-slate-700 font-light">•</span>
            )}
          </div>
        );
      })}
    </div>
  );
};
