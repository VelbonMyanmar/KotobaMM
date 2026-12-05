import React, { useEffect, useRef, useState } from 'react';
import { Layers, Search, X } from 'lucide-react';
import { AdminCenterModal } from './components/AdminCenterModal';
import { AppDownloadModal } from './components/AppDownloadModal';
import { AppHeader } from './components/AppHeader';
import { JlptExplorer } from './components/JlptExplorer';
import { KanjiDetailModal } from './components/KanjiDetailModal';
import { RadicalPicker } from './components/RadicalPicker';
import { SearchResultsPane } from './components/SearchResultsPane';
import { SettingsModal } from './components/SettingsModal';
import { type MainView, SidebarDrawer } from './components/SidebarDrawer';
import { StudyCenter } from './components/StudyCenter';
import { UpdatePromptModal } from './components/UpdatePromptModal';
import { WordDetailView } from './components/WordDetailView';
import { useBackNavigation } from './hooks/useBackNavigation';
import { checkForAppUpdate, type RemoteVersionInfo } from './lib/appUpdater';
import {
  type DbStats,
  fetchStats,
  fetchWordDetail,
  searchDictionary,
} from './lib/api';
import {
  clearHistory,
  loadBookmarks,
  loadFolders,
  loadHistory,
  loadSettings,
  pushHistory,
  saveBookmarks,
  saveFolders,
  saveSettings,
} from './lib/offlineDb';
import type {
  AppSettings,
  BookmarkItem,
  SearchResponse,
  WordDetail,
  WordSummary,
} from './types';

const QUICK_CHIPS = ['公表', '動員', '食べる', '食べさせられた', 'စားသည်', 'ကျောင်း', 'nihongo'];

