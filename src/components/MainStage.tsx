import { useState, type DragEvent } from 'react';
import {
  FileUp,
  Lock,
  ShieldCheck,
  Sparkles,
  Trash2,
  Zap,
} from 'lucide-react';
import { TOOL_MAP } from '../data/tools';
import { useStudioStore } from '../store/useStudioStore';
import { formatBytes } from '../utils/format';
import { OfficeConvertEditor } from './OfficeConvertEditor';
import { PageCanvasEditor } from './PageCanvasEditor';
import { PptPreviewStage } from './PptPreviewStage';
import { TextOutputPreview } from './TextOutputPreview';
import { ThumbnailGrid } from './ThumbnailGrid';
import { CATEGORY_VISUALS, TOOL_ICONS } from './toolVisuals';

interface MainStageProps {
  onOpenFilePicker: (accept?: string, multiple?: boolean) => void;
}

export function MainStage({ onOpenFilePicker }: MainStageProps) {
  const {
    activeTool,
    files,
    pages,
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

  const toolMeta = TOOL_MAP[activeTool];
  const visual = CATEGORY_VISUALS[toolMeta.category];
  const activePages = pages.filter((p) => !p.deleted);

  const hasContent =
    activeTool === 'office-to-pdf'
      ? true
      : activeTool === 'images-to-pdf'
      ? imageQueue.length > 0
      : activeTool === 'ppt-to-pdf'
      ? pptSlides.length > 0 || Boolean(pptLegacyWarning)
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
      className="w-full lg:w-[70%] min-h-0 flex-1 lg:flex-none h-full rounded-2xl surface-panel border border-subtle flex flex-col overflow-hidden relative shadow-sm"
    >
      {/* Active Tool Context Bar */}
      <div className="px-2.5 py-2 md:px-4 md:py-3 border-b border-subtle surface-panel flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 ${visual.iconBoxClass}`}
          >
            {TOOL_ICONS[toolMeta.id]}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-semibold text-primary truncate">
                {toolMeta.name}
              </h1>
              <span
                className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${visual.badgeClass}`}
              >
                {visual.label}
              </span>
            </div>
            <p className="text-[11px] text-secondary truncate">
              {toolMeta.shortDesc}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {activeTool === 'ppt-to-pdf' && pptSlides.length > 0 && (
            <span className="text-[11px] text-secondary font-mono px-2.5 py-1 rounded-lg surface-elevated border border-subtle">
              {pptSourceName} • {pptSlides.length} slides • {formatBytes(pptSourceSize)}
            </span>
          )}

          {files.length > 0 &&
            activeTool !== 'images-to-pdf' &&
            activeTool !== 'office-to-pdf' &&
            activeTool !== 'ppt-to-pdf' && (
              <span className="text-[11px] text-secondary font-mono px-2.5 py-1 rounded-lg surface-elevated border border-subtle">
                {files.length === 1 ? files[0].name : `${files.length} PDFs`} •{' '}
                {activePages.length}p •{' '}
                {formatBytes(files.reduce((a, f) => a + f.size, 0))}
              </span>
            )}

          <button
            type="button"
            onClick={() => onOpenFilePicker(toolMeta.accept, toolMeta.multiple)}
            className="min-h-[40px] md:min-h-0 px-3 py-1.5 rounded-lg surface-elevated border border-subtle hover:border-strong text-xs font-semibold text-primary flex items-center gap-1.5 transition-colors"
          >
            <FileUp className="w-3.5 h-3.5 text-[#10B981]" />
            <span>{hasContent ? 'Add / Replace' : 'Open File'}</span>
          </button>

          {(files.length > 0 || imageQueue.length > 0 || pptSlides.length > 0 || pptLegacyWarning) && (
            <button
              type="button"
              onClick={clearWorkspace}
              className="min-h-[40px] min-w-[40px] md:min-h-0 md:min-w-0 p-1.5 rounded-lg surface-elevated border border-subtle hover:border-[#F43F5E]/50 text-secondary hover:text-[#F43F5E] transition-colors flex items-center justify-center"
              title="Clear loaded files"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Stage Body */}
      <div className="flex-1 overflow-y-auto px-2 py-2 md:p-4">
        {!hasContent ? (
          <div className="h-full flex items-center justify-center p-2">
            <div
              onClick={() => onOpenFilePicker(toolMeta.accept, toolMeta.multiple)}
              className="w-full max-w-xl rounded-2xl border-2 border-dashed border-strong hover:border-zinc-400 surface-elevated/40 p-8 md:p-10 text-center space-y-5 cursor-pointer transition-all group"
            >
              <div
                className={`w-14 h-14 mx-auto rounded-2xl border group-hover:scale-105 transition-transform flex items-center justify-center ${visual.iconBoxClass}`}
              >
                <FileUp className="w-7 h-7" />
              </div>

              <div className="space-y-1.5">
                <h2 className="text-base font-bold tracking-tight text-primary">
                  Drop your files here for {toolMeta.name}
                </h2>
                <p className="text-xs text-secondary max-w-md mx-auto leading-relaxed">
                  {toolMeta.shortDesc}. Everything runs locally in your browser —
                  no servers, no uploads, no limits.
                </p>
              </div>

              <div
                className="flex flex-wrap items-center justify-center gap-3 pt-1"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => onOpenFilePicker(toolMeta.accept, toolMeta.multiple)}
                  className="px-5 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-950 text-xs font-semibold transition-colors shadow-sm"
                >
                  {activeTool === 'ppt-to-pdf' ? 'Select .pptx File' : 'Select File'}
                </button>
                {activeTool !== 'ppt-to-pdf' && (
                  <button
                    type="button"
                    onClick={loadSamplePdf}
                    className="px-4 py-2.5 rounded-xl surface-panel border border-subtle hover:border-strong text-xs font-semibold text-primary flex items-center gap-1.5 transition-colors"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#10B981]" />
                    Try Sample PDF
                  </button>
                )}
              </div>

              <div className="pt-3 border-t border-subtle flex flex-wrap items-center justify-center gap-5 text-[11px] font-medium text-secondary">
                <span className="flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#10B981]" /> Zero
                  Uploads
                </span>
                <span className="flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5 text-[#F59E0B]" /> Instant
                  Processing
                </span>
                <span className="flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-[#F43F5E]" /> Private
                  Offline PWA
                </span>
              </div>
            </div>
          </div>
        ) : toolMeta.workspaceMode === 'ppt-preview' ? (
          <PptPreviewStage
            onBrowseClick={() => onOpenFilePicker(toolMeta.accept, false)}
          />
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
        <div className="absolute inset-0 z-30 bg-black/70 backdrop-blur-xs border-2 border-dashed border-[#10B981] flex items-center justify-center pointer-events-none">
          <div className="px-6 py-4 rounded-xl surface-panel border border-[#10B981]/50 shadow-2xl text-sm font-semibold text-primary">
            Drop files to process locally
          </div>
        </div>
      )}
    </main>
  );
}
