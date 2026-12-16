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
  const { activeTool, setActiveTool, categoryFilter } = useStudioStore();

  const visibleCategories = CATEGORIES.filter(
    (cat) => categoryFilter === 'all' || categoryFilter === cat.id
  );

  const dockContent = (
    <aside className="w-[380px] xl:w-[412px] max-w-[92vw] shrink-0 h-full border-r border-subtle surface-app p-2.5 flex flex-col gap-2 overflow-y-auto lg:overflow-hidden">
      {/* Mobile drawer header */}
      <div className="flex lg:hidden items-center justify-between px-1 pb-1 border-b border-subtle">
        <span className="text-xs font-semibold text-primary">All 20 PDF Tools</span>
        <button
          type="button"
          onClick={onCloseMobile}
          className="p-1 rounded-md text-secondary hover:text-primary"
          aria-label="Close tools drawer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Compact 2-Column Bento Cards: All 20 tools visible without vertical scrolling */}
      <div className="flex-1 min-h-0 flex flex-col justify-between gap-2">
        {visibleCategories.map((cat) => {
          const catTools = TOOLS.filter((t) => t.category === cat.id);
          return (
            <section
              key={cat.id}
              className="rounded-xl surface-panel border border-subtle p-2 flex flex-col gap-1.5 shadow-xs"
            >
              <div className="flex items-center justify-between px-0.5">
                <div className="flex items-center gap-1.5">
                  <span className={`w-2 h-2 rounded-full ${cat.dotColor}`} />
                  <h2 className="text-[10.5px] font-bold uppercase tracking-wider text-primary">
                    {cat.label}
                  </h2>
                </div>
                <span
                  className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full border ${cat.accentBg} ${cat.accentText} ${cat.accentBorder}`}
                >
                  {cat.shortLabel} • {catTools.length}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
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
                      title={tool.shortDesc}
                      className={`px-2 py-1.5 rounded-lg flex items-center gap-2 border text-left transition-all group ${
                        isActive
                          ? `${cat.accentBg} ${cat.accentBorder} text-primary shadow-sm ring-1 ring-inset ring-white/10`
                          : 'surface-elevated/60 border-subtle hover:border-strong hover:surface-elevated text-secondary hover:text-primary'
                      }`}
                    >
                      <span
                        className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 ${
                          isActive
                            ? `${cat.accentBg} ${cat.accentText}`
                            : 'bg-slate-500/15 text-muted group-hover:text-primary'
                        }`}
                      >
                        {TOOL_ICONS[tool.id]}
                      </span>
                      <span className="text-[11.5px] font-medium leading-tight truncate">
                        {tool.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop persistent 2-column bento dock */}
      <div className="hidden lg:block h-full">{dockContent}</div>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-40 flex">
          <div
            className="fixed inset-0 bg-black/65 backdrop-blur-xs"
            onClick={onCloseMobile}
          />
          <div className="relative z-50 h-full">{dockContent}</div>
        </div>
      )}
    </>
  );
}
