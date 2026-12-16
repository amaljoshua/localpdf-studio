import { useState, type DragEvent } from 'react';
import {
  FileUp,
  Lock,
  ShieldCheck,
  Sparkles,
  Trash2,
  Zap,
} from 'lucide-react';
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
      {/* Active Tool Context Bar */}
      <div className="px-4 py-2.5 border-b border-subtle surface-panel flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className={`text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${catMeta.accentBg} ${catMeta.accentText} ${catMeta.accentBorder}`}
          >
            {catMeta.shortLabel}
          </span>
          <h1 className="text-sm font-semibold text-primary truncate">
            {toolMeta.name}
          </h1>
          <span className="hidden xl:inline text-xs text-muted truncate">
            — {toolMeta.shortDesc}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {files.length > 0 &&
            activeTool !== 'images-to-pdf' &&
            activeTool !== 'office-to-pdf' && (
              <span className="text-[11px] text-secondary font-mono px-2 py-0.5 rounded surface-elevated border border-subtle">
                {files.length === 1 ? files[0].name : `${files.length} PDFs`} •{' '}
                {activePages.length}p •{' '}
                {formatBytes(files.reduce((a, f) => a + f.size, 0))}
              </span>
            )}

          <button
            type="button"
            onClick={() => onOpenFilePicker(toolMeta.accept, toolMeta.multiple)}
            className="px-3 py-1.5 rounded-lg surface-elevated border border-subtle hover:border-strong text-xs font-semibold text-primary flex items-center gap-1.5 transition-colors"
          >
            <FileUp className="w-3.5 h-3.5 text-indigo-400" />
            <span>{hasContent ? 'Add / Replace' : 'Open File'}</span>
          </button>

          {(files.length > 0 || imageQueue.length > 0) && (
            <button
              type="button"
              onClick={clearWorkspace}
              className="p-1.5 rounded-lg surface-elevated border border-subtle hover:border-rose-500/50 text-secondary hover:text-rose-400 transition-colors"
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
          <div className="h-full flex items-center justify-center p-2">
            <div
              onClick={() => onOpenFilePicker(toolMeta.accept, toolMeta.multiple)}
              className="w-full max-w-2xl rounded-2xl border-2 border-dashed border-strong hover:border-indigo-400/70 surface-panel p-8 md:p-10 text-center space-y-6 shadow-2xl cursor-pointer transition-all relative overflow-hidden group"
            >
              {/* Subtle ambient bento glow */}
              <div className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-72 h-72 rounded-full bg-indigo-500/12 blur-3xl" />

              <div className="relative space-y-4">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full surface-elevated border border-subtle text-[11px] font-semibold text-secondary">
                  <span className={`w-2 h-2 rounded-full ${catMeta.dotColor}`} />
                  <span>Active Tool:</span>
                  <span className="text-primary">{toolMeta.name}</span>
                </div>

                <div className="w-16 h-16 mx-auto rounded-2xl bg-indigo-500/20 border border-indigo-400/40 group-hover:scale-105 transition-transform flex items-center justify-center shadow-lg shadow-indigo-950/40">
                  <FileUp className="w-8 h-8 text-indigo-400" />
                </div>

                <div className="space-y-2">
                  <h2 className="text-lg font-bold tracking-tight text-primary">
                    Drop PDFs, Images, DOCX, or Markdown here
                  </h2>
                  <p className="text-xs text-secondary max-w-md mx-auto leading-relaxed">
                    {toolMeta.shortDesc}. Click anywhere in this dropzone or pick
                    any of the 20 tools on the left — every operation executes
                    locally in browser memory.
                  </p>
                </div>

                {/* Supported format badges */}
                <div className="flex flex-wrap items-center justify-center gap-1.5">
                  {['PDF', 'JPG / PNG / WebP', 'DOCX', 'Markdown / HTML'].map((fmt) => (
                    <span
                      key={fmt}
                      className="px-2.5 py-0.5 rounded-md surface-elevated border border-subtle text-[11px] font-mono text-secondary"
                    >
                      {fmt}
                    </span>
                  ))}
                </div>

                <div
                  className="flex flex-wrap items-center justify-center gap-3 pt-1"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => onOpenFilePicker(toolMeta.accept, toolMeta.multiple)}
                    className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-lg shadow-indigo-950/40 transition-colors"
                  >
                    Select File for {toolMeta.name}
                  </button>
                  <button
                    type="button"
                    onClick={loadSamplePdf}
                    className="px-4 py-2.5 rounded-xl surface-elevated border border-strong hover:border-emerald-400/60 text-xs font-semibold text-primary flex items-center gap-1.5 transition-colors"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                    Try with Sample PDF
                  </button>
                </div>

                <div className="pt-3 border-t border-subtle flex flex-wrap items-center justify-center gap-5 text-[11px] font-medium text-secondary">
                  <span className="flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" /> Zero
                    Server Uploads
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Zap className="w-3.5 h-3.5 text-sky-400" /> Instant Local
                    Processing
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-amber-400" /> No Limits or
                    Paywalls
                  </span>
                </div>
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
