import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Hash,
  Pause,
  Play,
  RotateCcw,
} from 'lucide-react';
import type { StrokePath } from '../types';

interface KanjiStrokeViewerProps {
  literal: string;
  strokes: StrokePath[];
  size?: number;
  autoPlay?: boolean;
}

export const KanjiStrokeViewer: React.FC<KanjiStrokeViewerProps> = ({
  literal,
  strokes,
  size = 210,
  autoPlay = true,
}) => {
  const [currentStroke, setCurrentStroke] = useState<number>(strokes.length);
  const [isPlaying, setIsPlaying] = useState<boolean>(autoPlay && strokes.length > 0);
  const [showNumbers, setShowNumbers] = useState<boolean>(true);
  const [speed, setSpeed] = useState<number>(1);
  const [animProgress, setAnimProgress] = useState<number>(1); // 0..1 of active stroke

  const rafRef = useRef<number | null>(null);
  const activePathRef = useRef<SVGPathElement | null>(null);
  const [activePathLen, setActivePathLen] = useState<number>(120);

  // Reset when kanji changes
  useEffect(() => {
    if (strokes.length === 0) return;
    if (autoPlay) {
      setCurrentStroke(0);
      setAnimProgress(0);
      setIsPlaying(true);
    } else {
      setCurrentStroke(strokes.length);
      setAnimProgress(1);
      setIsPlaying(false);
    }
  }, [literal, strokes.length, autoPlay]);

  // Measure active SVG path length
  useEffect(() => {
    if (activePathRef.current) {
      try {
        const len = activePathRef.current.getTotalLength();
        if (len > 0) setActivePathLen(len);
      } catch {
        setActivePathLen(120);
      }
    }
  }, [currentStroke, strokes]);

  // Frame-by-frame smooth brush animation
  useEffect(() => {
    if (!isPlaying || strokes.length === 0) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      return;
    }

    if (currentStroke >= strokes.length) {
      setIsPlaying(false);
      return;
    }

    let startTime: number | null = null;
    const durationMs = Math.max(220, 520 / speed);

    const step = (timestamp: number) => {
      if (startTime === null) startTime = timestamp;
      const elapsed = timestamp - startTime;
      const p = Math.min(1, elapsed / durationMs);
      setAnimProgress(p);

      if (p < 1) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        // Pause briefly between strokes
        setTimeout(() => {
          setCurrentStroke((prev) => {
            if (prev + 1 >= strokes.length) {
              setIsPlaying(false);
              return strokes.length;
            }
            setAnimProgress(0);
            return prev + 1;
          });
        }, Math.max(60, 130 / speed));
      }
    };

    rafRef.current = requestAnimationFrame(step);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [isPlaying, currentStroke, speed, strokes.length]);

  const handlePlayReplay = () => {
    if (currentStroke >= strokes.length) {
      setCurrentStroke(0);
      setAnimProgress(0);
      setIsPlaying(true);
    } else {
      setIsPlaying((p) => !p);
    }
  };

  const handleResetAll = () => {
    setIsPlaying(false);
    setCurrentStroke(0);
    setAnimProgress(0);
    setTimeout(() => {
      setIsPlaying(true);
    }, 40);
  };

  const handlePrev = () => {
    setIsPlaying(false);
    setAnimProgress(1);
    setCurrentStroke((prev) => Math.max(1, prev - 1));
  };

  const handleNext = () => {
    setIsPlaying(false);
    setAnimProgress(1);
    setCurrentStroke((prev) => Math.min(strokes.length, prev + 1));
  };

  if (strokes.length === 0) {
    return (
      <div
        style={{ width: size, height: size }}
        className="flex flex-col items-center justify-center rounded-2xl bg-slate-100 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700"
      >
        <span className="text-7xl font-jp text-slate-700 dark:text-slate-200">{literal}</span>
        <span className="mt-2 text-xs text-slate-400 font-mm">စုတ်ချက်ဒေတာ မရှိပါ</span>
      </div>
    );
  }

  return (
    <div className="inline-flex flex-col items-center gap-2.5 select-none">
      {/* KanjiVG 109x109 Canvas with Practice Grid */}
      <div
        style={{ width: size, height: size }}
        className="relative rounded-2xl bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden"
      >
        <svg
          viewBox="0 0 109 109"
          width={size}
          height={size}
          className="block"
        >
          {/* Practice Grid Crosshairs */}
          <line
            x1="54.5"
            y1="0"
            x2="54.5"
            y2="109"
            stroke="currentColor"
            strokeDasharray="3,3"
            strokeWidth="0.6"
            className="text-slate-200 dark:text-slate-800"
          />
          <line
            x1="0"
            y1="54.5"
            x2="109"
            y2="54.5"
            stroke="currentColor"
            strokeDasharray="3,3"
            strokeWidth="0.6"
            className="text-slate-200 dark:text-slate-800"
          />
          <line
            x1="0"
            y1="0"
            x2="109"
            y2="109"
            stroke="currentColor"
            strokeDasharray="2,4"
            strokeWidth="0.4"
            className="text-slate-100 dark:text-slate-800/60"
          />
          <line
            x1="109"
            y1="0"
            x2="0"
            y2="109"
            stroke="currentColor"
            strokeDasharray="2,4"
            strokeWidth="0.4"
            className="text-slate-100 dark:text-slate-800/60"
          />

          {/* Ghost Background Guide Strokes */}
          <g
            fill="none"
            stroke="currentColor"
            strokeWidth="3.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="text-slate-200/85 dark:text-slate-800"
          >
            {strokes.map((s, idx) => (
              <path key={`bg-${idx}`} d={s.d} />
            ))}
          </g>

          {/* Completed Strokes */}
          <g
            fill="none"
            stroke="currentColor"
            strokeWidth="4.1"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="text-slate-800 dark:text-slate-100"
          >
            {strokes.slice(0, currentStroke).map((s, idx) => {
              const isLatestStatic = !isPlaying && idx === currentStroke - 1 && currentStroke < strokes.length;
              return (
                <path
                  key={`done-${idx}`}
                  d={s.d}
                  stroke={isLatestStatic ? '#e11d48' : 'currentColor'}
                />
              );
            })}
          </g>

          {/* Currently Drawing Active Stroke */}
          {isPlaying && currentStroke < strokes.length && (
            <g>
              <path
                ref={activePathRef}
                d={strokes[currentStroke].d}
                fill="none"
                stroke="#e11d48"
                strokeWidth="4.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray={activePathLen}
                strokeDashoffset={activePathLen * (1 - animProgress)}
              />
              {/* Start-of-stroke red brush dot */}
              <circle
                cx={strokes[currentStroke].p[0]}
                cy={strokes[currentStroke].p[1]}
                r="2.6"
                fill="#e11d48"
              />
            </g>
          )}

          {/* Stroke Order Numbers (1, 2, 3...) */}
          {showNumbers &&
            strokes.map((s, idx) => {
              const isVisible = isPlaying ? idx <= currentStroke : idx < currentStroke;
              if (!isVisible) return null;
              const isHighlighted =
                (isPlaying && idx === currentStroke) ||
                (!isPlaying && idx === currentStroke - 1 && currentStroke < strokes.length);
              return (
                <g key={`num-${idx}`}>
                  <circle
                    cx={s.p[0]}
                    cy={s.p[1]}
                    r="4.2"
                    className={
                      isHighlighted
                        ? 'fill-rose-600'
                        : 'fill-rose-100 dark:fill-slate-800'
                    }
                  />
                  <text
                    x={s.p[0]}
                    y={s.p[1] + 1.8}
                    textAnchor="middle"
                    fontSize="5.2"
                    fontWeight="700"
                    className={
                      isHighlighted
                        ? 'fill-white'
                        : 'fill-rose-700 dark:fill-rose-400'
                    }
                  >
                    {idx + 1}
                  </text>
                </g>
              );
            })}
        </svg>

        {/* Top-right Stroke Counter Pill */}
        <div className="absolute top-2 right-2 rounded-full bg-slate-900/75 text-white px-2 py-0.5 text-[11px] font-semibold backdrop-blur-xs">
          {Math.min(isPlaying ? currentStroke + 1 : currentStroke, strokes.length)} / {strokes.length} ချက်
        </div>
      </div>

      {/* Interactive Controls Bar */}
      <div className="flex items-center gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800/90 p-1.5 border border-slate-200 dark:border-slate-700">
        <button
          type="button"
          onClick={handlePlayReplay}
          className="flex items-center gap-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white px-2.5 py-1.5 text-xs font-medium transition cursor-pointer"
          title={isPlaying ? 'ခဏရပ်မည်' : 'စုတ်ချက်ဆွဲပြမည်'}
        >
          {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          <span className="font-mm">{isPlaying ? 'ရပ်' : currentStroke >= strokes.length ? 'ပြန်ဆွဲ' : 'ဆွဲပြ'}</span>
        </button>

        <button
          type="button"
          onClick={handlePrev}
          disabled={currentStroke <= 1 && !isPlaying}
          className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-35 transition cursor-pointer"
          title="ရှေ့တစ်ချက်"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={handleNext}
          disabled={currentStroke >= strokes.length && !isPlaying}
          className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-35 transition cursor-pointer"
          title="နောက်တစ်ချက်"
        >
          <ChevronRight className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={handleResetAll}
          className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 transition cursor-pointer"
          title="အစမှ ပြန်ပြမည်"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={() => setShowNumbers((s) => !s)}
          className={`p-1.5 rounded-lg transition cursor-pointer ${
            showNumbers
              ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/80 dark:text-rose-300'
              : 'hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500'
          }`}
          title="စုတ်ချက်နံပါတ် ပြ/ဖျောက်"
        >
          <Hash className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={() => setSpeed((s) => (s === 1 ? 1.8 : s === 1.8 ? 0.5 : 1))}
          className="px-2 py-1 rounded-lg text-[11px] font-bold hover:bg-slate-200 dark:hover:bg-slate-700 transition cursor-pointer"
          title="အမြန်နှုန်းပြောင်းရန်"
        >
          {speed}x
        </button>
      </div>

      {/* Step-by-step Static Progression Strip (for quick visual glance like Takoboto!) */}
      {strokes.length <= 16 && (
        <div className="flex flex-wrap justify-center gap-1 max-w-[260px]">
          {strokes.map((_, stepIdx) => {
            const active = (isPlaying ? currentStroke : currentStroke - 1) === stepIdx;
            return (
              <button
                key={stepIdx}
                type="button"
                onClick={() => {
                  setIsPlaying(false);
                  setAnimProgress(1);
                  setCurrentStroke(stepIdx + 1);
                }}
                className={`relative rounded-md border transition cursor-pointer ${
                  active
                    ? 'border-rose-500 bg-rose-50 dark:bg-rose-950/40'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-rose-300'
                }`}
                style={{ width: 34, height: 34 }}
                title={`စုတ်ချက် ${stepIdx + 1}`}
              >
                <svg viewBox="0 0 109 109" width={32} height={32}>
                  {strokes.slice(0, stepIdx + 1).map((st, j) => (
                    <path
                      key={j}
                      d={st.d}
                      fill="none"
                      stroke={j === stepIdx ? '#e11d48' : 'currentColor'}
                      strokeWidth="5.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="text-slate-700 dark:text-slate-300"
                    />
                  ))}
                </svg>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
