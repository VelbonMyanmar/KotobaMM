import React, { useEffect, useState } from 'react';
import { PlusSquare, Share, X } from 'lucide-react';

const DISMISS_KEY = 'kotobamm_ios_install_dismissed_v1';

export const IosInstallBanner: React.FC = () => {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      if (localStorage.getItem(DISMISS_KEY) === '1') return;
      const ua = navigator.userAgent || '';
      const isIos =
        /iPad|iPhone|iPod/.test(ua) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      const isStandalone =
        window.matchMedia('(display-mode: standalone)').matches ||
        Boolean((window.navigator as unknown as { standalone?: boolean }).standalone);
      const isNative = Boolean(
        (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()
      );
      if (isIos && !isStandalone && !isNative) {
        setVisible(true);
      }
    } catch {
      // Ignore
    }
  }, []);

  if (!visible) return null;

  const handleDismiss = () => {
    setVisible(false);
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // Ignore
    }
  };

  return (
    <div
      style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom))' }}
      className="fixed bottom-0 inset-x-0 z-40 px-3 pt-2 pointer-events-none"
    >
      <div className="max-w-md mx-auto pointer-events-auto rounded-2xl bg-slate-900/95 dark:bg-slate-800/95 backdrop-blur-xl text-white border border-white/15 shadow-2xl px-4 py-3 flex items-start gap-3">
        <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-rose-500 to-rose-700 flex items-center justify-center font-jp font-black text-base shrink-0 shadow-sm">
          言
        </div>
        <div className="flex-1 min-w-0 text-xs font-mm leading-relaxed space-y-1">
          <div className="font-extrabold text-white">
            iPhone / iPad မှာ App အဖြစ် ထည့်သွင်းသုံးရန်
          </div>
          <div className="text-slate-300 flex flex-wrap items-center gap-1">
            <span>Safari အောက်ခြေ</span>
            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-white/15 text-sky-300 font-bold">
              <Share className="w-3 h-3" /> Share
            </span>
            <span>→</span>
            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-white/15 text-emerald-300 font-bold">
              <PlusSquare className="w-3 h-3" /> Add to Home Screen
            </span>
            <span>နှိပ်ပါ (100% Offline ရသည်)</span>
          </div>
        </div>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Close"
          className="p-1 rounded-lg hover:bg-white/10 text-slate-400 cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