export const App: React.FC = () => {
  const [view, setView] = useState<MainView>('dictionary');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<RemoteVersionInfo | null>(null);

  const [query, setQuery] = useState('');
  const [radicalOpen, setRadicalOpen] = useState(false);
  const [searchRes, setSearchRes] = useState<SearchResponse | null>(null);
  const [searching, setSearching] = useState(false);

  const [selectedWord, setSelectedWord] = useState<WordDetail | null>(null);
  const [wordStack, setWordStack] = useState<WordDetail[]>([]);
  const [loadingWord, setLoadingWord] = useState(false);
  const [mobileShowDetail, setMobileShowDetail] = useState(false);

  const [inspectKanji, setInspectKanji] = useState<string | null>(null);
  const [stats, setStats] = useState<DbStats | null>(null);

  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>(() => loadBookmarks());
  const [folders, setFolders] = useState<string[]>(() => loadFolders());
  const [history, setHistory] = useState<WordSummary[]>(() => loadHistory());
  const [activeFlashcardDeck, setActiveFlashcardDeck] = useState<{
    words: WordSummary[];
    title: string;
  } | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);

  // Android Hardware Back Button & Browser Back History Stack
  useBackNavigation(() => {
    if (sidebarOpen) {
      setSidebarOpen(false);
      return true;
    }
    if (updateInfo) {
      setUpdateInfo(null);
      return true;
    }
    if (inspectKanji) {
      setInspectKanji(null);
      return true;
    }
    if (settingsOpen) {
      setSettingsOpen(false);
      return true;
    }
    if (downloadOpen) {
      setDownloadOpen(false);
      return true;
    }
    if (radicalOpen) {
      setRadicalOpen(false);
      return true;
    }
    if (activeFlashcardDeck) {
      setActiveFlashcardDeck(null);
      return true;
    }
    if (wordStack.length > 0) {
      const prev = wordStack[wordStack.length - 1];
      setWordStack((s) => s.slice(0, -1));
      setSelectedWord(prev);
      return true;
    }
    if (mobileShowDetail) {
      setMobileShowDetail(false);
      return true;
    }
    if (view !== 'dictionary') {
      setView('dictionary');
      return true;
    }
    if (query.trim()) {
      setQuery('');
      return true;
    }
    return false; // Root screen reached -> allow exiting app
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', settings.theme === 'dark');
    saveSettings(settings);
  }, [settings]);

  const runUpdateCheck = async (): Promise<boolean> => {
    const remote = await checkForAppUpdate(settings.updateServerUrl);
    if (remote) {
      setUpdateInfo(remote);
      return true;
    }
    return false;
  };

  useEffect(() => {
    void runUpdateCheck();
    void fetchStats().then((st) => {
      if (st) {
        setStats(st);
        if (st.featured.length > 0) {
          void fetchWordDetail(st.featured[0].id).then((det) => {
            if (det) setSelectedWord(det);
          });
        }
      }
    });
  }, []);

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setSearchRes(null);
      setSearching(false);
      return;
    }
    setSearching(true);
    const timer = setTimeout(() => {
      void searchDictionary(q)
        .then((res) => {
          setSearchRes(res);
          if (res.words.length > 0 && window.innerWidth >= 1024) {
            void fetchWordDetail(res.words[0].id).then((det) => {
              if (det) setSelectedWord(det);
            });
          }
        })
        .finally(() => setSearching(false));
    }, 150);
    return () => clearTimeout(timer);
  }, [query]);

  const handleSelectWord = async (w: WordSummary, recordHistory = true) => {
    const wasAlreadyViewingDetail = mobileShowDetail && selectedWord && selectedWord.id !== w.id;
    const prevWord = selectedWord;
    setView('dictionary');
    setMobileShowDetail(true);
    setLoadingWord(true);
    if (recordHistory) setHistory(pushHistory(w));
    try {
      const det = await fetchWordDetail(w.id);
      if (det) {
        if (wasAlreadyViewingDetail && prevWord) {
          setWordStack((s) => [...s.slice(-8), prevWord]);
        }
        setSelectedWord(det);
      }
    } finally {
      setLoadingWord(false);
    }
  };

  const handleToggleBookmark = (word: WordSummary, folder: string) => {
    setBookmarks((prev) => {
      const ex = prev.find((b) => b.word.id === word.id);
      const next =
        ex && ex.folder === folder
          ? prev.filter((b) => b.word.id !== word.id)
          : ex
          ? prev.map((b) => (b.word.id === word.id ? { ...b, folder } : b))
          : [{ word, folder, addedAt: Date.now(), srsLevel: 0, nextReviewAt: Date.now() }, ...prev];
      saveBookmarks(next);
      return next;
    });
  };

  return (
    <div className="safe-app-shell min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <AppHeader
        view={view}
        bookmarksCount={bookmarks.length}
        onOpenSidebar={() => setSidebarOpen(true)}
        onSelectView={(v) => {
          setView(v);
          setMobileShowDetail(false);
        }}
        onOpenDownload={() => setDownloadOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenAdmin={() => setAdminOpen(true)}
      />

      <SidebarDrawer
        open={sidebarOpen}
        view={view}
        bookmarksCount={bookmarks.length}
        onSelectView={(v) => {
          setView(v);
          setMobileShowDetail(false);
        }}
        onOpenDownload={() => setDownloadOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onClose={() => setSidebarOpen(false)}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 pt-3 pb-8">
        {view === 'jlpt' && (
          <JlptExplorer
            settings={settings}
            onSelectWord={(w) => void handleSelectWord(w)}
            onInspectKanji={setInspectKanji}
            onStartFlashcards={(words, title) => {
              setActiveFlashcardDeck({ words, title });
              setView('study');
            }}
          />
        )}

        {view === 'study' && (
          <StudyCenter
            settings={settings}
            bookmarks={bookmarks}
            folders={folders}
            activeDeck={activeFlashcardDeck}
            onClearActiveDeck={() => setActiveFlashcardDeck(null)}
            onAddFolder={(name) =>
              setFolders((prev) => {
                const next = Array.from(new Set([...prev, name]));
                saveFolders(next);
                return next;
              })
            }
            onRemoveBookmark={(id) =>
              setBookmarks((prev) => {
                const next = prev.filter((b) => b.word.id !== id);
                saveBookmarks(next);
                return next;
              })
            }
            onSelectWord={(w) => void handleSelectWord(w)}
          />
        )}

        {view === 'dictionary' && (
          <div className="space-y-4">
            {/* Search Omnibox */}
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="w-5 h-5 text-rose-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={inputRef}
                    type="text"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setMobileShowDetail(false);
                    }}
                    placeholder="ဂျပန်စာ (漢字/かな)၊ Romaji သို့မဟုတ် မြန်မာလို ရှာပါ..."
                    className="w-full rounded-2xl bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-800 focus:border-sky-500 pl-11 pr-10 py-3 text-sm sm:text-base focus:outline-none transition font-mm"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuery('');
                        setMobileShowDetail(false);
                        inputRef.current?.focus();
                      }}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setRadicalOpen((r) => !r)}
                  className={`shrink-0 inline-flex items-center gap-1.5 rounded-2xl border-2 px-3.5 py-3 text-xs sm:text-sm font-bold transition cursor-pointer ${
                    radicalOpen
                      ? 'bg-rose-600 border-rose-600 text-white'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <Layers className="w-4 h-4" />
                  <span className="hidden sm:inline">部首</span>
                </button>
              </div>

              {!query && !mobileShowDetail && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  {QUICK_CHIPS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setQuery(c)}
                      className="shrink-0 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-sky-400 px-2.5 py-1 text-xs font-semibold font-jp cursor-pointer"
                    >
                      {c}
                    </button>
                  ))}
                </div>
              )}

              {radicalOpen && (
                <RadicalPicker
                  onInsertKanji={(lit) => {
                    setQuery((prev) => prev + lit);
                    setMobileShowDetail(false);
                  }}
                  onInspectKanji={setInspectKanji}
                  onClose={() => setRadicalOpen(false)}
                />
              )}
            </div>

            {/* Split Master-Detail View */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className={`lg:col-span-5 ${mobileShowDetail ? 'hidden lg:block' : 'block'}`}>
                <SearchResultsPane
                  query={query}
                  searching={searching}
                  searchRes={searchRes}
                  selectedWordId={selectedWord?.id}
                  settings={settings}
                  stats={stats}
                  history={history}
                  onSelectWord={(w, rec) => void handleSelectWord(w, rec)}
                  onInspectKanji={setInspectKanji}
                  onClearHistory={() => {
                    clearHistory();
                    setHistory([]);
                  }}
                  onOpenDownload={() => setDownloadOpen(true)}
                />
              </div>

              <div className={`lg:col-span-7 ${mobileShowDetail ? 'block' : 'hidden lg:block'}`}>
                {loadingWord ? (
                  <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-14 text-center text-sm text-slate-400 font-mm">
                    စကားလုံး အချက်အလက် ရယူနေပါသည်...
                  </div>
                ) : selectedWord ? (
                  <WordDetailView
                    word={selectedWord}
                    settings={settings}
                    bookmarks={bookmarks}
                    folders={folders}
                    onToggleBookmark={handleToggleBookmark}
                    onInspectKanji={setInspectKanji}
                    onQuickSearch={(q) => {
                      setQuery(q);
                      setMobileShowDetail(false);
                    }}
                    onBackMobile={() => {
                      if (wordStack.length > 0) {
                        const prev = wordStack[wordStack.length - 1];
                        setWordStack((s) => s.slice(0, -1));
                        setSelectedWord(prev);
                      } else {
                        setMobileShowDetail(false);
                      }
                    }}
                    onAdminUpdatedWord={(wordId, summaryMm, aiEnriched) => {
                      setSelectedWord((prev) =>
                        prev && prev.id === wordId ? { ...prev, summaryMm, aiEnriched } : prev
                      );
                      setSearchRes((prev) =>
                        prev
                          ? {
                              ...prev,
                              words: prev.words.map((w) =>
                                w.id === wordId ? { ...w, summaryMm } : w
                              ),
                            }
                          : prev
                      );
                    }}
                  />
                ) : null}
              </div>
            </div>
          </div>
        )}
      </main>

      <KanjiDetailModal
        literal={inspectKanji}
        settings={settings}
        onClose={() => setInspectKanji(null)}
        onSelectWord={(w) => void handleSelectWord(w)}
      />
      <SettingsModal
        open={settingsOpen}
        settings={settings}
        onUpdate={setSettings}
        onCheckUpdate={runUpdateCheck}
        onClose={() => setSettingsOpen(false)}
      />
      <AppDownloadModal open={downloadOpen} onClose={() => setDownloadOpen(false)} />
      <AdminCenterModal open={adminOpen} onClose={() => setAdminOpen(false)} />
      <UpdatePromptModal
        updateInfo={updateInfo}
        onDismiss={() => setUpdateInfo(null)}
      />
    </div>
  );
};

export default App;
