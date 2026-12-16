import { useEffect, useState } from 'react';
import {
  FileText,
  LayoutGrid,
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
    <header className="h-12 shrink-0 border-b border-subtle surface-panel px-3.5 flex items-center justify-between gap-3 select-none z-20">
      {/* Left: Brand + Offline Status */}
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onToggleMobileDock}
          className="lg:hidden p-1.5 rounded-lg surface-elevated border border-subtle text-primary"
          aria-label="Toggle all 20 tools"
        >
          <LayoutGrid className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-indigo-500/20 border border-indigo-400/40 flex items-center justify-center shadow-xs">
            <FileText className="w-4 h-4 text-indigo-400" />
          </div>
          <span className="font-semibold text-sm tracking-tight text-primary whitespace-nowrap">
            LocalPDF Studio
          </span>
        </div>

        <span
          className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/35"
          title={isOnline ? 'App cached & ready to work offline' : 'Running offline'}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
          {isOnline ? 'Offline Ready' : 'Offline Mode'}
        </span>
      </div>

      {/* Center: Unified Command Search + Category Filter Pills */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
        <button
          type="button"
          onClick={() => setCommandPaletteOpen(true)}
          className="flex items-center gap-2 px-3 py-1.5 rounded-lg surface-elevated border border-subtle hover:border-strong text-xs font-medium text-secondary hover:text-primary transition-colors shrink-0"
          title="Search all 20 tools (Ctrl/Cmd + K)"
        >
          <Search className="w-3.5 h-3.5 text-indigo-400" />
          <span className="hidden sm:inline">Search 20 tools...</span>
          <kbd className="hidden md:inline-block text-[10px] px-1.5 py-0.5 rounded bg-slate-500/20 text-secondary font-mono">
            ⌘K
          </kbd>
        </button>

        <div className="hidden lg:flex items-center gap-1 p-0.5 rounded-lg surface-elevated border border-subtle">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
              categoryFilter === 'all'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-secondary hover:text-primary'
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
                className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap flex items-center gap-1.5 ${
                  active
                    ? `${cat.accentBg} ${cat.accentText} border ${cat.accentBorder}`
                    : 'text-secondary hover:text-primary border border-transparent'
                }`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${cat.dotColor}`} />
                {cat.shortLabel}
              </button>
            );
          })}
        </div>
      </div>

      {/* Right: Privacy Pill + Theme Toggle + Share Tool */}
      <div className="flex items-center gap-2 shrink-0">
        <div
          className="hidden xl:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[11px] font-semibold"
          title="All PDF processing runs locally in your browser. Zero bytes are uploaded."
        >
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
          <span>100% Local • 0 Bytes Uploaded</span>
        </div>

        <button
          type="button"
          onClick={toggleTheme}
          className="p-1.5 rounded-lg surface-elevated border border-subtle hover:border-strong text-secondary hover:text-primary transition-colors"
          aria-label="Toggle color theme"
          title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
        >
          {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
        </button>

        <button
          type="button"
          onClick={() => setShareModalOpen(true)}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors shadow-xs"
        >
          <Share2 className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Share Tool</span>
        </button>
      </div>
    </header>
  );
}
