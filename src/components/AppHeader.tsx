import React from 'react';
import { BookOpen, Bookmark, Download, GraduationCap, Menu, Search, Settings, ShieldCheck } from 'lucide-react';
import { isLocalAdminServer } from '../lib/adminApi';
import type { MainView } from './SidebarDrawer';

interface AppHeaderProps {
  view: MainView;
  bookmarksCount: number;
  onOpenSidebar: () => void;
  onSelectView: (v: MainView) => void;
  onOpenDownload: () => void;
  onOpenSettings: () => void;
  onOpenAdmin?: () => void;
}

export const AppHeader: React.FC<AppHeaderProps> = ({
  view,
  bookmarksCount,
  onOpenSidebar,
  onSelectView,
  onOpenDownload,
  onOpenSettings,
  onOpenAdmin,
}) => {
  const showAdmin = isLocalAdminServer();

  return (
    <header
      style={{ paddingTop: 'env(safe-area-inset-top)' }}
      className="sticky top-0 z-30 bg-white/78 dark:bg-slate-950/76 backdrop-blur-xl border-b border-slate-900/[0.06] dark:border-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.6),0_4px_24px_-8px_rgba(15,23,42,0.06)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_8px_28px_-8px_rgba(0,0,0,0.45)]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        {/* Left: Hamburger Menu Button + Brand */}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenSidebar}
            className="p-2 rounded-xl hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.07] text-slate-700 dark:text-slate-200 cursor-pointer"
            aria-label="Open menu"
          >
            <Menu className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => onSelectView('dictionary')}
            className="group flex items-center gap-2.5 cursor-pointer text-left"
          >
            <div className="relative w-9 h-9 rounded-xl bg-gradient-to-br from-rose-500 via-rose-600 to-rose-800 text-white flex items-center justify-center font-jp font-black text-lg shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_6px_16px_-4px_rgba(225,29,72,0.45)] group-hover:scale-[1.03] transition-transform">
              言
            </div>
            <div>
              <div className="text-base font-extrabold tracking-tight text-slate-900 dark:text-slate-50 leading-tight">
                Kotoba<span className="text-rose-600 dark:text-rose-400">MM</span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mm leading-none mt-0.5">
                ဂျပန်–မြန်မာ အဘိဓာန်
              </div>
            </div>
          </button>
        </div>

        {/* Desktop Segmented Navigation Pill */}
        <nav className="hidden lg:flex items-center gap-1 rounded-2xl bg-slate-900/[0.04] dark:bg-white/[0.05] p-1 ring-1 ring-slate-900/[0.05] dark:ring-white/[0.08] shadow-[inset_0_1px_2px_rgba(15,23,42,0.04)]">
          <button
            type="button"
            onClick={() => onSelectView('dictionary')}
            className={`inline-flex items-center gap-2 px-4 py-1.5 rounded-xl text-xs font-bold cursor-pointer font-mm ${
              view === 'dictionary'
                ? 'bg-white dark:bg-slate-800/95 text-rose-600 dark:text-rose-400 shadow-[inset_0_1px_0_rgba(255,255,255,0.8),0_2px_8px_-2px_rgba(15,23,42,0.12)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_4px_12px_-2px_rgba(0,0,0,0.4)]'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Search className="w-3.5 h-3.5" />
            ရှာဖွေရန်
          </button>
          <button
            type="button"
            onClick={() => onSelectView('jlpt')}
            className={`inline-flex items-center gap-2 px-4 py-1.5 rounded-xl text-xs font-bold cursor-pointer font-mm ${
              view === 'jlpt'
                ? 'bg-white dark:bg-slate-800/95 text-rose-600 dark:text-rose-400 shadow-[inset_0_1px_0_rgba(255,255,255,0.8),0_2px_8px_-2px_rgba(15,23,42,0.12)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_4px_12px_-2px_rgba(0,0,0,0.4)]'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <GraduationCap className="w-3.5 h-3.5" />
            JLPT N5–N1
          </button>
          <button
            type="button"
            onClick={() => onSelectView('lexicon')}
            className={`inline-flex items-center gap-2 px-4 py-1.5 rounded-xl text-xs font-bold cursor-pointer font-mm ${
              view === 'lexicon'
                ? 'bg-white dark:bg-slate-800/95 text-rose-600 dark:text-rose-400 shadow-[inset_0_1px_0_rgba(255,255,255,0.8),0_2px_8px_-2px_rgba(15,23,42,0.12)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_4px_12px_-2px_rgba(0,0,0,0.4)]'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            သဒ္ဒါ & အသုံးများ
          </button>
          <button
            type="button"
            onClick={() => onSelectView('study')}
            className={`inline-flex items-center gap-2 px-4 py-1.5 rounded-xl text-xs font-bold cursor-pointer font-mm tabular-nums ${
              view === 'study'
                ? 'bg-white dark:bg-slate-800/95 text-rose-600 dark:text-rose-400 shadow-[inset_0_1px_0_rgba(255,255,255,0.8),0_2px_8px_-2px_rgba(15,23,42,0.12)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_4px_12px_-2px_rgba(0,0,0,0.4)]'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Bookmark className="w-3.5 h-3.5" />
            မှတ်စု ({bookmarksCount})
          </button>
        </nav>

        {/* Right Actions */}
        <div className="flex items-center gap-2">
          {showAdmin && onOpenAdmin && (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-b from-amber-400 to-amber-500 hover:from-amber-500 hover:to-amber-600 text-slate-950 px-3 py-2 text-xs font-extrabold shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_4px_14px_-3px_rgba(245,158,11,0.4)] hover:-translate-y-[1px] cursor-pointer"
              title="Admin စင်တာ (AI Pre-Translate & Editor)"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span className="font-mm">Admin</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenDownload}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-b from-emerald-500 to-emerald-600 hover:from-emerald-600 hover:to-emerald-700 text-white px-3.5 py-2 text-xs font-bold shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_4px_14px_-3px_rgba(16,185,129,0.4)] hover:-translate-y-[1px] cursor-pointer"
            title="Android APK / iOS App ဒေါင်းရန်"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline font-mm">App ဒေါင်းရန်</span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="p-2 rounded-xl bg-white/80 dark:bg-slate-900/80 ring-1 ring-slate-900/[0.08] dark:ring-white/[0.1] shadow-[inset_0_1px_0_rgba(255,255,255,0.6)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] hover:ring-rose-400/60 hover:-translate-y-[1px] text-slate-600 dark:text-slate-300 cursor-pointer"
            title="Settings"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
};
