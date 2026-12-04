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
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-lg p-4 space-y-4">
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2 font-mm">
            <Sparkles className="w-4 h-4 text-rose-500" />
            ခန်းဂျိ အစိတ်အပိုင်း (Radical) ဖြင့် ရှာဖွေခြင်း
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-mm">
            မဖတ်တတ်သော ခန်းဂျိတွင်ပါဝင်သည့် အစိတ်အပိုင်း တစ်ခု သို့မဟုတ် တစ်ခုထက်ပို၍ ရွေးချယ်ပါ
          </p>
        </div>
        <div className="flex items-center gap-2">
          {selected.length > 0 && (
            <button
              type="button"
              onClick={() => setSelected([])}
              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition cursor-pointer font-mm"
            >
              <Eraser className="w-3.5 h-3.5" />
              ရှင်းမည် ({selected.length})
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Matched Kanji Strip */}
      {selected.length > 0 && (
        <div className="rounded-xl bg-rose-50/60 dark:bg-rose-950/20 border border-rose-200/70 dark:border-rose-900/50 p-3">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-rose-700 dark:text-rose-300 font-mm">
              ရွေးထားသော အစိတ်အပိုင်း: {selected.map((s) => KRAD_DISPLAY_GLYPH[s] || s).join(' ＋ ')} • တွေ့ရှိသော ခန်းဂျိ ({matchedKanji.length})
            </span>
            {loading && <span className="text-xs text-slate-400">ရှာနေသည်...</span>}
          </div>

          {matchedKanji.length === 0 && !loading ? (
            <p className="text-xs text-slate-500 font-mm">ကိုက်ညီသော ခန်းဂျိ မတွေ့ပါ။</p>
          ) : (
            <div className="flex flex-wrap gap-2 max-h-48 overflow-y-auto pr-1">
              {matchedKanji.map((k) => (
                <div
                  key={k.literal}
                  className="group flex items-center gap-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 shadow-2xs hover:border-rose-400 transition"
                >
                  <button
                    type="button"
                    onClick={() => onInsertKanji(k.literal)}
                    className="flex items-center gap-1.5 cursor-pointer text-left"
                    title="ရှာဖွေရေးကွက်ထဲ ထည့်မည်"
                  >
                    <span className="text-xl font-jp font-semibold text-slate-900 dark:text-white">
                      {k.literal}
                    </span>
                    <div className="flex flex-col">
                      <span className="text-[10px] text-slate-400">
                        {k.strokeCount} ချက်
                      </span>
                      <span className="text-[11px] text-slate-600 dark:text-slate-300 font-mm max-w-[95px] truncate">
                        {k.meaningsMm[0] || k.meaningsEn[0] || ''}
                      </span>
                    </div>
                    <Plus className="w-3.5 h-3.5 text-rose-500 opacity-70 group-hover:opacity-100" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onInspectKanji(k.literal)}
                    className="p-1 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-rose-500 cursor-pointer"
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
      <div className="max-h-64 overflow-y-auto space-y-2.5 pr-1">
        {grouped.map(([strokes, items]) => (
          <div key={strokes} className="flex items-start gap-2">
            <span className="shrink-0 w-9 mt-1 text-center rounded-md bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[11px] font-bold py-0.5">
              {strokes}
            </span>
            <div className="flex flex-wrap gap-1">
              {items.map((r) => {
                const isSel = selected.includes(r.radical);
                const isCompat = !compatible || compatible.has(r.radical);
                return (
                  <button
                    key={r.radical}
                    type="button"
                    disabled={!isCompat && !isSel}
                    onClick={() => toggleRadical(r.radical)}
                    className={`w-8 h-8 rounded-lg text-base font-jp flex items-center justify-center border transition cursor-pointer ${
                      isSel
                        ? 'bg-rose-600 text-white border-rose-600 font-bold shadow-xs'
                        : isCompat
                        ? 'bg-slate-50 dark:bg-slate-800/70 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30'
                        : 'opacity-20 border-transparent cursor-not-allowed'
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
