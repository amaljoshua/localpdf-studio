import { useState, type DragEvent } from 'react';
import { FileUp, Lock, ShieldCheck, Sparkles, Trash2 } from 'lucide-react';
import { CATEGORY_MAP, TOOL_MAP } from '../data/tools';
import { useStudioStore } from '../store/useStudioStore';
import { formatBytes } from '../utils/format';
import { OfficeConvertEditor } from './OfficeConvertEditor';
import { PageCanvasEditor } from './PageCanvasEditor';
import { TextOutputPreview } from './TextOutputPreview';
import { ThumbnailGrid } from './ThumbnailGrid';

interface MainStageProps {
  onOpenFilePicker: (accept?: string, multiple?: boolean) => void;
}

export function MainStage({ onOpenFilePicker }: MainStageProps) {
  const {
    activeTool,
    files,
    pages,
    imageQueue,
    loadFiles,
    loadSamplePdf,
    clearWorkspace,
  } = useStudioStore();

  const [isDragging, setIsDragging] = useState(false);

  const toolMeta = TOOL_MAP[activeTool];
  const catMeta = CATEGORY_MAP[toolMeta.category];
  const activePages = pages.filter((p) => !p.deleted);

  const hasContent =
    activeTool === 'office-to-pdf'
      ? true
      : activeTool === 'images-to-pdf'
      ? imageQueue.length > 0
      : files.length > 0;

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

  return (
    <main
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="flex-1 min-w-0 h-full surface-app flex flex-col overflow-hidden relative"
    >
      {/* Active Tool Header Strip */}
      <div className="px-4 py-2.5 border-b border-subtle surface-panel/70 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className={`text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full border ${catMeta.accentBg} ${catMeta.accentText} ${catMeta.accentBorder}`}
          >
            {catMeta.shortLabel}
          </span>
          <h1 className="text-sm font-semibold text-primary truncate">
            {toolMeta.name}
          </h1>
          <span className="hidden md:inline text-xs text-muted truncate">
            — {toolMeta.shortDesc}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {files.length > 0 && activeTool !== 'images-to-pdf' && activeTool !== 'office-to-pdf' && (
            <span className="text-[11px] text-secondary font-mono">
              {files.length === 1 ? files[0].name : `${files.length} PDFs`} •{' '}
              {activePages.length}p •{' '}
              {formatBytes(files.reduce((a, f) => a + f.size, 0))}
            </span>
          )}

          <button
            type="button"
            onClick={() => onOpenFilePicker(toolMeta.accept, toolMeta.multiple)}
            className="px-2.5 py-1 rounded-md surface-elevated border border-subtle hover:border-strong text-xs font-medium text-primary flex items-center gap-1.5"
          >
            <FileUp className="w-3.5 h-3.5 text-indigo-400" />
            <span>{hasContent ? 'Add / Replace' : 'Open File'}</span>
          </button>

          {(files.length > 0 || imageQueue.length > 0) && (
            <button
              type="button"
              onClick={clearWorkspace}
              className="p-1.5 rounded-md surface-elevated border border-subtle hover:border-rose-500/40 text-muted hover:text-rose-400"
              title="Clear loaded files"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Stage Body */}
      <div className="flex-1 overflow-y-auto p-4">
        {!hasContent ? (
          <div className="h-full flex items-center justify-center">
            <div className="w-full max-w-xl rounded-2xl border-2 border-dashed border-strong surface-panel p-8 text-center space-y-5 shadow-lg">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center">
                <FileUp className="w-7 h-7 text-indigo-400" />
              </div>

              <div className="space-y-1.5">
                <h2 className="text-base font-semibold text-primary">
                  Drop PDFs, Images, DOCX, or Markdown anywhere
                </h2>
                <p className="text-xs text-secondary max-w-md mx-auto leading-relaxed">
                  Or click a tool on the left dock to configure it first. Every
                  byte stays on your device inside browser memory.
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onOpenFilePicker(toolMeta.accept, toolMeta.multiple)}
                  className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium transition-colors"
                >
                  Select File for {toolMeta.name}
                </button>
                <button
                  type="button"
                  onClick={loadSamplePdf}
                  className="px-4 py-2 rounded-lg surface-elevated border border-subtle hover:border-strong text-xs font-medium text-primary flex items-center gap-1.5 transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                  Try with Sample PDF
                </button>
              </div>

              <div className="pt-2 flex flex-wrap items-center justify-center gap-4 text-[11px] text-muted">
                <span className="flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" /> Zero Server Uploads
                </span>
                <span className="flex items-center gap-1">
                  <Lock className="w-3.5 h-3.5 text-amber-400" /> No Paywalls or Limits
                </span>
              </div>
            </div>
          </div>
        ) : toolMeta.workspaceMode === 'office' ? (
          <OfficeConvertEditor
            onBrowseClick={() => onOpenFilePicker(toolMeta.accept, false)}
          />
        ) : toolMeta.workspaceMode === 'text-result' ? (
          <TextOutputPreview />
        ) : toolMeta.workspaceMode === 'canvas' ? (
          <PageCanvasEditor />
        ) : (
          <ThumbnailGrid
            onAddMoreClick={() => onOpenFilePicker(toolMeta.accept, toolMeta.multiple)}
          />
        )}
      </div>

      {/* Drag-over backdrop */}
      {isDragging && (
        <div className="absolute inset-0 z-30 bg-indigo-600/20 backdrop-blur-xs border-2 border-dashed border-indigo-400 flex items-center justify-center pointer-events-none">
          <div className="px-6 py-4 rounded-xl surface-panel border border-indigo-400 shadow-2xl text-sm font-semibold text-primary">
            Drop files to process 100% locally
          </div>
        </div>
      )}
    </main>
  );
}
