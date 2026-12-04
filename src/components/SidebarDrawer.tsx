import React from 'react';
import {
  Bookmark,
  Download,
  GraduationCap,
  Search,
  Settings,
  X,
} from 'lucide-react';

export type MainView = 'dictionary' | 'jlpt' | 'study';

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
      sub: 'Dictionary Search',
      icon: <Search className="w-5 h-5" />,
    },
    {
      id: 'jlpt',
      label: 'JLPT N5 – N1',
      sub: 'ဝေါဟာရနှင့် ခန်းဂျိစာရင်း',
      icon: <GraduationCap className="w-5 h-5" />,
    },
    {
      id: 'study',
      label: `မှတ်စု & Flashcards (${bookmarksCount})`,
      sub: 'Bookmarks & Offline Pack',
      icon: <Bookmark className="w-5 h-5" />,
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex">
      {/* Backdrop */}
      <div
        onClick={onClose}
        className="fixed inset-0 bg-slate-950/60 backdrop-blur-2xs transition-opacity"
      />

      {/* Left Slide-out Drawer */}
      <aside className="relative z-10 w-72 max-w-[84vw] h-full bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col justify-between p-4">
        <div className="space-y-5">
          {/* Drawer Brand Header */}
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3.5">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-rose-600 to-rose-800 text-white flex items-center justify-center font-jp font-black text-lg">
                言
              </div>
              <div>
                <div className="text-base font-extrabold text-slate-900 dark:text-white">
                  Kotoba<span className="text-rose-600">MM</span>
                </div>
                <div className="text-[11px] text-slate-500 font-mm">ဂျပန်–မြန်မာ အဘိဓာန်</div>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Primary Menu Links */}
          <nav className="space-y-1.5">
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
                  className={`w-full flex items-center gap-3 rounded-2xl px-3.5 py-3 text-left transition cursor-pointer ${
                    active
                      ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 font-bold'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <span className={active ? 'text-rose-600 dark:text-rose-400' : 'text-slate-400'}>
                    {item.icon}
                  </span>
                  <div>
                    <div className="text-sm font-bold font-mm leading-snug">{item.label}</div>
                    <div className="text-[11px] text-slate-400 font-mm">{item.sub}</div>
                  </div>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Drawer Utilities */}
        <div className="space-y-2 border-t border-slate-100 dark:border-slate-800 pt-3">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenDownload();
            }}
            className="w-full flex items-center gap-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 px-3.5 py-2.5 text-xs font-bold cursor-pointer font-mm"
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
            className="w-full flex items-center gap-3 rounded-2xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 px-3.5 py-2.5 text-xs font-bold cursor-pointer font-mm"
          >
            <Settings className="w-4 h-4 text-slate-400" />
            အပြင်အဆင်နှင့် Settings
          </button>
        </div>
      </aside>
    </div>
  );
};
