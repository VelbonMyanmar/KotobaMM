import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Database,
  KeyRound,
  Loader2,
  Play,
  Rocket,
  ShieldCheck,
  Square,
  X,
} from 'lucide-react';
import {
  type AdminStatus,
  fetchAdminStatus,
  publishAdminRelease,
  saveAdminConfig,
  startAdminBatch,
  stopAdminBatch,
} from '../lib/adminApi';

interface AdminCenterModalProps {
  open: boolean;
  onClose: () => void;
}

export const AdminCenterModal: React.FC<AdminCenterModalProps> = ({ open, onClose }) => {
  const [status, setStatus] = useState<AdminStatus | null>(null);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [savingKey, setSavingKey] = useState(false);
  const [keyMessage, setKeyMessage] = useState('');
  const [batchGroup, setBatchGroup] = useState('N5');
  const [batchLimit, setBatchLimit] = useState(300);
  const [releaseNotes, setReleaseNotes] = useState(
    'အက်ဒမင် စိစစ်ပြင်ဆင်ထားသော AI မြန်မာဘာသာပြန်အသစ်များ ပါဝင်သော ဗားရှင်းသစ်။'
  );
  const [publishing, setPublishing] = useState(false);
  const [publishMsg, setPublishMsg] = useState('');

  useEffect(() => {
    if (!open) return;
    let timer: ReturnType<typeof setInterval> | null = null;
    const poll = async () => {
      const st = await fetchAdminStatus();
      if (st) setStatus(st);
    };
    void poll();
    timer = setInterval(() => void poll(), 2200);
    return () => {
      if (timer) clearInterval(timer);
    };
  }, [open]);

  if (!open) return null;

  const handleSaveKey = async () => {
    setSavingKey(true);
    setKeyMessage('');
    try {
      const res = await saveAdminConfig(apiKeyInput);
      if (res.ok) {
        setApiKeyInput('');
        setKeyMessage(
          `✓ API Key သိမ်းဆည်းပြီးပါပြီ (အလိုအလျောက် ချိတ်ဆက်ပြီး Model: ${res.detectedModel || 'auto'})`
        );
        const st = await fetchAdminStatus();
        if (st) setStatus(st);
      } else {
        setKeyMessage(`⚠️ ${res.error || 'Key သိမ်း၍မရပါ'}`);
      }
    } finally {
      setSavingKey(false);
    }
  };

  const handlePublish = async () => {
    setPublishing(true);
    setPublishMsg('');
    try {
      const res = await publishAdminRelease(releaseNotes);
      setPublishMsg(res.ok ? `✓ ${res.message}` : `⚠️ ${res.error}`);
    } finally {
      setPublishing(false);
    }
  };

  const bs = status?.batchState;
  const pct = bs && bs.total > 0 ? Math.round((bs.done * 100) / bs.total) : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-3 sm:p-6">
      <div className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-5 sm:p-6 space-y-5">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2 font-mm">
              <ShieldCheck className="w-5 h-5 text-amber-500" />
              KotobaMM အက်ဒမင် စင်တာ (Developer Localhost Only)
            </h2>
            <p className="text-xs text-slate-500 font-mm mt-0.5">
              ဤစင်တာသည် သင့်ကွန်ပျူတာ (`localhost`) တွင်သာ ပေါ်ပြီး သုံးစွဲသူဖုန်း APK ထဲတွင် လုံးဝမပေါ်ပါ။
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 1. Admin Gemini API Key (For Pre-Translation Only) */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5 font-mm">
              <KeyRound className="w-4 h-4 text-violet-600" />
              ၁။ Admin Gemini API Key (ကြိုတင်ဘာသာပြန်ရန်အတွက်သာ — 404 မတက်အောင် Model အော်တိုရွေးပေးသည်)
            </span>
            {status?.hasApiKey && (
              <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">
                Active: {status.maskedKey} {status.resolvedModel ? `(${status.resolvedModel})` : ''}
              </span>
            )}
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="password"
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              placeholder={
                status?.hasApiKey
                  ? 'API Key အသစ်ပြောင်းလိုမှသာ ထပ်ရိုက်ပါ...'
                  : 'Gemini API Key (AIzaSy...) ကို ဤနေရာတွင် ထည့်ပါ...'
              }
              className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-mono focus:outline-none focus:border-violet-500"
            />
            <button
              type="button"
              disabled={savingKey || !apiKeyInput.trim()}
              onClick={() => void handleSaveKey()}
              className="rounded-xl bg-violet-600 hover:bg-violet-700 text-white px-4 py-2 text-xs font-bold cursor-pointer disabled:opacity-50 font-mm"
            >
              {savingKey ? 'စစ်ဆေးနေသည်...' : 'API Key သိမ်းမည်'}
            </button>
          </div>
          {keyMessage && <div className="text-xs font-mm text-emerald-600">{keyMessage}</div>}
        </div>

        {/* 2. Bulk Gemini Pre-Translator into Database */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5 font-mm">
              <Database className="w-4 h-4 text-rose-600" />
              ၂။ Database ထဲသို့ AI (Gemini) ဖြင့် အစုလိုက် ကြိုတင်ဘာသာပြန်သိမ်းဆည်းစနစ်
            </span>
            <span className="text-xs font-bold text-emerald-600 font-mm">
              စိစစ်/AI သိမ်းပြီး စာလုံးပေါင်း: {(status?.summaryMmCount || 0).toLocaleString()} လုံး
            </span>
          </div>

          {/* Level Progress Pills */}
          {status?.levelCounts && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {status.levelCounts.map((lc) => (
                <div
                  key={lc.level}
                  className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700 p-2.5 text-center"
                >
                  <div className="text-xs font-extrabold text-rose-600">JLPT N{lc.level}</div>
                  <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 mt-0.5">
                    {lc.done.toLocaleString()} / {lc.total.toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={batchGroup}
              onChange={(e) => setBatchGroup(e.target.value)}
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-bold font-mm"
            >
              <option value="N5">JLPT N5 ဝေါဟာရများ</option>
              <option value="N4">JLPT N4 ဝေါဟာရများ</option>
              <option value="N3">JLPT N3 ဝေါဟာရများ</option>
              <option value="N2">JLPT N2 ဝေါဟာရများ</option>
              <option value="N1">JLPT N1 ဝေါဟာရများ</option>
              <option value="COMMON">အသုံးများ ဂျပန်စာလုံးများ</option>
            </select>

            <select
              value={batchLimit}
              onChange={(e) => setBatchLimit(Number(e.target.value))}
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-bold font-mm"
            >
              <option value={100}>တစ်ကြိမ်လျှင် ၁၀၀ လုံး</option>
              <option value={300}>တစ်ကြိမ်လျှင် ၃၀၀ လုံး</option>
              <option value={800}>တစ်ကြိမ်လျှင် ၈၀၀ လုံး</option>
              <option value={2000}>တစ်ကြိမ်လျှင် ၂,၀၀၀ လုံး</option>
            </select>

            {!bs?.running ? (
              <button
                type="button"
                disabled={!status?.hasApiKey}
                onClick={() => void startAdminBatch(batchGroup, batchLimit)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white px-4 py-2 text-xs font-bold cursor-pointer disabled:opacity-40 font-mm"
              >
                <Play className="w-3.5 h-3.5" />
                ကြိုတင်ဘာသာပြန် စတင်မည်
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void stopAdminBatch()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white px-4 py-2 text-xs font-bold cursor-pointer font-mm"
              >
                <Square className="w-3.5 h-3.5" />
                ခေတ္တရပ်မည်
              </button>
            )}
          </div>

          {bs && (bs.running || bs.done > 0) && (
            <div className="space-y-1.5 pt-1">
              <div className="flex justify-between text-xs font-mm text-slate-600 dark:text-slate-300">
                <span>
                  {bs.running ? `ဘာသာပြန်နေသည် (${bs.targetGroup}): ${bs.currentWord}` : 'ပြီးစီးပါပြီ'}
                </span>
                <span className="font-bold">
                  {bs.done} / {bs.total} ({pct}%)
                </span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-emerald-500 transition-all duration-300"
                  style={{ width: `${pct}%` }}
                />
              </div>
              {bs.lastError && (
                <div className="text-[11px] text-amber-600 font-mono">{bs.lastError}</div>
              )}
            </div>
          )}
        </div>

        {/* 3. 1-Click Build & Push Auto-Update to Client Phones */}
        <div className="rounded-2xl border-2 border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/30 dark:bg-emerald-950/15 p-4 space-y-3">
          <div className="text-xs font-bold text-emerald-900 dark:text-emerald-300 flex items-center gap-1.5 font-mm">
            <Rocket className="w-4 h-4 text-emerald-600" />
            ၃။ ပြင်ဆင်ပြီးသမျှကို APK အသစ်ထုတ်၍ Client ဖုန်းအားလုံးသို့ Auto-Update လွှင့်မည်
          </div>
          <input
            type="text"
            value={releaseNotes}
            onChange={(e) => setReleaseNotes(e.target.value)}
            placeholder="Update မှတ်စု ရေးရန်..."
            className="w-full rounded-xl border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-mm"
          />
          <button
            type="button"
            disabled={publishing}
            onClick={() => void handlePublish()}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white py-2.5 text-xs font-extrabold cursor-pointer disabled:opacity-50 font-mm"
          >
            {publishing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                APK Build လုပ်၍ GitHub Auto-Update သို့ တင်နေသည် (၁ မိနစ်ခန့် စောင့်ပါ)...
              </>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4" />
                APK အသစ်ထုတ်၍ GitHub Auto-Update သို့ တန်းတင်မည်
              </>
            )}
          </button>
          {publishMsg && <div className="text-xs font-bold font-mm text-emerald-700">{publishMsg}</div>}
        </div>
      </div>
    </div>
  );
};
