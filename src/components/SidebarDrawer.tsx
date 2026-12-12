import React from 'react';
import {
  BookOpen,
  Bookmark,
  ChevronRight,
  Download,
  GraduationCap,
  Search,
  Settings,
  X,
} from 'lucide-react';

export type MainView = 'dictionary' | 'jlpt' | 'lexicon' | 'study';

interface SidebarDrawerProps {
  open: boolean;
  view: MainView;
  bookmarksCount: number;
  onSelectView: (v: MainView) => void;
  onOpenDownload: () => void;
  onOpenSettings: () => void;
  onClose: () => void;
}

export const SidebarDrawer: React.FC<SidebarDrawerProps> = ({
  open,
  view,
  bookmarksCount,
  onSelectView,
  onOpenDownload,
  onOpenSettings,
  onClose,
}) => {
  if (!open) return null;

  const navItems: Array<{ id: MainView; label: string; sub: string; icon: React.ReactNode }> = [
    {
      id: 'dictionary',
      label: 'အဘိဓာန် ရှာဖွေရန်',
      sub: 'ဂျပန်–မြန်မာ ဝေါဟာရရှာဖွေမှု',
      icon: <Search className="w-5 h-5" />,
    },
    {
      id: 'jlpt',
      label: 'JLPT N5 – N1',
      sub: 'အဆင့်အလိုက် ဝေါဟာရနှင့် ခန်းဂျိ',
      icon: <GraduationCap className="w-5 h-5" />,
    },
    {
      id: 'lexicon',
      label: 'သဒ္ဒါ • မြည်သံစွဲ • ဗန်းစကား • စကားပုံ',
      sub: '文法 • 擬音語 • スラング • ことわざ',
      icon: <BookOpen className="w-5 h-5" />,
    },
    {
      id: 'study',
      label: `မှတ်စု & Flashcards (${bookmarksCount})`,
      sub: 'သိမ်းဆည်းထားသော စာရင်းများ',
      icon: <Bookmark className="w-5 h-5" />,
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex">
      {/* Frosted Backdrop */}
      <div onClick={onClose} className="fixed inset-0 modal-backdrop" />

      {/* Left Slide-out Glass Drawer */}
      <aside className="relative z-10 w-80 max-w-[85vw] h-full bg-white/92 dark:bg-slate-900/90 backdrop-blur-2xl border-r border-slate-900/[0.08] dark:border-white/[0.1] shadow-[inset_-1px_0_0_rgba(255,255,255,0.1),20px_0_60px_-15px_rgba(15,23,42,0.3)] flex flex-col justify-between p-6 animate-drawer-in">
        <div className="space-y-6">
          {/* Drawer Brand Header */}
          <div className="flex items-center justify-between border-b border-slate-900/[0.06] dark:border-white/[0.08] pb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-rose-500 via-rose-600 to-rose-800 text-white flex items-center justify-center font-jp font-black text-lg shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_8px_20px_-6px_rgba(225,29,72,0.5)]">
                言
              </div>
              <div>
                <div className="text-base font-extrabold tracking-tight text-slate-900 dark:text-slate-50">
                  Kotoba<span className="text-rose-600 dark:text-rose-400">MM</span>
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 font-mm">
                  ဂျပန်–မြန်မာ အဘိဓာန်
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.08] text-slate-500 dark:text-slate-400 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Primary Menu Links */}
          <nav className="space-y-2">
            {navItems.map((item) => {
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelectView(item.id);
                    onClose();
                  }}
                  className={`group w-full flex items-center justify-between gap-3 rounded-2xl px-4 py-3.5 text-left cursor-pointer tabular-nums ${
                    active
                      ? 'bg-gradient-to-r from-rose-500/12 to-rose-500/5 dark:from-rose-500/20 dark:to-rose-500/5 text-rose-600 dark:text-rose-400 ring-1 ring-rose-500/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.4)]'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-900/[0.04] dark:hover:bg-white/[0.05]'
                  }`}
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span
                      className={`p-2 rounded-xl transition-colors ${
                        active
                          ? 'bg-rose-600 text-white shadow-xs'
                          : 'bg-slate-900/[0.04] dark:bg-white/[0.06] text-slate-500 dark:text-slate-400 group-hover:text-slate-800 dark:group-hover:text-white'
                      }`}
                    >
                      {item.icon}
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-bold font-mm leading-snug truncate">
                        {item.label}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mm truncate">
                        {item.sub}
                      </div>
                    </div>
                  </div>
                  <ChevronRight
                    className={`w-4 h-4 shrink-0 transition-transform group-hover:translate-x-0.5 ${
                      active ? 'text-rose-500' : 'text-slate-300 dark:text-slate-600'
                    }`}
                  />
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Drawer Utilities */}
        <div className="space-y-2 border-t border-slate-900/[0.06] dark:border-white/[0.08] pt-4">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenDownload();
            }}
            className="w-full flex items-center gap-3 rounded-2xl bg-emerald-500/10 hover:bg-emerald-500/15 ring-1 ring-emerald-500/25 text-emerald-700 dark:text-emerald-300 px-4 py-3 text-xs font-bold cursor-pointer font-mm"
          >
            <Download className="w-4 h-4" />
            Android / iOS App ဒေါင်းရန်
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenSettings();
            }}
            className="w-full flex items-center gap-3 rounded-2xl hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.06] text-slate-700 dark:text-slate-200 px-4 py-3 text-xs font-bold cursor-pointer font-mm"
          >
            <Settings className="w-4 h-4 text-slate-400" />
            အပြင်အဆင်နှင့် Settings
          </button>
        </div>
      </aside>
    </div>
  );
};
