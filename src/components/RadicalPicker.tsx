import React, { useEffect, useMemo, useState } from 'react';
import { Eraser, Eye, Plus, Sparkles, X } from 'lucide-react';
import { fetchRadicals, searchByRadicals } from '../lib/api';
import type { KanjiDetail, RadicalInfo } from '../types';

const KRAD_DISPLAY_GLYPH: Record<string, string> = {
  汁: '氵',
  化: '亻',
  扎: '扌',
  忙: '忄',
  艾: '艹',
  込: '辶',
  刈: '刂',
  犯: '犭',
  礼: '礻',
  初: '衤',
  買: '罒',
  尚: '⺌',
};

interface RadicalPickerProps {
  onInsertKanji: (literal: string) => void;
  onInspectKanji: (literal: string) => void;
  onClose: () => void;
}

export const RadicalPicker: React.FC<RadicalPickerProps> = ({
  onInsertKanji,
  onInspectKanji,
  onClose,
}) => {
  const [radicals, setRadicals] = useState<RadicalInfo[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [matchedKanji, setMatchedKanji] = useState<KanjiDetail[]>([]);
  const [compatible, setCompatible] = useState<Set<string> | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    void fetchRadicals().then(setRadicals);
  }, []);

  useEffect(() => {
    if (selected.length === 0) {
      setMatchedKanji([]);
      setCompatible(null);
      return;
    }
    setLoading(true);
    void searchByRadicals(selected)
      .then((res) => {
        setMatchedKanji(res.kanji);
        setCompatible(new Set(res.compatibleRadicals));
      })
      .finally(() => setLoading(false));
  }, [selected]);

  const grouped = useMemo(() => {
    const map = new Map<number, RadicalInfo[]>();
    for (const r of radicals) {
      const arr = map.get(r.strokeCount) || [];
      arr.push(r);
      map.set(r.strokeCount, arr);
    }
    return Array.from(map.entries()).sort((a, b) => a[0] - b[0]);
  }, [radicals]);

  const toggleRadical = (rad: string) => {
    setSelected((prev) =>
      prev.includes(rad) ? prev.filter((x) => x !== rad) : [...prev, rad]
    );
  };

  return (
    <div className="surface-card rounded-3xl p-5 space-y-4 animate-pop-in">
      <div className="flex items-center justify-between gap-3 border-b border-slate-900/[0.06] dark:border-white/[0.08] pb-3.5">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2 font-mm">
            <Sparkles className="w-4 h-4 text-rose-500" />
            ခန်းဂျိ အစိတ်အပိုင်း (Radical) ဖြင့် ရှာဖွေခြင်း
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-mm mt-0.5">
            မဖတ်တတ်သော ခန်းဂျိတွင်ပါဝင်သည့် အစိတ်အပိုင်း တစ်ခု သို့မဟုတ် တစ်ခုထက်ပို၍ ရွေးချယ်ပါ
          </p>
        </div>
        <div className="flex items-center gap-2 tabular-nums">
          {selected.length > 0 && (
            <button
              type="button"
              onClick={() => setSelected([])}
              className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold bg-slate-900/[0.05] dark:bg-white/[0.08] hover:bg-slate-900/[0.08] text-slate-700 dark:text-slate-200 cursor-pointer font-mm"
            >
              <Eraser className="w-3.5 h-3.5" />
              ရှင်းမည် ({selected.length})
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.08] text-slate-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Matched Kanji Strip */}
      {selected.length > 0 && (
        <div className="rounded-2xl bg-rose-500/[0.06] dark:bg-rose-500/[0.1] ring-1 ring-rose-500/20 p-4 tabular-nums">
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-xs font-bold text-rose-700 dark:text-rose-300 font-mm">
              ရွေးထားသော အစိတ်အပိုင်း: {selected.map((s) => KRAD_DISPLAY_GLYPH[s] || s).join(' ＋ ')} • တွေ့ရှိသော ခန်းဂျိ ({matchedKanji.length})
            </span>
            {loading && <span className="text-xs text-slate-500 font-mm animate-pulse">ရှာနေသည်...</span>}
          </div>

          {matchedKanji.length === 0 && !loading ? (
            <p className="text-xs text-slate-500 font-mm">ကိုက်ညီသော ခန်းဂျိ မတွေ့ပါ။</p>
          ) : (
            <div className="flex flex-wrap gap-2 max-h-48 overflow-y-auto pr-1">
              {matchedKanji.map((k) => (
                <div
                  key={k.literal}
                  className="group flex items-center gap-1.5 rounded-xl bg-white/90 dark:bg-slate-900/90 ring-1 ring-slate-900/[0.07] dark:ring-white/[0.1] px-2.5 py-1.5 shadow-2xs hover:ring-rose-400/60 transition"
                >
                  <button
                    type="button"
                    onClick={() => onInsertKanji(k.literal)}
                    className="flex items-center gap-2 cursor-pointer text-left"
                    title="ရှာဖွေရေးကွက်ထဲ ထည့်မည်"
                  >
                    <span className="text-xl font-jp font-semibold text-slate-900 dark:text-white">
                      {k.literal}
                    </span>
                    <div className="flex flex-col">
                      <span className="text-[10px] text-slate-500 dark:text-slate-400">
                        {k.strokeCount} ချက်
                      </span>
                      <span className="text-[11px] text-slate-700 dark:text-slate-300 font-mm max-w-[96px] truncate">
                        {k.meaningsMm[0] || ''}
                      </span>
                    </div>
                    <Plus className="w-3.5 h-3.5 text-rose-500 opacity-70 group-hover:opacity-100" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onInspectKanji(k.literal)}
                    className="p-1.5 rounded-lg hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.08] text-slate-400 hover:text-rose-500 cursor-pointer"
                    title="ခန်းဂျိ စုတ်ချက်နှင့် အသေးစိတ်ကြည့်ရန်"
                  >
                    <Eye className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Radicals Grid Grouped by Stroke Count */}
      <div className="max-h-64 overflow-y-auto space-y-2.5 pr-1 tabular-nums">
        {grouped.map(([strokes, items]) => (
          <div key={strokes} className="flex items-start gap-2.5">
            <span className="shrink-0 w-9 mt-1 text-center rounded-lg bg-slate-900/[0.06] dark:bg-white/[0.08] text-slate-700 dark:text-slate-300 text-[11px] font-extrabold py-0.5">
              {strokes}
            </span>
            <div className="flex flex-wrap gap-1.5">
              {items.map((r) => {
                const isSel = selected.includes(r.radical);
                const isCompat = !compatible || compatible.has(r.radical);
                return (
                  <button
                    key={r.radical}
                    type="button"
                    disabled={!isCompat && !isSel}
                    onClick={() => toggleRadical(r.radical)}
                    className={`w-8 h-8 rounded-xl text-base font-jp flex items-center justify-center cursor-pointer ${
                      isSel
                        ? 'bg-gradient-to-b from-rose-500 to-rose-600 text-white font-bold shadow-[inset_0_1px_0_rgba(255,255,255,0.3),0_4px_10px_-2px_rgba(244,63,94,0.45)]'
                        : isCompat
                        ? 'bg-slate-900/[0.03] dark:bg-white/[0.05] text-slate-800 dark:text-slate-200 ring-1 ring-slate-900/[0.07] dark:ring-white/[0.09] hover:ring-rose-400/60 hover:bg-rose-500/10'
                        : 'opacity-20 cursor-not-allowed'
                    }`}
                    title={KRAD_DISPLAY_GLYPH[r.radical] ? `${KRAD_DISPLAY_GLYPH[r.radical]} (${r.radical})` : r.radical}
                  >
                    {KRAD_DISPLAY_GLYPH[r.radical] || r.radical}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
