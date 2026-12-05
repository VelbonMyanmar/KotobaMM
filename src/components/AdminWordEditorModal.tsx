import React, { useEffect, useState } from 'react';
import { Loader2, Plus, Save, Sparkles, Trash2, X } from 'lucide-react';
import { generateAdminWordAi, saveAdminWordEdit } from '../lib/adminApi';
import { setCachedDirectMm } from '../lib/jpNativeSources';
import { cacheWordDetailOffline } from '../lib/offlineDb';
import type { AiEnrichmentResult, WordDetail } from '../types';

interface AdminWordEditorModalProps {
  open: boolean;
  word: WordDetail;
  currentAiData: AiEnrichmentResult | null;
  currentExamples: Array<{ jp: string; mm: string; tag?: string }>;
  onClose: () => void;
  onSaved: (updatedAi: AiEnrichmentResult, updatedSummaryMm: string) => void;
}

export const AdminWordEditorModal: React.FC<AdminWordEditorModalProps> = ({
  open,
  word,
  currentAiData,
  currentExamples,
  onClose,
  onSaved,
}) => {
  const [summaryMm, setSummaryMm] = useState('');
  const [usageMm, setUsageMm] = useState('');
  const [defsPairs, setDefsPairs] = useState<Array<{ jp: string; mm: string }>>([]);
  const [examples, setExamples] = useState<Array<{ jp: string; mm: string; tag?: string }>>([]);
  const [saving, setSaving] = useState(false);
  const [aiGenerating, setAiGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!open) return;
    setErrorMsg('');
    setSummaryMm(currentAiData?.summaryMm || word.summaryMm || '');
    setUsageMm(
      currentAiData?.sensesMm?.[0]?.usageMm ||
        word.senses.find((s) => s.usageMm)?.usageMm ||
        ''
    );

    const jpList =
      currentAiData?.defsJp && currentAiData.defsJp.length > 0
        ? currentAiData.defsJp
        : word.defsJp || [];
    const mmList = currentAiData?.defsMm || [];
    setDefsPairs(
      jpList.length > 0
        ? jpList.map((jp, idx) => ({ jp, mm: mmList[idx] || '' }))
        : [{ jp: '', mm: '' }]
    );

    setExamples(
      currentExamples.length > 0
        ? currentExamples.map((e) => ({ jp: e.jp, mm: e.mm, tag: e.tag }))
        : [{ jp: '', mm: '' }]
    );
  }, [open, word, currentAiData, currentExamples]);

  if (!open) return null;

  const handleAiFill = async () => {
    setAiGenerating(true);
    setErrorMsg('');
    try {
      const jpDefs = defsPairs.map((d) => d.jp.trim()).filter(Boolean);
      const nativeSents = examples.map((e) => e.jp.trim()).filter(Boolean);
      const res = await generateAdminWordAi(word.id, jpDefs, nativeSents);
      if (!res.ok || !res.aiEnriched) {
        setErrorMsg(res.error || 'AI ဘာသာပြန် မအောင်မြင်ပါ။');
        return;
      }
      const ai = res.aiEnriched;
      setSummaryMm(ai.summaryMm || '');
      setUsageMm(ai.sensesMm?.[0]?.usageMm || '');
      const nextJp = ai.defsJp && ai.defsJp.length > 0 ? ai.defsJp : jpDefs;
      setDefsPairs(nextJp.map((jp, i) => ({ jp, mm: ai.defsMm?.[i] || '' })));
      if (ai.examples && ai.examples.length > 0) {
        setExamples(ai.examples.map((e) => ({ jp: e.jp, mm: e.mm, tag: e.tag })));
      }
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'AI error');
    } finally {
      setAiGenerating(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setErrorMsg('');
    try {
      const cleanDefs = defsPairs.filter((d) => d.jp.trim());
      const res = await saveAdminWordEdit(word.id, {
        summaryMm,
        usageMm,
        defsJp: cleanDefs.map((d) => d.jp.trim()),
        defsMm: cleanDefs.map((d) => d.mm.trim()),
        examples: examples.filter((e) => e.jp.trim() && e.mm.trim()),
      });
      if (!res.ok || !res.aiEnriched) {
        setErrorMsg(res.error || 'သိမ်းဆည်းမှု မအောင်မြင်ပါ။');
        return;
      }
      if (summaryMm.trim()) {
        setCachedDirectMm(word.kanji, summaryMm.trim());
      }
      await cacheWordDetailOffline({
        ...word,
        summaryMm: summaryMm.trim(),
        defsJp: res.aiEnriched.defsJp,
        aiEnriched: res.aiEnriched,
      });
      onSaved(res.aiEnriched, summaryMm.trim());
      onClose();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-3 sm:p-5">
      <div className="w-full max-w-4xl max-h-[92vh] flex flex-col rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50 dark:bg-slate-900">
          <div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold font-jp text-slate-900 dark:text-white">
                {word.kanji}
              </span>
              <span className="text-sm font-jp text-rose-600 dark:text-rose-400">
                （{word.kana}）
              </span>
              <span className="px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 text-[11px] font-bold font-mm">
                Admin ပြင်ဆင်မှု
              </span>
            </div>
            <p className="text-xs text-slate-500 font-mm mt-0.5">
              ဤနေရာတွင် ပြင်ဆင်သိမ်းဆည်းသမျှသည် Database ထဲ အပြီးသိမ်းမည်ဖြစ်ပြီး နောက်တစ်ကြိမ် Release ထုတ်လျှင် Client ဖုန်းအားလုံးသို့ ရောက်ရှိပါမည်။
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={aiGenerating}
              onClick={() => void handleAiFill()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-rose-600 hover:opacity-95 text-white px-3.5 py-2 text-xs font-bold shadow-xs cursor-pointer disabled:opacity-50 font-mm"
            >
              {aiGenerating ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Gemini AI ထုတ်နေသည်...
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  Gemini AI ဖြင့် အော်တိုဖြည့်မည်
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Form Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {errorMsg && (
            <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300 font-mm">
              ⚠️ {errorMsg}
            </div>
          )}

          {/* 1. Primary Myanmar Meaning */}
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 font-mm">
              ၁။ အဓိက မြန်မာအဓိပ္ပာယ် (🇲🇲 အဓိပ္ပာယ်တစ်ခုထက်ပိုလျှင် 「၊」ဖြင့်ခြားပါ)
            </label>
            <input
              type="text"
              value={summaryMm}
              onChange={(e) => setSummaryMm(e.target.value)}
              placeholder="ဥပမာ - ယားကျိကျိဖြစ်ခြင်း၊ ကလိထိုးခံရ၍ယားခြင်း၊ ရှက်ကိုးရှက်ကန်းဖြစ်ခြင်း"
              className="w-full rounded-2xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-2.5 text-sm font-bold font-mm focus:outline-none focus:border-sky-500"
            />
          </div>

          {/* 2. Usage Note */}
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 font-mm">
              ၂။ အသုံးအနှုန်း မှတ်စု (💡 Usage Note — မထည့်လိုပါက အလွတ်ထားနိုင်သည်)
            </label>
            <textarea
              rows={2}
              value={usageMm}
              onChange={(e) => setUsageMm(e.target.value)}
              placeholder="ဥပမာ - ခန်းဂျိ 擽ったい ထက် ဟိရဂန くすぐったい ဖြင့်သာ အရေးများသည်။"
              className="w-full rounded-2xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-2 text-xs sm:text-sm font-mm focus:outline-none focus:border-sky-500"
            />
          </div>

          {/* 3. Definitions (JP -> MM) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-200 font-mm">
                ၃။ ဂျပန်–ဂျပန် အဘိဓာန် (国語辞典) ရှင်းလင်းချက်နှင့် မြန်မာဘာသာပြန်များ
              </label>
              <button
                type="button"
                onClick={() => setDefsPairs((p) => [...p, { jp: '', mm: '' }])}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer font-mm"
              >
                <Plus className="w-3.5 h-3.5" /> ဖွင့်ဆိုချက် ထပ်ထည့်မည်
              </button>
            </div>

            <div className="space-y-3">
              {defsPairs.map((pair, idx) => (
                <div
                  key={idx}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 p-3 space-y-2"
                >
                  <div className="flex items-start gap-2">
                    <span className="text-xs font-bold text-rose-500 mt-2">#{idx + 1}</span>
                    <input
                      type="text"
                      value={pair.jp}
                      onChange={(e) =>
                        setDefsPairs((prev) =>
                          prev.map((it, i) => (i === idx ? { ...it, jp: e.target.value } : it))
                        )
                      }
                      placeholder="ဂျပန်–ဂျပန် ဖွင့်ဆိုချက် (国語辞典)"
                      className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-sm font-jp focus:outline-none focus:border-sky-500"
                    />
                    <button
                      type="button"
                      onClick={() => setDefsPairs((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="pl-6">
                    <textarea
                      rows={2}
                      value={pair.mm}
                      onChange={(e) =>
                        setDefsPairs((prev) =>
                          prev.map((it, i) => (i === idx ? { ...it, mm: e.target.value } : it))
                        )
                      }
                      placeholder="စာဆန်သော မြန်မာအဘိဓာန်ဘာသာပြန် (ဥပမာ - ...ခြင်း။ / ...သည်။)"
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-sm font-mm focus:outline-none focus:border-sky-500"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 4. Example Sentences */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-200 font-mm">
                ၄။ ဂျပန်–မြန်မာ ဥပမာစာကြောင်းများ ({examples.length} ကြောင်း)
              </label>
              <button
                type="button"
                onClick={() => setExamples((p) => [{ jp: '', mm: '', tag: 'Admin စိစစ်ပြီး' }, ...p])}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer font-mm"
              >
                <Plus className="w-3.5 h-3.5" /> ဥပမာအသစ် ထည့်မည်
              </button>
            </div>

            <div className="space-y-2">
              {examples.map((ex, idx) => (
                <div
                  key={idx}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 p-2.5 flex items-start gap-2"
                >
                  <span className="text-xs font-bold text-slate-400 mt-2 w-5">{idx + 1}.</span>
                  <div className="flex-1 space-y-1.5">
                    <input
                      type="text"
                      value={ex.jp}
                      onChange={(e) =>
                        setExamples((prev) =>
                          prev.map((it, i) => (i === idx ? { ...it, jp: e.target.value } : it))
                        )
                      }
                      placeholder="ဂျပန် ဥပမာဝါကျ"
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-sm font-jp focus:outline-none focus:border-sky-500"
                    />
                    <input
                      type="text"
                      value={ex.mm}
                      onChange={(e) =>
                        setExamples((prev) =>
                          prev.map((it, i) => (i === idx ? { ...it, mm: e.target.value } : it))
                        )
                      }
                      placeholder="မြန်မာဘာသာပြန်"
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-sm font-mm text-rose-700 dark:text-rose-300 focus:outline-none focus:border-sky-500"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setExamples((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer mt-1"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-bold cursor-pointer font-mm"
          >
            ပိတ်မည်
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2.5 text-xs font-extrabold shadow-xs cursor-pointer disabled:opacity-50 font-mm"
          >
            {saving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                သိမ်းဆည်းနေသည်...
              </>
            ) : (
              <>
                <Save className="w-4 h-4" />
                Database ထဲ အပြီးသိမ်းမည်
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
