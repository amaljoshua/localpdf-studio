import { useEffect, useState } from 'react';
import {
  FileText,
  Menu,
  Moon,
  Search,
  Share2,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { CATEGORIES } from '../data/tools';
import { useStudioStore } from '../store/useStudioStore';

interface TopBarProps {
  onToggleMobileDock: () => void;
}

export function TopBar({ onToggleMobileDock }: TopBarProps) {
  const {
    categoryFilter,
    setCategoryFilter,
    theme,
    toggleTheme,
    setCommandPaletteOpen,
    setShareModalOpen,
  } = useStudioStore();

  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return (
    <header className="h-12 shrink-0 border-b border-subtle surface-panel px-3 flex items-center justify-between gap-2 select-none z-20">
      {/* Left: Brand + Offline Ready indicator */}
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onToggleMobileDock}
          className="lg:hidden p-1.5 rounded-md hover:bg-slate-500/15 text-secondary"
          aria-label="Toggle tools dock"
        >
          <Menu className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-indigo-500/15 border border-indigo-500/35 flex items-center justify-center">
            <FileText className="w-4 h-4 text-indigo-400" />
          </div>
          <span className="font-semibold text-sm tracking-tight text-primary whitespace-nowrap">
            LocalPDF Studio
          </span>
        </div>

        <span
          className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
          title={isOnline ? 'App cached & ready to work offline' : 'Running offline'}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
          {isOnline ? 'Offline Ready' : 'Offline Mode'}
        </span>
      </div>

      {/* Center: Quick Search + Category Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        <button
          type="button"
          onClick={() => setCommandPaletteOpen(true)}
          className="flex items-center gap-2 px-2.5 py-1 rounded-md surface-elevated border border-subtle hover:border-strong text-xs text-secondary transition-colors shrink-0"
          title="Search all 20 tools (Ctrl/Cmd + K)"
        >
          <Search className="w-3.5 h-3.5 text-muted" />
          <span className="hidden md:inline">Find tool...</span>
          <kbd className="hidden sm:inline-block text-[10px] px-1.5 py-0.5 rounded bg-slate-500/15 text-muted font-mono">
            ⌘K
          </kbd>
        </button>

        <div className="hidden xl:flex items-center gap-1 pl-1">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={`px-2 py-1 rounded-md text-xs font-medium transition-colors ${
              categoryFilter === 'all'
                ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/35'
                : 'text-secondary hover:bg-slate-500/10 border border-transparent'
            }`}
          >
            All (20)
          </button>
          {CATEGORIES.map((cat) => {
            const active = categoryFilter === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoryFilter(cat.id)}
                className={`px-2 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? `${cat.accentBg} ${cat.accentText} border ${cat.accentBorder}`
                    : 'text-secondary hover:bg-slate-500/10 border border-transparent'
                }`}
              >
                {cat.shortLabel}
              </button>
            );
          })}
        </div>
      </div>

      {/* Right: Privacy Pill + Theme Toggle + Share */}
      <div className="flex items-center gap-2 shrink-0">
        <div
          className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 text-[11px] font-medium"
          title="All PDF processing runs locally in your browser. Zero bytes are uploaded."
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>100% Local • 0 Bytes Uploaded</span>
        </div>

        <button
          type="button"
          onClick={toggleTheme}
          className="p-1.5 rounded-md surface-elevated border border-subtle hover:border-strong text-secondary hover:text-primary transition-colors"
          aria-label="Toggle color theme"
          title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
        >
          {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
        </button>

        <button
          type="button"
          onClick={() => setShareModalOpen(true)}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium transition-colors"
        >
          <Share2 className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Share Tool</span>
        </button>
      </div>
    </header>
  );
}
