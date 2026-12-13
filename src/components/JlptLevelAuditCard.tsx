import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Globe,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react';
import {
  applyJlptLevelAudit,
  fetchJlptLevelAudit,
  type FullJlptAuditResponse,
  type JlptCategoryAudit,
  syncJlptReferenceSources,
} from '../lib/adminApi';

interface JlptLevelAuditCardProps {
  onApplied?: () => void;
}

const LEVELS: Array<5 | 4 | 3 | 2 | 1> = [5, 4, 3, 2, 1];

function fmtLevel(lvl: number | null): string {
  return lvl ? `N${lvl}` : 'Non-JLPT';
}

export const JlptLevelAuditCard: React.FC<JlptLevelAuditCardProps> = ({ onApplied }) => {
  const [audit, setAudit] = useState<FullJlptAuditResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [applyingTarget, setApplyingTarget] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [expandedCat, setExpandedCat] = useState<'kanji' | 'vocab' | 'grammar' | null>(null);

  const handleCheck = async () => {
    setLoading(true);
    setMessage('');
    try {
      const res = await fetchJlptLevelAudit();
      if (res?.ok) {
        setAudit(res);
      } else {
        setMessage(`⚠️ ${res?.error || 'JLPT Level စစ်ဆေး၍ မရပါ'}`);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void handleCheck();
  }, []);

  const handleSyncSources = async () => {
    setSyncing(true);
    setMessage('');
    try {
      const res = await syncJlptReferenceSources();
      if (res.ok && res.audit) {
        setAudit(res.audit);
        setMessage(
          `✓ GitHub မှ နောက်ဆုံး JLPT စာရင်းများ (${(res.synced || []).join(' + ')}) Sync ဆွဲစစ်ဆေးပြီးပါပြီ!`
        );
      } else {
        setMessage(`⚠️ ${res.error || 'GitHub Sync မအောင်မြင်ပါ'}`);
      }
    } finally {
      setSyncing(false);
    }
  };

  const handleApply = async (targets: Array<'kanji' | 'vocab' | 'grammar'>, key: string) => {
    setApplyingTarget(key);
    setMessage('');
    try {
      const res = await applyJlptLevelAudit(targets);
      if (res.ok && res.audit) {
        setAudit(res.audit);
        const parts: string[] = [];
        if (res.updatedKanji) parts.push(`ခန်းဂျိ ${res.updatedKanji.toLocaleString()} လုံး`);
        if (res.updatedVocab) parts.push(`စကားလုံး ${res.updatedVocab.toLocaleString()} လုံး`);
        if (res.updatedGrammar) parts.push(`သဒ္ဒါ ${res.updatedGrammar.toLocaleString()} ခု`);
        setMessage(
          parts.length > 0
            ? `✓ အောင်မြင်စွာ အပ်ပဒိတ်လုပ်ပြီးပါပြီ — ${parts.join(' • ')} (Backup: ${res.backupFile || 'saved'} • ဘာသာပြန်များ မပျက်ပါ)`
            : '✓ အားလုံး မှန်ကန်နေပြီးဖြစ်ပါသည်!'
        );
        onApplied?.();
      } else {
        setMessage(`⚠️ ${res.error || 'JLPT Level ပြင်ဆင်၍ မရပါ'}`);
      }
    } finally {
      setApplyingTarget(null);
    }
  };

  const categories: Array<{
    key: 'kanji' | 'vocab' | 'grammar';
    title: string;
    subtitle: string;
    data: JlptCategoryAudit;
  }> = audit
    ? [
        {
          key: 'kanji',
          title: '漢字 ခန်းဂျိ Level',
          subtitle: 'Official JEES (KANJIDIC2) + OpenJLPT',
          data: audit.kanji,
        },
        {
          key: 'vocab',
          title: '単語 စကားလုံး Level',
          subtitle: 'OpenJLPT (JMdict ID) + Strict Reading',
          data: audit.vocab,
        },
        {
          key: 'grammar',
          title: '文法 သဒ္ဒါ Level',
          subtitle: 'OpenJLPT N5–N1 Grammar Reference',
          data: audit.grammar,
        },
      ]
    : [];

  return (
    <div className="rounded-2xl border border-sky-200 dark:border-sky-900/60 bg-sky-50/35 dark:bg-sky-950/15 p-4 space-y-4">
      {/* Header & Top Action Buttons */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-bold text-sky-950 dark:text-sky-200 flex items-center gap-1.5 font-mm">
            <ShieldCheck className="w-4 h-4 text-sky-600" />
            ၃(ခ)။ JLPT Level မှန်/မမှန် စစ်ဆေး & ခလုတ်တစ်ချက်တည်း အပ်ပဒိတ်စင်တာ (ခန်းဂျိ • စကားလုံး • သဒ္ဒါ)
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mm mt-0.5">
            Python ဖွင့်စရာမလိုဘဲ App ထဲမှတိုက်ရိုက် စစ်ဆေးပြင်ဆင်နိုင်သည် — မြန်မာဘာသာပြန်များ လုံးဝမပျက်ဘဲ Backup အော်တိုသိမ်းပေးပါသည်။
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={loading || syncing || Boolean(applyingTarget)}
            onClick={() => void handleCheck()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white dark:bg-slate-900 border border-sky-300 dark:border-sky-700 hover:bg-sky-50 text-sky-900 dark:text-sky-200 px-3 py-1.5 text-xs font-bold cursor-pointer disabled:opacity-50 font-mm"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            {loading ? 'စစ်ဆေးနေသည်...' : 'Level များ ပြန်စစ်မည်'}
          </button>

          <button
            type="button"
            disabled={syncing || loading || Boolean(applyingTarget)}
            onClick={() => void handleSyncSources()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 text-slate-800 dark:text-slate-200 px-3 py-1.5 text-xs font-bold cursor-pointer disabled:opacity-50 font-mm"
          >
            <Globe className={`w-3.5 h-3.5 text-sky-600 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'GitHub မှ ဆွဲနေသည်...' : 'GitHub JLPT စာရင်းအသစ် Sync စစ်မည်'}
          </button>
        </div>
      </div>

      {/* 3 Category Audit Cards */}
      {audit && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {categories.map(({ key, title, subtitle, data }) => {
            const hasDiff = data.mismatchesCount > 0;
            const isExpanded = expandedCat === key;
            return (
              <div
                key={key}
                className={`rounded-2xl border p-3.5 space-y-2.5 bg-white/95 dark:bg-slate-900/80 ${
                  hasDiff
                    ? 'border-amber-300 dark:border-amber-800/80'
                    : 'border-emerald-200 dark:border-emerald-900/60'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-extrabold text-slate-900 dark:text-white font-mm">
                      {title}
                    </div>
                    <div className="text-[10px] text-slate-500 font-mono">{subtitle}</div>
                  </div>
                  {hasDiff ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 shrink-0 font-mm">
                      <AlertTriangle className="w-3 h-3" />
                      ပြင်ရန် {data.mismatchesCount.toLocaleString()}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 shrink-0 font-mm">
                      <CheckCircle2 className="w-3 h-3" />
                      မှန်ကန်ပြီး
                    </span>
                  )}
                </div>

                {/* N5 - N1 Before -> After Grid */}
                <div className="grid grid-cols-5 gap-1 text-center">
                  {LEVELS.map((lvl) => {
                    const before = data.beforeCounts[lvl];
                    const after = data.afterCounts[lvl];
                    const changed = before !== after;
                    return (
                      <div
                        key={lvl}
                        className={`rounded-lg px-1 py-1 border text-[10px] ${
                          changed
                            ? 'bg-amber-50/80 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/70'
                            : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200/70 dark:border-slate-700/70'
                        }`}
                      >
                        <div className="font-bold text-slate-500 dark:text-slate-400">N{lvl}</div>
                        <div className="font-extrabold text-slate-800 dark:text-slate-100">
                          {before.toLocaleString()}
                        </div>
                        {changed && (
                          <div className="text-[9px] font-bold text-amber-700 dark:text-amber-300">
                            →{after.toLocaleString()}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Breakdown + Preview Toggle + Individual Fix Button */}
                {hasDiff && (
                  <div className="space-y-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                    <div className="text-[10px] text-slate-600 dark:text-slate-400 font-mm flex flex-wrap gap-x-2 gap-y-0.5">
                      {data.fixLevelCount > 0 && (
                        <span>Level ပြောင်း: {data.fixLevelCount.toLocaleString()}</span>
                      )}
                      {data.addMissingCount > 0 && (
                        <span>ထပ်ဖြည့်: +{data.addMissingCount.toLocaleString()}</span>
                      )}
                      {data.removeBadCount > 0 && (
                        <span>မှားတွဲဖယ်: -{data.removeBadCount.toLocaleString()}</span>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-1.5">
                      <button
                        type="button"
                        onClick={() => setExpandedCat(isExpanded ? null : key)}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-sky-700 dark:text-sky-400 hover:underline cursor-pointer font-mm"
                      >
                        {isExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                        ဥပမာကြည့်ရန် ({data.samples.length})
                      </button>

                      <button
                        type="button"
                        disabled={Boolean(applyingTarget)}
                        onClick={() => void handleApply([key], key)}
                        className="inline-flex items-center gap-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white px-2.5 py-1 text-[11px] font-extrabold cursor-pointer disabled:opacity-50 font-mm"
                      >
                        {applyingTarget === key ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Wrench className="w-3 h-3" />
                        )}
                        ပြင်မည်
                      </button>
                    </div>

                    {isExpanded && data.samples.length > 0 && (
                      <div className="max-h-36 overflow-y-auto rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-2 flex flex-wrap gap-1.5">
                        {data.samples.map((s) => (
                          <span
                            key={String(s.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2 py-0.5 text-[11px]"
                          >
                            <span className="font-jp font-bold text-slate-900 dark:text-slate-100">
                              {s.label}
                            </span>
                            {s.reading && (
                              <span className="text-[10px] text-slate-400 font-jp">
                                ({s.reading})
                              </span>
                            )}
                            <span className="text-[10px] font-mono text-rose-500">
                              {fmtLevel(s.currentLevel)}
                            </span>
                            <ArrowRight className="w-2.5 h-2.5 text-slate-400" />
                            <span className="text-[10px] font-mono font-bold text-emerald-600 dark:text-emerald-400">
                              {fmtLevel(s.targetLevel)}
                            </span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Master 1-Click Fix All Button */}
      {audit && audit.totalMismatches > 0 && (
        <button
          type="button"
          disabled={Boolean(applyingTarget) || loading || syncing}
          onClick={() => void handleApply(['kanji', 'vocab', 'grammar'], 'all')}
          className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white py-2.5 px-4 text-xs font-extrabold cursor-pointer disabled:opacity-50 font-mm shadow-xs"
        >
          {applyingTarget === 'all' ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Backup သိမ်းပြီး JLPT Level များ အပ်ပဒိတ်လုပ်နေသည်...
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" />
              မကိုက်ညီသေးသမျှ အားလုံး ({audit.totalMismatches.toLocaleString()} ခု — ခန်းဂျိ + စကားလုံး + သဒ္ဒါ) ကို တစ်ခါတည်း အပ်ပဒိတ်လုပ်မည်
            </>
          )}
        </button>
      )}

      {audit && audit.totalMismatches === 0 && !message && (
        <div className="text-xs font-bold font-mm text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          ခန်းဂျိ၊ စကားလုံး နှင့် သဒ္ဒါ JLPT Level အားလုံး တရားဝင်စံနှုန်းနှင့် ၁၀၀% ကိုက်ညီနေပါသည်။
        </div>
      )}

      {message && (
        <div className="text-xs font-bold font-mm text-emerald-700 dark:text-emerald-300">
          {message}
        </div>
      )}
    </div>
  );
};
