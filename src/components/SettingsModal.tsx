import React, { useState } from 'react';
import { CheckCircle2, Moon, RefreshCw, Sun, Volume2, X } from 'lucide-react';
import { APP_VERSION_NAME } from '../lib/appUpdater';
import { speakJapanese } from '../lib/furigana';
import { kanaToMyanmarPhonetic, kanaToRomaji } from '../lib/kana';
import type { AppSettings } from '../types';
import { FuriganaText } from './FuriganaText';

interface SettingsModalProps {
  open: boolean;
  settings: AppSettings;
  onUpdate: (next: AppSettings) => void;
  onCheckUpdate: () => Promise<boolean>;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  settings,
  onUpdate,
  onCheckUpdate,
  onClose,
}) => {
  const [checking, setChecking] = useState(false);
  const [upToDateMsg, setUpToDateMsg] = useState(false);

  if (!open) return null;

  const handleManualCheck = async () => {
    setChecking(true);
    setUpToDateMsg(false);
    const found = await onCheckUpdate();
    setChecking(false);
    if (!found) {
      setUpToDateMsg(true);
      setTimeout(() => setUpToDateMsg(false), 3000);
    } else {
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-3 sm:p-6">
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-5 sm:p-6 space-y-5">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white font-mm">
            အပြင်အဆင်နှင့် ဗားရှင်းစစ်ဆေးရန်
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 1. Reading Display */}
        <div className="space-y-2.5">
          <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200 font-mm">
            ၁။ အသံထွက်နှင့် ဖတ်နည်း ပြသပုံ
          </h3>

          <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-3 flex items-center justify-between">
            <div>
              <div className="text-2xl font-bold text-slate-900 dark:text-white">
                <FuriganaText
                  word="食べる"
                  reading="たべる"
                  showFurigana={settings.showFurigana}
                />
              </div>
              <div className="flex flex-wrap items-center gap-2 mt-1 text-xs">
                <span className="font-jp text-slate-500">たべる</span>
                {settings.showRomaji && (
                  <span className="px-2 py-0.5 rounded-md bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200">
                    {kanaToRomaji('たべる')}
                  </span>
                )}
                {settings.showMmPhonetic && (
                  <span className="px-2 py-0.5 rounded-md bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 font-mm">
                    {kanaToMyanmarPhonetic('たべる')}
                  </span>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => speakJapanese('たべる', settings.ttsSpeed)}
              className="p-2.5 rounded-xl bg-rose-600 text-white hover:bg-rose-700 cursor-pointer"
            >
              <Volume2 className="w-4 h-4" />
            </button>
          </div>

          {[
            {
              key: 'showFurigana' as const,
              title: 'Furigana (ခန်းဂျိအပေါ် ဟိရဂန ပြသခြင်း)',
            },
            {
              key: 'showRomaji' as const,
              title: 'Romaji အသံထွက် ပြသခြင်း (taberu)',
            },
            {
              key: 'showMmPhonetic' as const,
              title: 'မြန်မာအသံထွက် ပြသခြင်း (တာဘဲရု)',
            },
          ].map((item) => (
            <label
              key={item.key}
              className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 p-3 cursor-pointer"
            >
              <span className="text-sm font-semibold text-slate-800 dark:text-slate-100 font-mm">
                {item.title}
              </span>
              <input
                type="checkbox"
                checked={settings[item.key]}
                onChange={(e) => onUpdate({ ...settings, [item.key]: e.target.checked })}
                className="w-5 h-5 accent-rose-600 cursor-pointer"
              />
            </label>
          ))}
        </div>

        {/* 2. Theme & Voice Speed */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between">
            <span className="text-sm font-semibold text-slate-800 dark:text-slate-200 font-mm">
              အရောင်စနစ်
            </span>
            <button
              type="button"
              onClick={() =>
                onUpdate({
                  ...settings,
                  theme: settings.theme === 'dark' ? 'light' : 'dark',
                })
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold cursor-pointer"
            >
              {settings.theme === 'dark' ? (
                <>
                  <Moon className="w-3.5 h-3.5 text-indigo-400" /> Dark
                </>
              ) : (
                <>
                  <Sun className="w-3.5 h-3.5 text-amber-500" /> Light
                </>
              )}
            </button>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-slate-800 dark:text-slate-200 font-mm">
              အသံနှုန်း ({settings.ttsSpeed}x)
            </span>
            <input
              type="range"
              min="0.6"
              max="1.2"
              step="0.1"
              value={settings.ttsSpeed}
              onChange={(e) => onUpdate({ ...settings, ttsSpeed: Number(e.target.value) })}
              className="w-24 accent-rose-600 cursor-pointer"
            />
          </div>
        </div>

        {/* 3. Auto-Update Version Check */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-sm font-bold text-slate-900 dark:text-white font-mm">
                KotobaMM App Version {APP_VERSION_NAME}
              </div>
              <div className="text-xs text-slate-500 font-mm">
                ဗားရှင်းအသစ်ထွက်တိုင်း App စဖွင့်ချိန် အလိုအလျောက် စစ်ဆေးပေးပါသည်
              </div>
            </div>
            <button
              type="button"
              disabled={checking}
              onClick={() => void handleManualCheck()}
              className="shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 text-xs font-bold cursor-pointer disabled:opacity-60 font-mm"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
              အပ်ပဒိတ် စစ်မည်
            </button>
          </div>

          {upToDateMsg && (
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400 font-mm">
              <CheckCircle2 className="w-4 h-4" />
              လက်ရှိ အသုံးပြုနေသည်မှာ နောက်ဆုံးပေါ် ဗားရှင်းဖြစ်ပါသည်။
            </div>
          )}

          <div>
            <label className="block text-[11px] text-slate-400 font-mm mb-1">
              Update Server URL (ပြောင်းလဲလိုမှသာ ထည့်ရန်):
            </label>
            <input
              type="text"
              value={settings.updateServerUrl || ''}
              onChange={(e) => onUpdate({ ...settings, updateServerUrl: e.target.value })}
              placeholder="ဥပမာ - http://192.168.100.17:3001"
              className="w-full rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-mono focus:outline-none focus:border-emerald-500"
            />
          </div>
        </div>
      </div>
    </div>
  );
};
