import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  Loader2,
  Pencil,
  Play,
  Plus,
  Share2,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  generateAdminGrammarAi,
  isLocalAdminServer,
  saveAdminGrammarEdit,
} from '../lib/adminApi';
import { translateSentencesViaServerAi } from '../lib/aiTranslate';
import { fetchKanjiDetail } from '../lib/api';
import { speakJapanese } from '../lib/furigana';
import { fetchMassifExamples } from '../lib/jpNativeSources';
import { isKanji, kanaToMyanmarPhonetic } from '../lib/kana';
import type { AppSettings, GrammarPoint, KanjiDetail } from '../types';
import { MyanmarFlagIcon } from './Flags';
import { KanjiTabContent } from './word/KanjiTabContent';
import { type PhraseItem, PhrasesTabContent } from './word/PhrasesTabContent';

type GrammarTab = 'grammar' | 'kanji' | 'phrases';

interface GrammarDetailViewProps {
  grammar: GrammarPoint;
  settings: AppSettings;
  onInspectKanji: (literal: string) => void;
  onQuickSearch: (query: string) => void;
  onBackMobile?: () => void;
  onUpdatedGrammar?: (updated: GrammarPoint) => void;
}

export const GrammarDetailView: React.FC<GrammarDetailViewProps> = ({
  grammar,
  settings,
  onInspectKanji,
  onQuickSearch,
  onBackMobile,
  onUpdatedGrammar,
}) => {
  const isAdmin = isLocalAdminServer();

  const [activeTab, setActiveTab] = useState<GrammarTab>('grammar');
  const [kanjiDetails, setKanjiDetails] = useState<KanjiDetail[]>([]);
  const [extraExamples, setExtraExamples] = useState<PhraseItem[]>([]);
  const [loadingMore, setLoadingMore] = useState(false);
  const [retryingExamples, setRetryingExamples] = useState(false);
  const [sentenceNotice, setSentenceNotice] = useState('');
  const [hasMoreExamples, setHasMoreExamples] = useState(true);

  const [aiGenerating, setAiGenerating] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<GrammarPoint>(grammar);
  const [saving, setSaving] = useState(false);

  const cleanPattern = useMemo(
    () =>
      grammar.pattern
        .replace(/[〜～（）()／/]/g, ' ')
        .trim()
        .split(/\s+/)[0] || grammar.pattern.replace(/[〜～]/g, ''),
    [grammar.pattern]
  );

  useEffect(() => {
    setActiveTab('grammar');
    setExtraExamples([]);
    setSentenceNotice('');
    setHasMoreExamples(true);
    setEditing(false);
    setDraft(grammar);

    // Extract Kanji characters in pattern (or kana fallback) just like WordDetailView!
    const kanjiChars = Array.from(new Set(Array.from(grammar.pattern).filter(isKanji)));
    if (kanjiChars.length === 0) {
      setKanjiDetails([]);
      return;
    }

    let cancelled = false;
    void Promise.all(kanjiChars.map((lit) => fetchKanjiDetail(lit))).then((list) => {
      if (!cancelled) {
        setKanjiDetails(list.filter((k): k is KanjiDetail => Boolean(k)));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [grammar]);

  const allExamples: PhraseItem[] = useMemo(() => {
    const seen = new Set<string>();
    const out: PhraseItem[] = [];
    for (const ex of grammar.examples || []) {
      if (ex.jp && !seen.has(ex.jp)) {
        seen.add(ex.jp);
        out.push({
          jp: ex.jp,
          mm: ex.mm || '',
          tag: 'သဒ္ဒါဥပမာ',
        });
      }
    }
    for (const ex of extraExamples) {
      if (ex.jp && !seen.has(ex.jp)) {
        seen.add(ex.jp);
        out.push(ex);
      }
    }
    return out;
  }, [grammar.examples, extraExamples]);

  const handleLoadMoreExamples = async () => {
    if (!cleanPattern) return;
    setLoadingMore(true);
    setSentenceNotice('');
    try {
      const seen = new Set(allExamples.map((e) => e.jp));
      const { items: fresh, totalAvailable } = await fetchMassifExamples(
        cleanPattern,
        grammar.kana,
        seen,
        10
      );

      if (fresh.length === 0) {
        setHasMoreExamples(false);
        return;
      }

      const { items: translated, serverError } = await translateSentencesViaServerAi(
        0,
        fresh.map((jp) => ({ jp, tag: 'ဂျပန်အသုံးဝါကျ' }))
      );
      const items: PhraseItem[] = fresh.map((jp, idx) => {
        const hit =
          translated.find((t) => t.jp === jp) ||
          (translated[idx]?.mm ? translated[idx] : undefined);
        return {
          jp,
          mm: hit?.mm || '',
          tag: 'ဂျပန်အသုံးဝါကျ',
        };
      });
      if (serverError && items.some((it) => !it.mm)) {
        setSentenceNotice(serverError);
      }
      setExtraExamples((prev) => [...prev, ...items]);
      setHasMoreExamples(totalAvailable > fresh.length);
    } finally {
      setLoadingMore(false);
    }
  };

  const handleRetryMissingExamples = async () => {
    const missing = extraExamples.filter((e) => e.jp && !e.mm.trim());
    if (missing.length === 0) return;
    setRetryingExamples(true);
    setSentenceNotice('');
    try {
      const { items: translated, serverError } = await translateSentencesViaServerAi(
        0,
        missing.map((e) => ({ jp: e.jp, tag: e.tag }))
      );
      const map = new Map<string, string>();
      translated.forEach((t) => {
        if (t.jp && t.mm) map.set(t.jp, t.mm);
      });
      if (map.size > 0) {
        setExtraExamples((prev) =>
          prev.map((item) => (!item.mm && map.has(item.jp) ? { ...item, mm: map.get(item.jp)! } : item))
        );
      }
      if (serverError && map.size < missing.length) {
        setSentenceNotice(serverError);
      }
    } finally {
      setRetryingExamples(false);
    }
  };

  const handleShare = async () => {
    const text = `${grammar.pattern} (JLPT N${grammar.jlpt})\n接続: ${grammar.formationJp}\n${grammar.meaningMm}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: grammar.pattern, text });
        return;
      } catch {
        // Ignore
      }
    }
    await navigator.clipboard?.writeText(text).catch(() => {});
  };

  const handleAiEnrich = async () => {
    setAiGenerating(true);
    try {
      const res = await generateAdminGrammarAi(grammar.id);
      if (res.ok && res.item) {
        onUpdatedGrammar?.(res.item);
      }
    } finally {
      setAiGenerating(false);
    }
  };

  const handleSaveEdit = async () => {
    setSaving(true);
    try {
      const res = await saveAdminGrammarEdit(draft.id, draft);
      if (res.ok && res.item) {
        onUpdatedGrammar?.(res.item);
        setEditing(false);
      }
    } finally {
      setSaving(false);
    }
  };

  const mmPhonetic = grammar.kana ? kanaToMyanmarPhonetic(grammar.kana) : '';

  const tabs: Array<{ id: GrammarTab; labelJp: string; labelMm: string }> = [
    { id: 'grammar', labelJp: '文法', labelMm: 'သဒ္ဒါ' },
    { id: 'kanji', labelJp: '漢字', labelMm: `ခန်းဂျိ (${kanjiDetails.length})` },
    { id: 'phrases', labelJp: '例文', labelMm: `ဥပမာ (${allExamples.length})` },
  ];

  return (
    <div className="surface-card rounded-3xl overflow-hidden mb-6 animate-card-in">
      {/* Top Action Bar — Identical to WordDetailView */}
      <div className="px-5 sm:px-6 py-3.5 bg-white/50 dark:bg-slate-900/50 border-b border-slate-900/[0.06] dark:border-white/[0.08] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {onBackMobile && (
            <button
              type="button"
              onClick={onBackMobile}
              className="lg:hidden p-1.5 -ml-1 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
              title="နောက်သို့"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
          )}
          <span className="text-lg font-bold font-jp text-slate-900 dark:text-white truncate">
            {grammar.pattern}
          </span>
          <span className="shrink-0 px-2.5 py-0.5 rounded-lg bg-rose-500/12 ring-1 ring-rose-500/25 text-rose-700 dark:text-rose-300 text-[11px] font-extrabold tabular-nums">
            N{grammar.jlpt}
          </span>
          <span className="shrink-0 px-2 py-0.5 rounded-lg bg-violet-500/10 ring-1 ring-violet-500/25 text-violet-700 dark:text-violet-300 text-[11px] font-bold font-jp">
            文法
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {isAdmin && (
            <>
              <button
                type="button"
                disabled={aiGenerating}
                onClick={() => void handleAiEnrich()}
                className="inline-flex items-center gap-1 rounded-xl bg-violet-100 dark:bg-violet-950/70 hover:bg-violet-200 text-violet-800 dark:text-violet-300 px-2.5 py-1.5 text-xs font-bold cursor-pointer disabled:opacity-50 font-mm"
                title="Gemini AI ဖြင့် ရှင်းလင်းချက်နှင့် ဥပမာ ၅ ကြောင်း ဖြည့်ရန်"
              >
                {aiGenerating ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span className="hidden sm:inline">
                  {aiGenerating ? 'AI ရေးနေသည်...' : 'AI ဖြည့်မည်'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setDraft({ ...grammar, examples: [...grammar.examples] });
                  setEditing((e) => !e);
                  setActiveTab('grammar');
                }}
                className="inline-flex items-center gap-1 rounded-xl bg-amber-100 dark:bg-amber-950/70 hover:bg-amber-200 text-amber-800 dark:text-amber-300 px-2.5 py-1.5 text-xs font-bold mr-1 cursor-pointer font-mm"
                title="သဒ္ဒါရှင်းလင်းချက် ကိုယ်တိုင်ပြင်ရန် (Admin)"
              >
                <Pencil className="w-3.5 h-3.5" />
                ပြင်မည်
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => speakJapanese(cleanPattern, settings.ttsSpeed)}
            className="p-2 rounded-full hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
            title="အသံထွက်"
          >
            <Play className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => void handleShare()}
            className="p-2 rounded-full hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
            title="မျှဝေရန်"
          >
            <Share2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Segmented Tab Bar — Identical to WordDetailView */}
      <div className="grid grid-flow-col auto-cols-fr border-b border-slate-900/[0.06] dark:border-white/[0.08] bg-slate-900/[0.02] dark:bg-white/[0.02] tabular-nums">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`py-3.5 px-2 text-center border-b-2 cursor-pointer ${
              activeTab === t.id
                ? 'border-rose-500 text-slate-900 dark:text-slate-50 font-extrabold bg-white/80 dark:bg-slate-900/70 shadow-[inset_0_1px_0_rgba(255,255,255,0.6)]'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 font-semibold'
            }`}
          >
            <div className="text-xs font-jp tracking-wider">{t.labelJp}</div>
            <div className="text-[11px] font-mm opacity-85">{t.labelMm}</div>
          </button>
        ))}
      </div>

      {/* Tab 1: Grammar Meaning & Formation — Identical typography & spacing to WordTabContent */}
      {activeTab === 'grammar' &&
        (editing ? (
          <div className="p-6 sm:p-8 space-y-4 animate-card-in">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="text-xs font-bold text-slate-500 font-mm">
                  သဒ္ဒါပုံစံ (Pattern)
                </label>
                <input
                  type="text"
                  value={draft.pattern}
                  onChange={(e) => setDraft({ ...draft, pattern: e.target.value })}
                  className="w-full mt-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-jp"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-500 font-mm">JLPT Level</label>
                <select
                  value={draft.jlpt}
                  onChange={(e) => setDraft({ ...draft, jlpt: Number(e.target.value) })}
                  className="w-full mt-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-bold"
                >
                  {[5, 4, 3, 2, 1].map((n) => (
                    <option key={n} value={n}>
                      JLPT N{n}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-slate-500 font-mm">
                ဆက်သွယ်တည်ဆောက်ပုံ (接続)
              </label>
              <input
                type="text"
                value={draft.formationJp}
                onChange={(e) => setDraft({ ...draft, formationJp: e.target.value })}
                className="w-full mt-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-jp"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-slate-500 font-mm">
                မြန်မာအဓိပ္ပာယ် အတိုချုပ်
              </label>
              <input
                type="text"
                value={draft.meaningMm}
                onChange={(e) => setDraft({ ...draft, meaningMm: e.target.value })}
                className="w-full mt-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-mm"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-slate-500 font-mm">
                အသုံးပြုပုံ ရှင်းလင်းချက် (မြန်မာ)
              </label>
              <textarea
                rows={3}
                value={draft.explanationMm}
                onChange={(e) => setDraft({ ...draft, explanationMm: e.target.value })}
                className="w-full mt-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-mm"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-500 font-mm">
                  ဥပမာဝါကျများ (例文)
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      examples: [...draft.examples, { jp: '', mm: '' }],
                    })
                  }
                  className="inline-flex items-center gap-1 text-xs font-bold text-rose-600 cursor-pointer font-mm"
                >
                  <Plus className="w-3.5 h-3.5" />
                  ဝါကျထပ်ထည့်မည်
                </button>
              </div>
              {draft.examples.map((ex, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 p-2.5 space-y-1.5"
                >
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={ex.jp}
                      onChange={(e) => {
                        const next = [...draft.examples];
                        next[idx] = { ...next[idx], jp: e.target.value };
                        setDraft({ ...draft, examples: next });
                      }}
                      placeholder="ဂျပန်ဝါကျ..."
                      className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs font-jp"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          examples: draft.examples.filter((_, i) => i !== idx),
                        })
                      }
                      className="p-1.5 text-rose-500 hover:bg-rose-500/10 rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <input
                    type="text"
                    value={ex.mm}
                    onChange={(e) => {
                      const next = [...draft.examples];
                      next[idx] = { ...next[idx], mm: e.target.value };
                      setDraft({ ...draft, examples: next });
                    }}
                    placeholder="မြန်မာဘာသာပြန်..."
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mm"
                  />
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="rounded-xl px-4 py-2 text-xs font-bold border border-slate-300 dark:border-slate-700 cursor-pointer font-mm"
              >
                ပယ်ဖျက်
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveEdit()}
                className="rounded-xl bg-rose-600 hover:bg-rose-700 text-white px-5 py-2 text-xs font-extrabold cursor-pointer font-mm"
              >
                {saving ? 'သိမ်းနေသည်...' : 'သိမ်းဆည်းမည်'}
              </button>
            </div>
          </div>
        ) : (
          <div className="p-6 sm:p-8 space-y-8 animate-card-in">
            {/* Large Headword — Identical to WordTabContent */}
            <div className="space-y-1.5">
              <div className="text-3xl sm:text-4xl font-bold font-jp text-slate-900 dark:text-slate-50 tracking-tight">
                {grammar.pattern}
              </div>
              {grammar.kana && (
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-jp text-slate-500 dark:text-slate-400">
                    {grammar.kana}
                  </span>
                  {settings.showMmPhonetic && mmPhonetic && (
                    <span className="text-rose-600 dark:text-rose-400 font-mm font-medium">
                      • {mmPhonetic}
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* 1. 接続 (Formation Rule) */}
            {grammar.formationJp && (
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-amber-600 dark:text-amber-400 font-mm">
                  ဆက်သွယ်တည်ဆောက်ပုံ (接続)
                </h3>
                <div className="rounded-2xl bg-slate-900/[0.03] dark:bg-white/[0.04] ring-1 ring-slate-900/[0.06] dark:ring-white/[0.08] px-4 py-3 text-sm sm:text-base font-bold font-jp text-slate-900 dark:text-slate-100 leading-relaxed">
                  {grammar.formationJp}
                </div>
              </div>
            )}

            {/* 2. မြန်မာအဓိပ္ပာယ် & အသုံးပြုပုံ — Identical to WordTabContent */}
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-amber-600 dark:text-amber-400 font-mm">
                မြန်မာအဓိပ္ပာယ် (ဂျပန် → မြန်မာ တိုက်ရိုက်)
              </h3>

              <div className="flex flex-wrap gap-1.5">
                <span className="px-2.5 py-1 rounded-xl bg-slate-900/[0.04] dark:bg-white/[0.06] ring-1 ring-slate-900/[0.05] dark:ring-white/[0.08] text-xs font-semibold text-slate-600 dark:text-slate-300 font-mm">
                  JLPT N{grammar.jlpt} သဒ္ဒါပုံစံ (文法)
                </span>
              </div>

              {grammar.meaningMm && (
                <div className="flex items-start gap-2.5 pt-1">
                  <div className="mt-1.5">
                    <MyanmarFlagIcon />
                  </div>
                  <div className="text-lg font-bold text-slate-900 dark:text-white font-mm leading-relaxed">
                    {grammar.meaningMm}
                  </div>
                </div>
              )}

              {grammar.explanationMm && (
                <div className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 font-mm bg-amber-500/[0.07] dark:bg-amber-500/[0.1] ring-1 ring-amber-500/20 shadow-[inset_0_1px_0_rgba(255,255,255,0.4)] rounded-2xl p-4 leading-relaxed">
                  💡 {grammar.explanationMm}
                </div>
              )}
            </div>

            {/* 3. 文法解説 & Quick Examples Preview */}
            {grammar.nuanceJp && (
              <div className="space-y-2.5">
                <h3 className="text-sm font-semibold text-amber-600 dark:text-amber-400 font-mm">
                  ဂျပန်သဒ္ဒါ အနှစ်ချုပ် (文法解説)
                </h3>
                <div className="rounded-2xl bg-slate-900/[0.02] dark:bg-white/[0.03] ring-1 ring-slate-900/[0.05] dark:ring-white/[0.07] p-4 flex items-start gap-2.5 text-sm sm:text-base">
                  <span className="w-2 h-2 rounded-full bg-rose-500 ring-4 ring-rose-500/15 mt-2 shrink-0" />
                  <span className="font-jp text-slate-900 dark:text-slate-100 leading-relaxed">
                    {grammar.nuanceJp}
                  </span>
                </div>
              </div>
            )}

            {allExamples.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-amber-600 dark:text-amber-400 font-mm">
                    အသုံးပြုပုံ ဥပမာဝါကျများ (例文)
                  </h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab('phrases')}
                    className="text-xs font-bold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer font-mm"
                  >
                    ဥပမာအားလုံးနှင့် ထပ်တိုးဝါကျများ ကြည့်ရန် →
                  </button>
                </div>
                <ul className="space-y-3">
                  {allExamples.slice(0, 4).map((ex, idx) => (
                    <li
                      key={idx}
                      className="rounded-2xl bg-slate-900/[0.02] dark:bg-white/[0.03] ring-1 ring-slate-900/[0.05] dark:ring-white/[0.07] p-4 space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-jp text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 leading-relaxed">
                          {idx + 1}. {ex.jp}
                        </span>
                        <button
                          type="button"
                          onClick={() => speakJapanese(ex.jp, settings.ttsSpeed)}
                          className="p-1.5 rounded-full hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-500 shrink-0 cursor-pointer"
                          title="အသံထွက်"
                        >
                          <Play className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      {ex.mm && (
                        <div className="text-xs sm:text-sm font-mm text-rose-600 dark:text-rose-400 leading-relaxed">
                          {ex.mm}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        ))}

      {/* Tab 2: Kanji Stroke Orders — Reuses exact KanjiTabContent */}
      {activeTab === 'kanji' && (
        <KanjiTabContent kanjiDetails={kanjiDetails} onInspectKanji={onInspectKanji} />
      )}

      {/* Tab 3: Example Sentences + Load 10 More — Reuses exact PhrasesTabContent */}
      {activeTab === 'phrases' && (
        <PhrasesTabContent
          headword={cleanPattern}
          examples={allExamples}
          translating={aiGenerating || retryingExamples}
          loadingMore={loadingMore}
          notice={sentenceNotice}
          hasMore={hasMoreExamples}
          ttsSpeed={settings.ttsSpeed}
          onLoadMore={() => void handleLoadMoreExamples()}
          onRetryMissing={() => void handleRetryMissingExamples()}
          onQuickSearch={onQuickSearch}
        />
      )}
    </div>
  );
};
