import { useState, type DragEvent } from 'react';
import {
  FileText,
  FileUp,
  Moon,
  Search,
  Share2,
  ShieldCheck,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { TOOLS } from '../data/tools';
import { useStudioStore } from '../store/useStudioStore';
import type { ToolId } from '../types/pdf';
import { formatBytes } from '../utils/format';
import {
  CATEGORY_VISUALS,
  ORDERED_CATEGORY_VISUALS,
  TOOL_ICONS,
} from './toolVisuals';

interface HomeDirectoryProps {
  onSelectTool: (toolId: ToolId) => void;
  onOpenFilePicker: (accept?: string, multiple?: boolean) => void;
}

export function HomeDirectory({
  onSelectTool,
  onOpenFilePicker,
}: HomeDirectoryProps) {
  const {
    categoryFilter,
    setCategoryFilter,
    searchQuery,
    setSearchQuery,
    theme,
    toggleTheme,
    setShareModalOpen,
    files,
    imageQueue,
    pptSourceName,
    pptSourceSize,
    pptSlides,
    pptLegacyWarning,
    loadFiles,
    loadSamplePdf,
    clearWorkspace,
  } = useStudioStore();

  const [isDragging, setIsDragging] = useState(false);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredTools = TOOLS.filter((tool) => {
    if (categoryFilter !== 'all' && tool.category !== categoryFilter) {
      return false;
    }
    if (!normalizedQuery) return true;
    return (
      tool.name.toLowerCase().includes(normalizedQuery) ||
      tool.shortDesc.toLowerCase().includes(normalizedQuery) ||
      CATEGORY_VISUALS[tool.category].label
        .toLowerCase()
        .includes(normalizedQuery)
    );
  });

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => setIsDragging(false);

  const handleDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      await loadFiles(e.dataTransfer.files);
    }
  };

  const hasPptLoaded = pptSlides.length > 0 || Boolean(pptLegacyWarning);
  const hasLoadedFiles = files.length > 0 || imageQueue.length > 0 || hasPptLoaded;
  const loadedSummary =
    hasPptLoaded
      ? `${pptSourceName} (${pptLegacyWarning ? 'Legacy .ppt notice' : `${pptSlides.length} slides • ${formatBytes(pptSourceSize)}`})`
      : files.length > 0
      ? files.length === 1
        ? `${files[0].name} (${formatBytes(files[0].size)})`
        : `${files.length} PDFs (${formatBytes(files.reduce((a, f) => a + f.size, 0))})`
      : imageQueue.length > 0
      ? `${imageQueue.length} image${imageQueue.length === 1 ? '' : 's'} queued`
      : '';

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="h-screen w-screen flex flex-col overflow-hidden surface-app text-primary relative"
    >
      {/* Top Navigation Bar */}
      <header className="h-14 shrink-0 border-b border-subtle surface-panel px-2.5 sm:px-6 flex items-center justify-between gap-2 md:gap-4">
        <div className="flex items-center gap-2 md:gap-3 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#10B981]/15 border border-[#10B981]/30 flex items-center justify-center shrink-0">
            <FileText className="w-4 h-4 text-[#10B981]" />
          </div>
          <span className="font-bold text-sm sm:text-base tracking-tight text-primary whitespace-nowrap">
            PDF Tools Grid
          </span>
          <span className="hidden md:inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-0.5 rounded-full surface-elevated border border-subtle text-secondary whitespace-nowrap">
            <ShieldCheck className="w-3.5 h-3.5 text-[#10B981]" />
            Local Browser Processing • No Uploads
          </span>
        </div>

        {/* Single Search Bar */}
        <div className="flex-1 max-w-sm relative">
          <Search className="w-3.5 h-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={`Search ${TOOLS.length} tools...`}
            className="w-full min-h-[40px] md:min-h-0 pl-8 pr-8 py-1.5 text-xs rounded-lg surface-elevated border border-subtle focus:outline-none focus:border-strong text-primary placeholder:text-muted transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted hover:text-primary"
              aria-label="Clear tool search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 md:gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            className="min-h-[40px] min-w-[40px] md:min-h-0 md:min-w-0 p-2 rounded-lg surface-elevated border border-subtle hover:border-strong text-secondary hover:text-primary transition-colors flex items-center justify-center"
            aria-label="Toggle color theme"
            title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4" />
            ) : (
              <Moon className="w-4 h-4" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setShareModalOpen(true)}
            className="min-h-[40px] min-w-[40px] md:min-h-0 md:min-w-0 flex items-center justify-center gap-1.5 px-2.5 md:px-3 py-1.5 rounded-lg surface-elevated border border-subtle hover:border-strong text-xs font-medium text-primary transition-colors"
          >
            <Share2 className="w-3.5 h-3.5 text-secondary" />
            <span className="hidden sm:inline">Share Tool</span>
          </button>
        </div>
      </header>

      {/* Main Content Container */}
      <div className="flex-1 min-h-0 overflow-y-auto px-2.5 py-3 sm:px-6 md:py-4 flex flex-col gap-2.5 md:gap-3.5 max-w-[1480px] w-full mx-auto">
        {/* Category Filter Bar + Compact Quick-Drop Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 md:gap-3 shrink-0">
          <div className="flex items-center gap-1.5 overflow-x-auto md:flex-wrap max-w-full pb-0.5 md:pb-0">
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                categoryFilter === 'all'
                  ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100'
                  : 'surface-panel border-subtle text-secondary hover:text-primary hover:border-strong'
              }`}
            >
              All ({TOOLS.length})
            </button>
            {ORDERED_CATEGORY_VISUALS.map((cat) => {
              const active = categoryFilter === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryFilter(cat.id)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors flex items-center gap-1.5 ${
                    active
                      ? cat.activePillClass
                      : 'surface-panel border-subtle text-secondary hover:text-primary hover:border-strong'
                  }`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${cat.dotClass}`} />
                  {cat.label}
                </button>
              );
            })}
          </div>

          {/* Compact Quick-Drop / Loaded File Strip */}
          {hasLoadedFiles ? (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#10B981]/12 border border-[#10B981]/35 text-xs">
              <span className="w-2 h-2 rounded-full bg-[#10B981] shrink-0" />
              <span className="text-primary font-medium truncate max-w-[260px]">
                {loadedSummary}
              </span>
              {hasPptLoaded ? (
                <button
                  type="button"
                  onClick={() => onSelectTool('ppt-to-pdf')}
                  className="font-semibold text-[#06B6D4] hover:underline shrink-0"
                >
                  Open PPT to PDF →
                </button>
              ) : (
                <span className="hidden sm:inline text-secondary">
                  — pick a tool below
                </span>
              )}
              <button
                type="button"
                onClick={clearWorkspace}
                className="p-0.5 rounded hover:bg-white/10 text-secondary hover:text-primary"
                title="Clear loaded files"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl surface-panel border border-dashed border-strong text-xs">
              <FileUp className="w-3.5 h-3.5 text-secondary shrink-0" />
              <span className="hidden sm:inline text-secondary">
                Drop PDF / PPTX / image anywhere or
              </span>
              <button
                type="button"
                onClick={() =>
                  onOpenFilePicker(
                    '.pdf,.pptx,.ppt,image/jpeg,image/png,image/webp,.docx,.md,.html',
                    true
                  )
                }
                className="font-semibold text-primary hover:underline"
              >
                Browse File
              </button>
              <span className="text-muted">•</span>
              <button
                type="button"
                onClick={loadSamplePdf}
                className="inline-flex items-center gap-1 font-semibold text-[#10B981] hover:underline"
              >
                <Sparkles className="w-3 h-3" />
                Sample PDF
              </button>
            </div>
          )}
        </div>

        {/* 4x5 Responsive Color-Coded Bento Grid */}
        {filteredTools.length === 0 ? (
          <div className="flex-1 rounded-2xl surface-panel border border-subtle flex flex-col items-center justify-center p-10 text-center gap-2">
            <p className="text-sm font-semibold text-primary">
              No tools match "{searchQuery}"
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setCategoryFilter('all');
              }}
              className="text-xs font-medium text-[#10B981] hover:underline"
            >
              Reset filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2 md:gap-3 flex-1 content-start">
            {filteredTools.map((tool) => {
              const visual = CATEGORY_VISUALS[tool.category];
              const isHighlightedPpt = hasPptLoaded && tool.id === 'ppt-to-pdf';
              return (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => onSelectTool(tool.id)}
                  className={`group rounded-xl surface-panel border ${
                    isHighlightedPpt
                      ? 'border-[#06B6D4] ring-2 ring-[#06B6D4]/30'
                      : `border-subtle ${visual.hoverBorderClass}`
                  } p-2.5 md:p-3.5 text-left flex flex-col justify-between gap-2 md:gap-3 transition-all duration-150 hover:-translate-y-0.5 hover:shadow-xl cursor-pointer`}
                >
                  <div className="flex items-start justify-between gap-1.5 md:gap-2">
                    <div
                      className={`w-8 h-8 md:w-9 md:h-9 rounded-lg border flex items-center justify-center shrink-0 transition-transform duration-150 group-hover:scale-105 ${visual.iconBoxClass}`}
                    >
                      {TOOL_ICONS[tool.id]}
                    </div>
                    <span
                      className={`text-[9.5px] md:text-[10px] font-semibold px-1.5 md:px-2 py-0.5 rounded-full border truncate max-w-[92px] md:max-w-none ${visual.badgeClass}`}
                    >
                      {visual.label}
                    </span>
                  </div>

                  <div className="space-y-0.5 md:space-y-1 min-w-0">
                    <h2 className="text-[12.5px] md:text-[13.5px] font-semibold text-primary leading-snug truncate">
                      {tool.name}
                    </h2>
                    <p className="text-[11px] md:text-xs text-secondary truncate" title={tool.shortDesc}>
                      {tool.shortDesc}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Global Drag-and-Drop Overlay */}
      {isDragging && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs border-2 border-dashed border-[#10B981] flex items-center justify-center pointer-events-none">
          <div className="px-8 py-5 rounded-2xl surface-panel border border-[#10B981]/50 shadow-2xl text-center space-y-1">
            <p className="text-sm font-semibold text-primary">
              Drop files anywhere to load locally
            </p>
            <p className="text-xs text-secondary">
              Then click any of the 20 tool cards to process
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
