import React, { useState } from 'react';
import { Download, Loader2, RefreshCw, X } from 'lucide-react';
import { performAutoUpdate, type RemoteVersionInfo } from '../lib/appUpdater';

interface UpdatePromptModalProps {
  updateInfo: RemoteVersionInfo | null;
  onDismiss: () => void;
}

export const UpdatePromptModal: React.FC<UpdatePromptModalProps> = ({
  updateInfo,
  onDismiss,
}) => {
  const [updating, setUpdating] = useState(false);
  const [percent, setPercent] = useState(0);
  const [error, setError] = useState<string | null>(null);

  if (!updateInfo) return null;

  const handleStartUpdate = async () => {
    setUpdating(true);
    setError(null);
    setPercent(1);
    try {
      await performAutoUpdate(updateInfo, (p) => setPercent(p));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'အပ်ပဒိတ် ဒေါင်းလုဒ်မအောင်မြင်ပါ။');
      setUpdating(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-4">
      <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-emerald-100 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <RefreshCw className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white font-mm">
                နောက်ဆုံးပေါ် ဗားရှင်းသစ် ထွက်နေပါပြီ!
              </h3>
              <p className="text-xs text-emerald-600 dark:text-emerald-400 font-bold">
                Version {updateInfo.versionName} ရရှိနိုင်ပါပြီ
              </p>
            </div>
          </div>

          {!updating && (
            <button
              type="button"
              onClick={onDismiss}
              className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {updateInfo.releaseNotesMm && (
          <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-800 p-3.5 text-xs text-slate-700 dark:text-slate-200 font-mm leading-relaxed">
            {updateInfo.releaseNotesMm}
          </div>
        )}

        {updating && (
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs font-bold text-emerald-600 dark:text-emerald-400 font-mm">
              <span>ဗားရှင်းသစ် ဒေါင်းလုဒ်ဆွဲနေပါသည်...</span>
              <span>{percent}%</span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-emerald-600 transition-all duration-200"
                style={{ width: `${Math.max(4, percent)}%` }}
              />
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 p-2.5 text-xs text-rose-700 dark:text-rose-300 font-mm">
            {error}
          </div>
        )}

        <div className="flex items-center gap-2 pt-1">
          {!updating && (
            <button
              type="button"
              onClick={onDismiss}
              className="flex-1 rounded-2xl border border-slate-200 dark:border-slate-800 py-3 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer font-mm"
            >
              နောက်မှ
            </button>
          )}
          <button
            type="button"
            disabled={updating}
            onClick={() => void handleStartUpdate()}
            className="flex-1 inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white py-3 px-4 text-xs font-extrabold shadow-xs cursor-pointer disabled:opacity-60 font-mm"
          >
            {updating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                သွင်းယူနေသည်...
              </>
            ) : (
              <>
                <Download className="w-4 h-4" />
                ယခု အပ်ပဒိတ်လုပ်မည်
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
