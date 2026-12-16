import {
  Archive,
  Crop,
  Droplets,
  Eraser,
  FileCode2,
  FileOutput,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  Hash,
  Image as ImageIcon,
  Images,
  KeyRound,
  Layers,
  Lock,
  Minimize2,
  PenTool,
  ScanText,
  Scissors,
  ShieldOff,
  X,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { CATEGORIES, TOOLS } from '../data/tools';
import { useStudioStore } from '../store/useStudioStore';
import type { ToolId } from '../types/pdf';

const TOOL_ICONS: Record<ToolId, ReactNode> = {
  merge: <Layers className="w-3.5 h-3.5" />,
  split: <Scissors className="w-3.5 h-3.5" />,
  organize: <FilePlus2 className="w-3.5 h-3.5" />,
  extract: <FileOutput className="w-3.5 h-3.5" />,
  'rotate-crop': <Crop className="w-3.5 h-3.5" />,
  compress: <Minimize2 className="w-3.5 h-3.5" />,
  'images-to-pdf': <Images className="w-3.5 h-3.5" />,
  'pdf-to-images': <ImageIcon className="w-3.5 h-3.5" />,
  flatten: <Archive className="w-3.5 h-3.5" />,
  annotate: <PenTool className="w-3.5 h-3.5" />,
  sign: <FileText className="w-3.5 h-3.5" />,
  'page-numbers': <Hash className="w-3.5 h-3.5" />,
  watermark: <Droplets className="w-3.5 h-3.5" />,
  protect: <Lock className="w-3.5 h-3.5" />,
  unlock: <KeyRound className="w-3.5 h-3.5" />,
  redact: <Eraser className="w-3.5 h-3.5" />,
  'scrub-metadata': <ShieldOff className="w-3.5 h-3.5" />,
  ocr: <ScanText className="w-3.5 h-3.5" />,
  'pdf-to-text': <FileCode2 className="w-3.5 h-3.5" />,
  'office-to-pdf': <FileSpreadsheet className="w-3.5 h-3.5" />,
};

interface ToolDockProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onOpenFilePicker?: (accept: string, multiple?: boolean) => void;
}

export function ToolDock({ mobileOpen, onCloseMobile }: ToolDockProps) {
  const { activeTool, setActiveTool, categoryFilter, searchQuery, setSearchQuery } =
    useStudioStore();

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const dockContent = (
    <aside className="w-[272px] shrink-0 h-full border-r border-subtle surface-panel flex flex-col overflow-hidden">
      <div className="px-3 py-2 border-b border-subtle flex items-center justify-between gap-2">
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Filter 20 tools..."
          className="w-full px-2.5 py-1 text-xs rounded-md surface-elevated border border-subtle focus:outline-none focus:border-indigo-500 text-primary placeholder:text-muted"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            className="p-1 text-muted hover:text-primary"
            aria-label="Clear filter"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto px-2 py-2 space-y-2.5">
        {CATEGORIES.filter(
          (cat) => categoryFilter === 'all' || categoryFilter === cat.id
        ).map((cat) => {
          const catTools = TOOLS.filter((t) => {
            if (t.category !== cat.id) return false;
            if (!normalizedQuery) return true;
            return (
              t.name.toLowerCase().includes(normalizedQuery) ||
              t.shortDesc.toLowerCase().includes(normalizedQuery)
            );
          });

          if (catTools.length === 0) return null;

          return (
            <div key={cat.id} className="space-y-0.5">
              <div className="flex items-center gap-1.5 px-2 py-0.5">
                <span className={`w-1.5 h-1.5 rounded-full ${cat.dotColor}`} />
                <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                  {cat.label}
                </span>
              </div>

              {catTools.map((tool) => {
                const isActive = activeTool === tool.id;
                return (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => {
                      setActiveTool(tool.id);
                      onCloseMobile();
                    }}
                    className={`w-full text-left px-2 py-1.5 rounded-md flex items-center gap-2 transition-all group border ${
                      isActive
                        ? `${cat.accentBg} ${cat.accentBorder} ${cat.accentText} font-medium`
                        : 'border-transparent hover:bg-slate-500/10 text-secondary hover:text-primary'
                    }`}
                    title={tool.shortDesc}
                  >
                    <span
                      className={`shrink-0 ${
                        isActive ? cat.accentText : 'text-muted group-hover:text-secondary'
                      }`}
                    >
                      {TOOL_ICONS[tool.id]}
                    </span>
                    <span className="text-xs truncate">{tool.name}</span>
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop persistent dock */}
      <div className="hidden lg:block h-full">{dockContent}</div>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-40 flex">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={onCloseMobile}
          />
          <div className="relative z-50 h-full">{dockContent}</div>
        </div>
      )}
    </>
  );
}
