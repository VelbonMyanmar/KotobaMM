import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Database,
  KeyRound,
  Loader2,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Rocket,
  SearchCheck,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import {
  addAdminLexiconPack,
  type AdminAuditResult,
  type AdminStatus,
  deleteSavedAdminKey,
  fetchAdminAudit,
  fetchAdminStatus,
  publishAdminRelease,
  saveAdminConfig,
  startAdminBatch,
  stopAdminBatch,
  syncLatestCorpus,
  updateSavedAdminKey,
} from '../lib/adminApi';
import { JlptLevelAuditCard } from './JlptLevelAuditCard';

interface AdminCenterModalProps {
  open: boolean;
  onClose: () => void;
}

const MODEL_PRESETS = [
  { id: 'auto', label: '🔄 Auto-Rotate Models (Limit ပြည့်လျှင် နောက် Model အော်တိုပြောင်းမည်)' },
  { id: 'gemini-3-flash', label: '🚀 Gemini 3 Flash' },
  { id: 'gemini-3-pro', label: '💎 Gemini 3 Pro' },
  { id: 'gemini-2.5-pro', label: '💎 Gemini 2.5 Pro' },
  { id: 'gemini-2.5-flash', label: '⚡ Gemini 2.5 Flash' },
];

export const AdminCenterModal: React.FC<AdminCenterModalProps> = ({ open, onClose }) => {
  const [status, setStatus] = useState<AdminStatus | null>(null);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [keyLabelInput, setKeyLabelInput] = useState('');
  const [editingKeyId, setEditingKeyId] = useState<string | null>(null);
  const [editLabelVal, setEditLabelVal] = useState('');
  const [editKeyVal, setEditKeyVal] = useState('');

  const [selectedModel, setSelectedModel] = useState('auto');
  const [savingKey, setSavingKey] = useState(false);
  const [keyMessage, setKeyMessage] = useState('');

  const [batchGroup, setBatchGroup] = useState('ALL_DB');
  const [batchLimit, setBatchLimit] = useState(0);
  const [chunkSize, setChunkSize] = useState(60);

  const [releaseNotes, setReleaseNotes] = useState(
    'အက်ဒမင် စိစစ်ပြင်ဆင်ထားသော သဘာဝကျသည့် AI မြန်မာဘာသာပြန်အသစ်များ ပါဝင်သော ဗားရှင်းသစ်။'
  );
  const [publishing, setPublishing] = useState(false);
  const [publishMsg, setPublishMsg] = useState('');

  // Corpus Sync, DB Health Audit & Custom/AI Lexicon Pack Adder
  const [audit, setAudit] = useState<AdminAuditResult | null>(null);
  const [auditing, setAuditing] = useState(false);
  const [syncingCorpus, setSyncingCorpus] = useState(false);
  const [syncMsg, setSyncMsg] = useState('');
  const [packCategory, setPackCategory] = useState<'slang' | 'grammar' | 'kotowaza' | 'onomatopoeia'>('slang');
  const [packJlpt, setPackJlpt] = useState<number>(3);
  const [packItemsText, setPackItemsText] = useState('');
  const [addingPack, setAddingPack] = useState(false);
  const [packMsg, setPackMsg] = useState('');

  const handleRunAudit = async () => {
    setAuditing(true);
    try {
      const res = await fetchAdminAudit();
      if (res) setAudit(res);
    } finally {
      setAuditing(false);
    }
  };

  const refreshStatus = async (first = false) => {
    const st = await fetchAdminStatus();
    if (st) {
      setStatus(st);
      if (first) {
        if (st.preferredModel) setSelectedModel(st.preferredModel);
        if (st.chunkSize) setChunkSize(st.chunkSize);
      }
    }
  };

  useEffect(() => {
    if (!open) return;
    void refreshStatus(true);
    void handleRunAudit();
    const timer = setInterval(() => void refreshStatus(false), 2000);
    return () => clearInterval(timer);
  }, [open]);

  if (!open) return null;

  const handleAddKey = async () => {
    setSavingKey(true);
    setKeyMessage('');
    try {
      const res = await saveAdminConfig({
        geminiApiKey: apiKeyInput,
        keyLabel: keyLabelInput,
        preferredModel: selectedModel,
      });
      if (res.ok) {
        setApiKeyInput('');
        setKeyLabelInput('');
        setKeyMessage(`✓ API Key ထည့်သွင်းသိမ်းဆည်းပြီးပါပြီ (စုစုပေါင်း Key: ${res.savedKeysCount})`);
        await refreshStatus();
      } else {
        setKeyMessage(`⚠️ ${res.error || 'Key သိမ်း၍မရပါ'}`);
      }
    } finally {
      setSavingKey(false);
    }
  };

  const handleSelectActiveKey = async (id: string) => {
    await saveAdminConfig({ activeKeyId: id });
    setKeyMessage(
      id === 'auto_rotate'
        ? '✓ သိမ်းထားသော Key အားလုံး အလှည့်ကျ အော်တိုသုံးမည်'
        : '✓ ရွေးချယ်ထားသော Key သို့ ပြောင်းလိုက်ပါပြီ'
    );
    await refreshStatus();
  };

  const handleSaveEditedKey = async (id: string) => {
    await updateSavedAdminKey(id, {
      label: editLabelVal,
      key: editKeyVal.trim() || undefined,
    });
    setEditingKeyId(null);
    setEditKeyVal('');
    setKeyMessage('✓ Key ပြင်ဆင်သိမ်းဆည်းပြီးပါပြီ');
    await refreshStatus();
  };

  const handleDeleteKey = async (id: string) => {
    await deleteSavedAdminKey(id);
    setKeyMessage('✓ Key ဖျက်လိုက်ပါပြီ');
    await refreshStatus();
  };

  const handleSelectModel = async (modelId: string) => {
    setSelectedModel(modelId);
    const res = await saveAdminConfig({ preferredModel: modelId });
    if (res.ok) {
      setKeyMessage(`✓ Model ပြောင်းလဲပြီးပါပြီ → ${res.detectedModel || modelId}`);
      await refreshStatus();
    }
  };

  const handleToggleAutoFallback = async (checked: boolean) => {
    await saveAdminConfig({ autoFallbackModelOn429: checked });
    await refreshStatus();
  };

  const handleChangeChunkSize = async (nextSize: number) => {
    setChunkSize(nextSize);
    await saveAdminConfig({ chunkSize: nextSize });
    setKeyMessage(`✓ တစ်သုတ်ချင်း ပမာဏ → စာလုံး ${nextSize} လုံးစီ သို့ ပြောင်းလိုက်ပါပြီ`);
    await refreshStatus();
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

  const handleSyncCorpus = async () => {
    setSyncingCorpus(true);
    setSyncMsg('');
    try {
      const res = await syncLatestCorpus();
      if (res.ok) {
        setSyncMsg(
          `✓ တရားဝင် JMdict (${res.release || 'latest'}) နှင့် Sync လုပ်ပြီးပါပြီ — စာလုံးအသစ် +${(
            res.newWordsAdded || 0
          ).toLocaleString()} လုံး တိုးလာပါသည် (ရှိပြီးသား ဘာသာပြန်များ မပျက်ပါ)။`
        );
        await refreshStatus();
      } else {
        setSyncMsg(`⚠️ ${res.error || 'Sync မအောင်မြင်ပါ'}`);
      }
    } finally {
      setSyncingCorpus(false);
    }
  };

  const handleAddLexiconPack = async () => {
    setAddingPack(true);
    setPackMsg('');
    try {
      const res = await addAdminLexiconPack({
        category: packCategory,
        jlpt: packJlpt,
        itemsText: packItemsText,
      });
      if (res.ok) {
        setPackItemsText('');
        setPackMsg(
          `✓ အသစ် +${res.addedCount || 0} ခု ကို သဘာဝကျသော မြန်မာဘာသာပြန် + ဥပမာဝါကျများဖြင့် Database ထဲ ထည့်သွင်းပြီးပါပြီ!`
        );
        await refreshStatus();
      } else {
        setPackMsg(`⚠️ ${res.error || 'ထည့်သွင်း၍ မရပါ'}`);
      }
    } finally {
      setAddingPack(false);
    }
  };

  const bs = status?.batchState;
  const pct =
    bs && bs.totalRemainingAtStart > 0
      ? Math.min(100, Math.round((bs.doneInSession * 100) / bs.totalRemainingAtStart))
      : 0;
  const overallWordPct =
    status && status.totalDbWords > 0
      ? ((status.summaryMmCount * 100) / status.totalDbWords).toFixed(2)
      : '0.00';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center modal-backdrop p-4 sm:p-6 tabular-nums">
      <div className="w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-3xl modal-glass p-6 space-y-6">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2 font-mm">
              <ShieldCheck className="w-5 h-5 text-amber-500" />
              KotobaMM အက်ဒမင် စင်တာ (Dynamic Key & Auto-Model Rotation)
            </h2>
            <p className="text-xs text-slate-500 font-mm mt-0.5">
              API Key များကို အရှင်သိမ်းထားပြီး အချိန်မရွေး ထပ်ထည့်ခြင်း၊ အစားထိုးပြောင်းလဲခြင်း၊ အလှည့်ကျလှည့်သုံးခြင်း ပြုလုပ်နိုင်ပါသည်။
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

        {/* 1. Dynamic API Key Manager + Model Rotation */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5 font-mm">
              <KeyRound className="w-4 h-4 text-violet-600" />
              ၁။ သိမ်းဆည်းထားသော API Key စာရင်း (အရှင်ရွေးပြောင်း / ထပ်ထည့် / ပြင် / ဖျက်နိုင်သည်)
            </span>
            {status?.hasApiKey && (
              <span className="text-[11px] font-mono px-2.5 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">
                Active: {bs?.activeKeyLabel || (status.activeKeyId === 'auto_rotate' ? 'Auto-Rotate Keys' : 'Selected Key')} • {bs?.activeModel || status.resolvedModel || 'auto'}
              </span>
            )}
          </div>

          {/* Saved Keys List */}
          {status?.savedKeys && status.savedKeys.length > 0 && (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-1.5">
                {status.savedKeys.length > 1 && (
                  <button
                    type="button"
                    onClick={() => void handleSelectActiveKey('auto_rotate')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer font-mm ${
                      status.activeKeyId === 'auto_rotate'
                        ? 'bg-emerald-600 text-white shadow-2xs'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Key အားလုံး အလှည့်ကျ အော်တိုသုံးမည် ({status.savedKeys.length} ခု)
                  </button>
                )}

                {status.savedKeys.map((sk) => {
                  const isSelected = status.activeKeyId === sk.id;
                  return (
                    <div
                      key={sk.id}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-xs transition ${
                        isSelected
                          ? 'border-violet-600 bg-violet-600 text-white'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => void handleSelectActiveKey(sk.id)}
                        className="font-bold cursor-pointer flex items-center gap-1.5"
                        title="ဤ Key ကို ရွေးသုံးရန် နှိပ်ပါ"
                      >
                        <span className="font-mm">{sk.label}</span>
                        <span className="font-mono text-[11px] opacity-80">({sk.maskedKey})</span>
                        {sk.coolingModelsCount > 0 && (
                          <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-600 dark:text-amber-300">
                            {sk.coolingModelsCount} model resting
                          </span>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setEditingKeyId(editingKeyId === sk.id ? null : sk.id);
                          setEditLabelVal(sk.label);
                          setEditKeyVal('');
                        }}
                        className="p-1 rounded hover:bg-black/10 cursor-pointer"
                        title="ဤ Key ကို အသစ်လဲရန် / နာမည်ပြင်ရန်"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleDeleteKey(sk.id)}
                        className="p-1 rounded hover:bg-rose-500/20 text-rose-500 cursor-pointer"
                        title="ဤ Key ကို ဖျက်ရန်"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Inline Edit / Replace Box for a Saved Key */}
              {editingKeyId && (
                <div className="rounded-xl bg-white dark:bg-slate-900 border border-violet-300 dark:border-violet-800 p-3 flex flex-col sm:flex-row gap-2 items-center">
                  <input
                    type="text"
                    value={editLabelVal}
                    onChange={(e) => setEditLabelVal(e.target.value)}
                    placeholder="Key အမည်..."
                    className="w-full sm:w-36 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mm"
                  />
                  <input
                    type="text"
                    value={editKeyVal}
                    onChange={(e) => setEditKeyVal(e.target.value)}
                    placeholder="Key အသစ် အစားထိုးလိုလျှင် ထည့်ပါ (နာမည်သာပြင်လျှင် အလွတ်ထားပါ)..."
                    className="flex-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono"
                  />
                  <div className="flex gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleSaveEditedKey(editingKeyId)}
                      className="rounded-lg bg-violet-600 text-white px-3 py-1.5 text-xs font-bold cursor-pointer font-mm"
                    >
                      သိမ်းမည်
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingKeyId(null)}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs cursor-pointer font-mm"
                    >
                      ပယ်ဖျက်
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Add New Key(s) Input */}
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={keyLabelInput}
              onChange={(e) => setKeyLabelInput(e.target.value)}
              placeholder="အမည် (ဥပမာ Key 2)"
              className="sm:w-36 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-mm focus:outline-none focus:border-violet-500"
            />
            <input
              type="password"
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              placeholder="API Key အသစ် ထပ်ထည့်ရန် (ကော်မာခြား၍ Key အများကြီး တစ်ခါတည်း ထည့်နိုင်သည်)..."
              className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-mono focus:outline-none focus:border-violet-500"
            />
            <button
              type="button"
              disabled={savingKey || !apiKeyInput.trim()}
              onClick={() => void handleAddKey()}
              className="inline-flex items-center justify-center gap-1 rounded-xl bg-violet-600 hover:bg-violet-700 text-white px-4 py-2 text-xs font-bold cursor-pointer disabled:opacity-50 font-mm shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              {savingKey ? 'သိမ်းနေသည်...' : 'Key ထပ်ထည့်မည်'}
            </button>
          </div>

          {/* Model Selection Pills & Auto-Fallback Toggle */}
          <div className="space-y-2 pt-1 border-t border-slate-200/70 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1 font-mm">
                <Cpu className="w-3.5 h-3.5 text-violet-500" />
                ဘာသာပြန်မည့် AI Model ရွေးချယ်ရန် (`Flash-Lite` လုံးဝမပါဝင်ပါ):
              </div>

              <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-400 cursor-pointer font-mm">
                <input
                  type="checkbox"
                  checked={status?.autoFallbackModelOn429 !== false}
                  onChange={(e) => void handleToggleAutoFallback(e.target.checked)}
                  className="rounded accent-emerald-600"
                />
                Limit ပြည့်လျှင် အခြား Model / အခြား Key သို့ အလိုအလျောက် လှည့်ပြောင်းသုံးမည်
              </label>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {MODEL_PRESETS.map((mp) => (
                <button
                  key={mp.id}
                  type="button"
                  onClick={() => void handleSelectModel(mp.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer font-mm ${
                    selectedModel === mp.id
                      ? 'bg-violet-600 text-white shadow-2xs'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:border-violet-400'
                  }`}
                >
                  {mp.label}
                </button>
              ))}
            </div>

            {status?.availableModels && status.availableModels.length > 0 && (
              <div className="flex items-center gap-2 pt-0.5">
                <span className="text-[11px] text-slate-500 font-mm">
                  သင့် Key တွင် ရရှိနိုင်သော Model အတိအကျ ရွေးရန်:
                </span>
                <select
                  value={selectedModel}
                  onChange={(e) => void handleSelectModel(e.target.value)}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-mono"
                >
                  <option value="auto">auto (rotate all non-lite models)</option>
                  {status.availableModels.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {keyMessage && <div className="text-xs font-bold font-mm text-emerald-600">{keyMessage}</div>}
        </div>

        {/* 2. Continuous Full-Database Pre-Translator */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5 font-mm">
              <Database className="w-4 h-4 text-rose-600" />
              ၂။ Database တစ်ခုလုံး (`ALL_DB` — Level မသတ်မှတ်ထားသော စာလုံးအားလုံးအပါအဝင်) အလိုအလျောက် ဆက်တိုက်ဘာသာပြန်စနစ်
            </span>
            <span className="text-xs font-bold text-emerald-600 font-mm">
              စုစုပေါင်း ပြီးစီးမှု: {(status?.summaryMmCount || 0).toLocaleString()} /{' '}
              {(status?.totalDbWords || 219330).toLocaleString()} လုံး ({overallWordPct}%)
            </span>
          </div>

          {status?.tierStats && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {status.tierStats.map((ts) => {
                const doneAll = ts.done >= ts.total && ts.total > 0;
                const isTarget = batchGroup === ts.key;
                return (
                  <button
                    type="button"
                    key={ts.key}
                    onClick={() => setBatchGroup(ts.key)}
                    title="ဤအုပ်စုကို ဦးစားပေး ဘာသာပြန်ရန် နှိပ်ပါ"
                    className={`rounded-xl border p-2.5 text-left transition cursor-pointer ${
                      isTarget
                        ? 'ring-2 ring-rose-500 border-rose-400 bg-rose-50/50 dark:bg-rose-950/30'
                        : doneAll
                        ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800'
                        : 'bg-slate-50 dark:bg-slate-800/70 border-slate-200/70 dark:border-slate-700 hover:border-rose-300'
                    }`}
                  >
                    <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200 font-mm line-clamp-1">
                      {ts.label}
                    </div>
                    <div className="text-xs font-extrabold text-rose-600 dark:text-rose-400 mt-0.5">
                      {ts.done.toLocaleString()} / {ts.total.toLocaleString()}{' '}
                      {doneAll ? '✓' : ''}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={batchGroup}
              onChange={(e) => setBatchGroup(e.target.value)}
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-bold font-mm"
            >
              <option value="ALL_DB">
                🌐 Database တစ်ခုလုံး (ALL_DB — JLPT + သဒ္ဒါ/ဗန်းစကား/စကားပုံ + စာလုံးအားလုံး)
              </option>
              <option value="REPAIR_INCOMPLETE">
                🔧 မပြည့်စုံသေးသော Definition အကြောင်းကျန် + 国語辞典 ဥပမာများ ပြန်ဖြည့်မည် (REPAIR_INCOMPLETE)
              </option>
              <option value="GRAMMAR_ALL">📘 JLPT N5~N1 သဒ္ဒါ (Grammar) အားလုံး</option>
              <option value="ONOMATOPOEIA">🔊 မြည်သံစွဲ / အမူအရာပြ (Onomatopoeia) အားလုံး</option>
              <option value="KOTOWAZA">🏮 စကားပုံ / 四字熟語 / အီဒီယမ် (Kotowaza) အားလုံး</option>
              <option value="SLANG">💬 ဗန်းစကား / Internet Slang အားလုံး</option>
              <option value="N5">JLPT N5 ဝေါဟာရများ</option>
              <option value="N4">JLPT N4 ဝေါဟာရများ</option>
              <option value="N3">JLPT N3 ဝေါဟာရများ</option>
              <option value="N2">JLPT N2 ဝေါဟာရများ</option>
              <option value="N1">JLPT N1 ဝေါဟာရများ</option>
              <option value="COMMON_NO_JLPT">
                Level မသတ်မှတ်ထားသော အသုံးများစာလုံးများ
              </option>
              <option value="OTHER_NON_LEVEL">
                Level မသတ်မှတ်ထားသော ကျန်စာလုံးအားလုံး
              </option>
              <option value="KANJI_ALL">ကျန်ရှိသော ခန်းဂျိအားလုံး (Kanji)</option>
            </select>

            <select
              value={chunkSize}
              onChange={(e) => void handleChangeChunkSize(Number(e.target.value))}
              className="rounded-xl border border-violet-300 dark:border-violet-700 bg-violet-50/60 dark:bg-violet-950/30 px-3 py-2 text-xs font-bold text-violet-900 dark:text-violet-200 font-mm"
              title="API တစ်ကြိမ်ခေါ်လျှင် ပို့မည့် စာလုံးအရေအတွက် (Run နေရင်းလည်း ပြောင်းနိုင်သည်)"
            >
              <option value={20}>တစ်သုတ်လျှင် ၂၀ လုံး</option>
              <option value={40}>တစ်သုတ်လျှင် ၄၀ လုံး</option>
              <option value={60}>တစ်သုတ်လျှင် ၆၀ လုံး (အကြံပြု)</option>
              <option value={80}>တစ်သုတ်လျှင် ၈၀ လုံး (Quota အသက်သာဆုံး)</option>
              <option value={100}>တစ်သုတ်လျှင် ၁၀၀ လုံး (အများဆုံး)</option>
            </select>

            <select
              value={batchLimit}
              onChange={(e) => setBatchLimit(Number(e.target.value))}
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-bold font-mm"
            >
              <option value={0}>♾️ အကုန်ပြီးသည်အထိ အလိုအလျောက် ဆက်တိုက် run မည်</option>
              <option value={150}>တစ်ကြိမ်လျှင် ၁၅၀ လုံး</option>
              <option value={500}>တစ်ကြိမ်လျှင် ၅၀၀ လုံး</option>
              <option value={2000}>တစ်ကြိမ်လျှင် ၂,၀၀၀ လုံး</option>
            </select>

            {!bs?.running ? (
              <button
                type="button"
                disabled={!status?.hasApiKey}
                onClick={() => void startAdminBatch(batchGroup, batchLimit)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white px-4 py-2 text-xs font-extrabold cursor-pointer disabled:opacity-40 font-mm shadow-xs"
              >
                <Play className="w-3.5 h-3.5" />
                အလိုအလျောက် ဆက်တိုက်ဘာသာပြန် စတင်မည်
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void stopAdminBatch()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white px-4 py-2 text-xs font-bold cursor-pointer font-mm"
              >
                <Square className="w-3.5 h-3.5" />
                ခေတ္တရပ်နားမည် (Pause)
              </button>
            )}
          </div>

          {bs && (bs.running || bs.doneInSession > 0 || bs.statusNote) && (
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-3.5 space-y-2">
              <div className="flex flex-wrap justify-between gap-2 text-xs font-mm text-slate-700 dark:text-slate-200">
                <span className="font-semibold">
                  {bs.statusNote || (bs.running ? 'ဘာသာပြန်နေသည်...' : 'ရပ်နားထားသည်')}{' '}
                  {bs.currentWord ? `(${bs.currentWord})` : ''}
                </span>
                <span className="font-bold text-emerald-600">
                  ဤအကြိမ် ပြီးစီးမှု: +{bs.doneInSession.toLocaleString()} လုံး • ကျန်ရှိ:{' '}
                  {bs.remainingNow.toLocaleString()} လုံး
                </span>
              </div>

              <div className="w-full h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-emerald-500 transition-all duration-300"
                  style={{ width: `${pct}%` }}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                <span>
                  လက်ရှိ အလုပ်လုပ်နေသော Key / Model:{' '}
                  <strong className="font-mono text-violet-600 dark:text-violet-400">
                    {bs.activeKeyLabel ? `${bs.activeKeyLabel} • ` : ''}
                    {bs.activeModel || status?.resolvedModel || 'auto'}
                  </strong>
                </span>
                <span className="font-mm">
                  Model/Key တစ်ခု Limit ပြည့်သည်နှင့် ချက်ချင်း နောက်တစ်ခုသို့ အလိုအလျောက် ပြောင်းပေးပါသည်။
                </span>
              </div>

              {bs.lastError && (
                <div className="text-[11px] text-amber-600 dark:text-amber-400 font-mono break-all">
                  {bs.lastError}
                </div>
              )}
            </div>
          )}
        </div>

        {/* 2B. Data Health Audit & Update Center: Check Completeness + Official JMdict Live Sync + AI Lexicon Pack Adder */}
        <div className="rounded-2xl border border-violet-200 dark:border-violet-900/60 bg-violet-50/30 dark:bg-violet-950/15 p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold text-violet-950 dark:text-violet-200 flex items-center gap-1.5 font-mm">
              <SearchCheck className="w-4 h-4 text-violet-600" />
              ၃။ Database ပြည့်စုံမှု စစ်ဆေးခြင်း & Update ရယူခြင်း (Health Audit + Official Sync + AI ထပ်ဖြည့်စနစ်)
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={auditing}
                onClick={() => void handleRunAudit()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 text-slate-800 dark:text-slate-200 px-3 py-1.5 text-xs font-bold cursor-pointer disabled:opacity-50 font-mm"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${auditing ? 'animate-spin' : ''}`} />
                {auditing ? 'စစ်ဆေးနေသည်...' : 'ပြန်စစ်ဆေးမည်'}
              </button>
              <button
                type="button"
                disabled={syncingCorpus}
                onClick={() => void handleSyncCorpus()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white dark:bg-slate-900 border border-violet-300 dark:border-violet-700 hover:bg-violet-50 text-violet-800 dark:text-violet-200 px-3 py-1.5 text-xs font-bold cursor-pointer disabled:opacity-50 font-mm"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingCorpus ? 'animate-spin' : ''}`} />
                {syncingCorpus
                  ? 'GitHub JMdict မှ Sync ဆွဲနေသည်...'
                  : 'တရားဝင် JMdict အဘိဓာန် ဒေတာအသစ် Sync လုပ်မည်'}
              </button>
            </div>
          </div>

          {/* Live Database Health & Completeness Audit Grid */}
          {audit && (
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/90 dark:bg-slate-900/70 p-3.5 space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/60 p-2.5">
                  <div className="text-[11px] font-bold text-amber-800 dark:text-amber-300 font-mm">
                    Definition အကြောင်းကျန်
                  </div>
                  <div className="text-sm font-extrabold text-amber-700 dark:text-amber-200 mt-0.5">
                    {audit.incompleteDefsWords.toLocaleString()} လုံး
                  </div>
                </div>

                <div className="rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/60 p-2.5">
                  <div className="text-[11px] font-bold text-amber-800 dark:text-amber-300 font-mm">
                    国語辞典 ဥပမာ မပြန်ရသေး
                  </div>
                  <div className="text-sm font-extrabold text-amber-700 dark:text-amber-200 mt-0.5">
                    {audit.untranslatedWiktExWords.toLocaleString()} လုံး
                  </div>
                </div>

                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 p-2.5">
                  <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300 font-mm">
                    မပြန်ရသေး စာလုံးကျန်
                  </div>
                  <div className="text-sm font-extrabold text-slate-800 dark:text-slate-100 mt-0.5">
                    {audit.untranslatedWords.toLocaleString()} လုံး
                  </div>
                </div>

                <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-900/60 p-2.5">
                  <div className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300 font-mm">
                    GitHub JMdict နောက်ဆုံးဗားရှင်း
                  </div>
                  <div className="text-xs font-extrabold font-mono text-emerald-700 dark:text-emerald-200 mt-1 truncate" title={audit.latestGithubRelease}>
                    {audit.latestGithubRelease || 'offline'}
                  </div>
                  {audit.latestPublishedAt && (
                    <div className="text-[10px] text-emerald-700/80 dark:text-emerald-300/80 font-mono">
                      {audit.latestPublishedAt.slice(0, 10)}
                    </div>
                  )}
                </div>
              </div>

              {audit.totalRepairableWords > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                  <div className="text-[11px] text-amber-800 dark:text-amber-300 flex items-center gap-1.5 font-mm">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      ဘာသာပြန်ပြီးသား စာလုံးများအနက် <strong>{audit.totalRepairableWords.toLocaleString()} လုံး</strong> တွင် Definition ဒုတိယ/တတိယအကြောင်း သို့မဟုတ် 国語辞典 ဥပမာ မြန်မာပြန် ကျန်ရှိနေပါသည်။
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={!status?.hasApiKey || bs?.running}
                    onClick={() => {
                      setBatchGroup('REPAIR_INCOMPLETE');
                      void startAdminBatch('REPAIR_INCOMPLETE', 0);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white px-3.5 py-1.5 text-xs font-extrabold cursor-pointer disabled:opacity-50 font-mm shrink-0"
                  >
                    <Wrench className="w-3.5 h-3.5" />
                    ကျန်နေသမျှ ({audit.totalRepairableWords.toLocaleString()} လုံး) အော်တိုပြန်ဖြည့်မည်
                  </button>
                </div>
              )}
            </div>
          )}

          {syncMsg && (
            <div className="text-xs font-bold font-mm text-emerald-700 dark:text-emerald-300">
              {syncMsg}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <select
              value={packCategory}
              onChange={(e) =>
                setPackCategory(
                  e.target.value as 'slang' | 'grammar' | 'kotowaza' | 'onomatopoeia'
                )
              }
              className="sm:col-span-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-bold font-mm"
            >
              <option value="slang">💬 ခေတ်ပေါ် ဗန်းစကား (Slang / 若者言葉)</option>
              <option value="grammar">📘 JLPT သဒ္ဒါပုံစံအသစ် (Grammar 文法)</option>
              <option value="kotowaza">🏮 ဂျပန်စကားပုံအသစ် (Kotowaza)</option>
              <option value="onomatopoeia">🔊 မြည်သံစွဲအသစ် (Onomatopoeia)</option>
            </select>

            {packCategory === 'grammar' && (
              <select
                value={packJlpt}
                onChange={(e) => setPackJlpt(Number(e.target.value))}
                className="sm:col-span-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-bold"
              >
                {[5, 4, 3, 2, 1].map((n) => (
                  <option key={n} value={n}>
                    JLPT N{n}
                  </option>
                ))}
              </select>
            )}

            <input
              type="text"
              value={packItemsText}
              onChange={(e) => setPackItemsText(e.target.value)}
              placeholder="ကိုယ်တိုင်ထည့်လိုသော စာလုံးများ ကော်မာခြားရေးပါ (အလွတ်ထားပါက AI က အသစ် ၁၂ ခု အော်တိုရှာဖြည့်ပေးမည်)..."
              className={`${
                packCategory === 'grammar' ? 'sm:col-span-6' : 'sm:col-span-8'
              } rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-mm`}
            />
          </div>

          <button
            type="button"
            disabled={addingPack || !status?.hasApiKey}
            onClick={() => void handleAddLexiconPack()}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white py-2.5 text-xs font-extrabold cursor-pointer disabled:opacity-50 font-mm"
          >
            {addingPack ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Gemini AI ဖြင့် ရှာဖွေဘာသာပြန်၍ Database ထဲ ထည့်သွင်းနေသည်...
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                {packItemsText.trim()
                  ? 'ရိုက်ထည့်ထားသော စာရင်းကို AI ဘာသာပြန်၍ Database သို့ ထည့်မည်'
                  : 'AI ဖြင့် Database တွင် မပါသေးသော အသစ် (၁၂) ခု အလိုအလျောက် ရှာဖွေထည့်သွင်းမည်'}
              </>
            )}
          </button>

          {packMsg && (
            <div className="text-xs font-bold font-mm text-emerald-700 dark:text-emerald-300">
              {packMsg}
            </div>
          )}
        </div>

        {/* 3B. In-App 1-Click JLPT Level Audit & Repair Center (Kanji + Vocab + Grammar) */}
        <JlptLevelAuditCard onApplied={() => void refreshStatus()} />

        {/* 4. 1-Click Build & Push Auto-Update */}
        <div className="rounded-2xl border-2 border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/30 dark:bg-emerald-950/15 p-4 space-y-3">
          <div className="text-xs font-bold text-emerald-900 dark:text-emerald-300 flex items-center gap-1.5 font-mm">
            <Rocket className="w-4 h-4 text-emerald-600" />
            ၄။ ဘာသာပြန်ပြီးသမျှကို APK အသစ်ထုတ်၍ Client ဖုန်းအားလုံးသို့ Auto-Update လွှင့်မည်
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
