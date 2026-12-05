import React from 'react';
import { Bookmark, Download, GraduationCap, Menu, Search, Settings, ShieldCheck } from 'lucide-react';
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
    <header className="sticky top-0 z-30 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/95 dark:bg-slate-950/95 backdrop-blur-md">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2">
        {/* Left: Hamburger Menu Button + Brand */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenSidebar}
            className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
            aria-label="Open menu"
          >
            <Menu className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => onSelectView('dictionary')}
            className="flex items-center gap-2 cursor-pointer text-left"
          >
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-br from-rose-600 to-rose-800 text-white flex items-center justify-center font-jp font-black text-base sm:text-lg shadow-2xs">
              言
            </div>
            <div>
              <div className="text-base font-extrabold tracking-tight text-slate-900 dark:text-white leading-tight">
                Kotoba<span className="text-rose-600">MM</span>
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mm leading-none">
                ဂျပန်–မြန်မာ အဘိဓာန်
              </div>
            </div>
          </button>
        </div>

        {/* Desktop Quick Tabs (Hidden on mobile where Sidebar Drawer is used) */}
        <nav className="hidden lg:flex items-center gap-1 rounded-2xl bg-slate-100 dark:bg-slate-900 p-1 border border-slate-200/60 dark:border-slate-800">
          <button
            type="button"
            onClick={() => onSelectView('dictionary')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer font-mm ${
              view === 'dictionary'
                ? 'bg-white dark:bg-slate-800 text-rose-600 dark:text-rose-400 shadow-2xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Search className="w-3.5 h-3.5" />
            ရှာဖွေရန်
          </button>
          <button
            type="button"
            onClick={() => onSelectView('jlpt')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer font-mm ${
              view === 'jlpt'
                ? 'bg-white dark:bg-slate-800 text-rose-600 dark:text-rose-400 shadow-2xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <GraduationCap className="w-3.5 h-3.5" />
            JLPT N5–N1
          </button>
          <button
            type="button"
            onClick={() => onSelectView('study')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer font-mm ${
              view === 'study'
                ? 'bg-white dark:bg-slate-800 text-rose-600 dark:text-rose-400 shadow-2xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Bookmark className="w-3.5 h-3.5" />
            မှတ်စု ({bookmarksCount})
          </button>
        </nav>

        {/* Right Actions */}
        <div className="flex items-center gap-1.5">
          {showAdmin && onOpenAdmin && (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white px-2.5 sm:px-3 py-1.5 text-xs font-bold transition cursor-pointer"
              title="Admin စင်တာ (AI Pre-Translate & Editor)"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span className="font-mm">Admin</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenDownload}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 sm:px-3 py-1.5 text-xs font-bold transition cursor-pointer"
            title="Android APK / iOS App ဒေါင်းရန်"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline font-mm">App ဒေါင်းရန်</span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-rose-400 text-slate-600 dark:text-slate-300 transition cursor-pointer"
            title="Settings"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
};
