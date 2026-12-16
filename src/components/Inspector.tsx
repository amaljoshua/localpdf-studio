import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  FilePlus2,
  Loader2,
  Play,
  RotateCw,
  Share2,
  ShieldAlert,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { TOOLS, TOOL_MAP } from '../data/tools';
import { downloadOutput } from '../engines/runTool';
import { useIsMobile } from '../hooks/useIsMobile';
import { useStudioStore } from '../store/useStudioStore';
import type { ToolId } from '../types/pdf';
import { formatBytes, formatDeltaPercent } from '../utils/format';
import { SignatureCreator } from './SignatureCreator';
import { CATEGORY_VISUALS } from './toolVisuals';

interface InspectorProps {
  onOpenFilePicker: (accept?: string, multiple?: boolean) => void;
}

const CHAIN_TARGETS: Array<{ id: ToolId; label: string }> = [
  { id: 'compress', label: 'Compress' },
  { id: 'protect', label: 'Protect' },
  { id: 'watermark', label: 'Watermark' },
  { id: 'page-numbers', label: 'Number' },
  { id: 'scrub-metadata', label: 'Scrub' },
  { id: 'sign', label: 'Sign' },
];

export function Inspector({ onOpenFilePicker }: InspectorProps) {
  const {
    activeTool,
    files,
    pages,
    activePageId,
    selectedPageIds,
    selectAllPages,
    clearPageSelection,
    imageQueue,
    pptSlides,
    overlays,
    extractedTextBlocks,
    selectedEditElement,
    updateTextBlock,
    updateOverlay,
    pushHistorySnapshot,
    settings,
    updateSettings,
    rotatePage,
    rotateAllPages,
    insertBlankPage,
    applyCropMargins,
    processing,
    error,
    clearError,
    lastOutput,
    processCurrentTool,
    continueWithOutput,
    setShareModalOpen,
  } = useStudioStore();

  const isMobile = useIsMobile();
  const [chainTarget, setChainTarget] = useState<ToolId>('compress');
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);

  // Auto-open mobile sheet when an output or error arrives so user sees results immediately
  useEffect(() => {
    if (isMobile && (lastOutput || error)) {
      setMobileSheetOpen(true);
    }
  }, [isMobile, lastOutput, error]);

  const toolMeta = TOOL_MAP[activeTool];
  const visual = CATEGORY_VISUALS[toolMeta.category];
  const activePages = pages.filter((p) => !p.deleted);
  const currentPage = activePages.find((p) => p.id === activePageId) ?? activePages[0];
  const currentOverlays = currentPage ? overlays[currentPage.id] ?? [] : [];
  const currentBlocks = currentPage ? extractedTextBlocks[currentPage.id] ?? [] : [];
  const selectedTextBlock =
    selectedEditElement?.kind === 'text-block'
      ? currentBlocks.find((b) => b.id === selectedEditElement.id && !b.deleted) ?? null
      : null;
  const selectedOverlayItem =
    selectedEditElement?.kind === 'overlay'
      ? currentOverlays.find((o) => o.id === selectedEditElement.id) ?? null
      : null;
  const modifiedBlockCount = currentBlocks.filter((b) => b.modified || b.deleted).length;
  const totalRedactions = Object.values(overlays)
    .flat()
    .filter((o) => o.kind === 'redaction').length;

  const canRun =
    activeTool === 'office-to-pdf'
      ? true
      : activeTool === 'images-to-pdf'
      ? imageQueue.length > 0
      : activeTool === 'ppt-to-pdf'
      ? pptSlides.length > 0
      : files.length > 0;

  const ctaLabel =
    activeTool === 'pdf-to-text'
      ? 'Extract Text'
      : activeTool === 'ocr'
      ? 'Run OCR & Download'
      : activeTool === 'redact'
      ? 'Burn Redactions & Download'
      : 'Process & Download';

  const controlsContent = (
    <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
        {activeTool === 'merge' && (
          <div className="space-y-3">
            <p className="text-secondary leading-relaxed">
              Drop multiple PDFs into the stage, drag cards to reorder pages, or
              remove unwanted pages before merging.
            </p>
            <button
              type="button"
              onClick={() => onOpenFilePicker(toolMeta.accept, true)}
              className="w-full py-2 rounded-lg surface-elevated border border-subtle hover:border-strong text-primary font-medium"
            >
              + Add More PDFs
            </button>
            <div className="p-2.5 rounded-lg surface-elevated border border-subtle text-[11px] text-secondary">
              Loaded: <strong className="text-primary">{files.length}</strong>{' '}
              file(s), <strong className="text-primary">{activePages.length}</strong>{' '}
              total page(s).
            </div>
          </div>
        )}

        {activeTool === 'split' && (
          <div className="space-y-3">
            <label className="block text-[11px] font-medium text-secondary">
              Split Mode
            </label>
            <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg surface-elevated border border-subtle text-[11px]">
              {(
                [
                  ['every-n', 'Every N'],
                  ['ranges', 'Ranges'],
                  ['all-single', 'All 1p'],
                ] as const
              ).map(([val, lbl]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => updateSettings({ splitMode: val })}
                  className={`py-1.5 rounded ${
                    settings.splitMode === val
                      ? 'bg-indigo-600 text-white'
                      : 'text-secondary'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            {settings.splitMode === 'every-n' && (
              <div className="space-y-1">
                <label className="block text-[11px] text-secondary">
                  Pages per output PDF
                </label>
                <input
                  type="number"
                  min={1}
                  max={Math.max(1, activePages.length)}
                  value={settings.splitEveryN}
                  onChange={(e) =>
                    updateSettings({
                      splitEveryN: Math.max(1, parseInt(e.target.value, 10) || 1),
                    })
                  }
                  className="w-full px-2.5 py-1.5 rounded-md surface-elevated border border-subtle text-primary"
                />
              </div>
            )}

            {settings.splitMode === 'ranges' && (
              <div className="space-y-1">
                <label className="block text-[11px] text-secondary">
                  Range Groups (comma or semicolon)
                </label>
                <input
                  type="text"
                  value={settings.splitRanges}
                  onChange={(e) => updateSettings({ splitRanges: e.target.value })}
                  placeholder="e.g. 1-2, 3-5, 6"
                  className="w-full px-2.5 py-1.5 rounded-md surface-elevated border border-subtle text-primary font-mono"
                />
              </div>
            )}

            <p className="text-[11px] text-muted">
              Multiple parts automatically bundle into a clean `.zip` archive.
            </p>
          </div>
        )}

        {activeTool === 'organize' && (
          <div className="space-y-2.5">
            <p className="text-secondary leading-relaxed">
              Drag thumbnails to reorder pages, rotate individual pages, delete,
              or insert blank pages.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!canRun}
                onClick={() => insertBlankPage(currentPage?.id)}
                className="py-2 px-2.5 rounded-lg surface-elevated border border-subtle hover:border-strong disabled:opacity-40 flex items-center justify-center gap-1.5"
              >
                <FilePlus2 className="w-3.5 h-3.5" /> Insert Blank
              </button>
              <button
                type="button"
                disabled={!canRun}
                onClick={() => rotateAllPages(90)}
                className="py-2 px-2.5 rounded-lg surface-elevated border border-subtle hover:border-strong disabled:opacity-40 flex items-center justify-center gap-1.5"
              >
                <RotateCw className="w-3.5 h-3.5" /> Rotate All
              </button>
            </div>
          </div>
        )}

        {activeTool === 'extract' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-secondary">
                Selected: <strong className="text-primary">{selectedPageIds.length}</strong>
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={selectAllPages}
                  className="text-indigo-400 hover:underline"
                >
                  Select All
                </button>
                <button
                  type="button"
                  onClick={clearPageSelection}
                  className="text-muted hover:text-primary"
                >
                  Clear
                </button>
              </div>
            </div>
            <div className="space-y-1">
              <label className="block text-[11px] text-secondary">
                Or type page ranges (overrides clicks)
              </label>
              <input
                type="text"
                value={settings.extractRanges}
                onChange={(e) => updateSettings({ extractRanges: e.target.value })}
                placeholder="e.g. 1-3, 5, 8"
                className="w-full px-2.5 py-1.5 rounded-md surface-elevated border border-subtle text-primary font-mono"
              />
            </div>
          </div>
        )}

        {activeTool === 'rotate-crop' && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!currentPage}
                onClick={() => currentPage && rotatePage(currentPage.id, 90)}
                className="py-1.5 px-2 rounded-lg surface-elevated border border-subtle hover:border-strong flex items-center justify-center gap-1"
              >
                <RotateCw className="w-3.5 h-3.5" /> Page +90°
              </button>
              <button
                type="button"
                disabled={!canRun}
                onClick={() => rotateAllPages(90)}
                className="py-1.5 px-2 rounded-lg surface-elevated border border-subtle hover:border-strong flex items-center justify-center gap-1"
              >
                <RotateCw className="w-3.5 h-3.5" /> All +90°
              </button>
            </div>

            <div className="space-y-2 pt-1 border-t border-subtle">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-secondary">Crop Margins (%)</span>
                <select
                  value={settings.cropScope}
                  onChange={(e) =>
                    updateSettings({ cropScope: e.target.value as 'active' | 'all' })
                  }
                  className="px-2 py-0.5 rounded surface-elevated border border-subtle text-[11px] text-primary"
                >
                  <option value="active">Current Page</option>
                  <option value="all">All Pages</option>
                </select>
              </div>

              {(['top', 'right', 'bottom', 'left'] as const).map((edge) => (
                <div key={edge} className="space-y-0.5">
                  <div className="flex justify-between text-[11px] text-muted">
                    <span className="capitalize">{edge}</span>
                    <span>{Math.round(settings.cropMargins[edge] * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={0.4}
                    step={0.01}
                    value={settings.cropMargins[edge]}
                    onChange={(e) =>
                      updateSettings({
                        cropMargins: {
                          ...settings.cropMargins,
                          [edge]: parseFloat(e.target.value),
                        },
                      })
                    }
                    className="w-full accent-indigo-500"
                  />
                </div>
              ))}

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  disabled={!canRun}
                  onClick={() => applyCropMargins(settings.cropMargins, settings.cropScope)}
                  className="py-1.5 rounded-md bg-indigo-600/20 border border-indigo-500/40 text-indigo-300 font-medium"
                >
                  Apply Crop
                </button>
                <button
                  type="button"
                  onClick={() =>
                    applyCropMargins({ top: 0, right: 0, bottom: 0, left: 0 }, 'all')
                  }
                  className="py-1.5 rounded-md surface-elevated border border-subtle text-secondary"
                >
                  Reset
                </button>
              </div>
            </div>
          </div>
        )}

        {activeTool === 'compress' && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg surface-elevated border border-subtle text-[11px]">
              <button
                type="button"
                onClick={() => updateSettings({ compressMode: 'target-kb' })}
                className={`py-1.5 rounded ${
                  settings.compressMode === 'target-kb'
                    ? 'bg-emerald-600 text-white'
                    : 'text-secondary'
                }`}
              >
                Exact Target KB
              </button>
              <button
                type="button"
                onClick={() => updateSettings({ compressMode: 'lossless' })}
                className={`py-1.5 rounded ${
                  settings.compressMode === 'lossless'
                    ? 'bg-emerald-600 text-white'
                    : 'text-secondary'
                }`}
              >
                Lossless
              </button>
            </div>

            {settings.compressMode === 'target-kb' ? (
              <div className="space-y-2.5">
                <div className="grid grid-cols-4 gap-1.5">
                  {[100, 200, 250, 500].map((kb) => (
                    <button
                      key={kb}
                      type="button"
                      onClick={() => updateSettings({ targetKb: kb })}
                      className={`py-1.5 rounded-md border text-[11px] font-mono ${
                        settings.targetKb === kb
                          ? 'bg-emerald-500/15 border-emerald-500 text-emerald-300'
                          : 'surface-elevated border-subtle text-secondary'
                      }`}
                    >
                      &lt;{kb}K
                    </button>
                  ))}
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] text-secondary">
                    Custom Ceiling (KB)
                  </label>
                  <input
                    type="number"
                    min={20}
                    max={50000}
                    value={settings.targetKb}
                    onChange={(e) =>
                      updateSettings({
                        targetKb: Math.max(20, parseInt(e.target.value, 10) || 100),
                      })
                    }
                    className="w-full px-2.5 py-1.5 rounded-md surface-elevated border border-subtle text-primary font-mono"
                  />
                </div>
                <p className="text-[11px] text-muted leading-relaxed">
                  Binary-searches DPI & JPEG quality locally until output size is
                  strictly under your KB limit.
                </p>
              </div>
            ) : (
              <p className="text-[11px] text-secondary leading-relaxed">
                Strips unused objects and optimizes PDF object streams while
                keeping vectors & selectable text 100% lossless.
              </p>
            )}
          </div>
        )}

        {activeTool === 'images-to-pdf' && (
          <div className="space-y-3">
            <div className="space-y-1">
              <label className="block text-[11px] text-secondary">Page Size</label>
              <select
                value={settings.imgPageSize}
                onChange={(e) =>
                  updateSettings({
                    imgPageSize: e.target.value as 'a4' | 'letter' | 'fit',
                  })
                }
                className="w-full px-2.5 py-1.5 rounded-md surface-elevated border border-subtle text-primary"
              >
                <option value="a4">A4 (595 × 842 pt)</option>
                <option value="letter">US Letter (612 × 792 pt)</option>
                <option value="fit">Fit Exact Image Size</option>
              </select>
            </div>

            {settings.imgPageSize !== 'fit' && (
              <div className="space-y-1">
                <label className="block text-[11px] text-secondary">Orientation</label>
                <select
                  value={settings.imgOrientation}
                  onChange={(e) =>
                    updateSettings({
                      imgOrientation: e.target.value as 'auto' | 'portrait' | 'landscape',
                    })
                  }
                  className="w-full px-2.5 py-1.5 rounded-md surface-elevated border border-subtle text-primary"
                >
                  <option value="auto">Auto (Match Image)</option>
                  <option value="portrait">Portrait</option>
                  <option value="landscape">Landscape</option>
                </select>
              </div>
            )}

            <div className="space-y-1">
              <div className="flex justify-between text-[11px] text-secondary">
                <span>Margin</span>
                <span>{settings.imgMarginPt} pt</span>
              </div>
              <input
                type="range"
                min={0}
                max={64}
                step={4}
                value={settings.imgMarginPt}
                onChange={(e) =>
                  updateSettings({ imgMarginPt: parseInt(e.target.value, 10) })
                }
                className="w-full accent-indigo-500"
              />
            </div>
          </div>
        )}

        {activeTool === 'pdf-to-images' && (
          <div className="space-y-3">
            <div className="space-y-1">
              <label className="block text-[11px] text-secondary">Image Format</label>
              <div className="grid grid-cols-2 gap-1.5">
                {(['png', 'jpeg'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => updateSettings({ exportImageFormat: fmt })}
                    className={`py-1.5 rounded-md border uppercase font-medium ${
                      settings.exportImageFormat === fmt
                        ? 'bg-emerald-500/15 border-emerald-500 text-emerald-300'
                        : 'surface-elevated border-subtle text-secondary'
                    }`}
                  >
                    {fmt}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] text-secondary">Resolution Scale</label>
              <select
                value={settings.exportImageDpiScale}
                onChange={(e) =>
                  updateSettings({ exportImageDpiScale: parseFloat(e.target.value) })
                }
                className="w-full px-2.5 py-1.5 rounded-md surface-elevated border border-subtle text-primary"
              >
                <option value={1}>1x (72 DPI — Fast)</option>
                <option value={1.5}>1.5x (108 DPI — Crisp)</option>
                <option value={2}>2x (144 DPI — High-DPI)</option>
              </select>
            </div>
          </div>
        )}

        {activeTool === 'flatten' && (
          <div className="space-y-3">
            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.flattenForms}
                onChange={(e) => updateSettings({ flattenForms: e.target.checked })}
                className="mt-0.5 accent-indigo-500"
              />
              <span className="text-secondary">
                Flatten interactive AcroForm fields into page content
              </span>
            </label>
            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.flattenRasterizeFallback}
                onChange={(e) =>
                  updateSettings({ flattenRasterizeFallback: e.target.checked })
                }
                className="mt-0.5 accent-indigo-500"
              />
              <span className="text-secondary">
                Full static raster bake (locks annotations & signatures permanently)
              </span>
            </label>
          </div>
        )}

        {activeTool === 'annotate' && (() => {
          const isEditingTextBlock = Boolean(selectedTextBlock);
          const isEditingTextOverlay = selectedOverlayItem?.kind === 'text';
          const activeFontFamily = isEditingTextBlock
            ? selectedTextBlock!.fontFamily
            : isEditingTextOverlay
            ? selectedOverlayItem!.fontFamily ?? 'sans'
            : settings.annotateFontFamily;
          const activeFontSize = isEditingTextBlock
            ? selectedTextBlock!.fontSize
            : isEditingTextOverlay
            ? selectedOverlayItem!.fontSize
            : settings.annotateFontSize;
          const activeBold = isEditingTextBlock
            ? selectedTextBlock!.bold
            : isEditingTextOverlay
            ? selectedOverlayItem!.bold ?? false
            : settings.annotateBold;
          const activeItalic = isEditingTextBlock
            ? selectedTextBlock!.italic
            : isEditingTextOverlay
            ? selectedOverlayItem!.italic ?? false
            : settings.annotateItalic;
          const activeColor = isEditingTextBlock
            ? selectedTextBlock!.color
            : selectedOverlayItem && 'color' in selectedOverlayItem
            ? selectedOverlayItem.color
            : settings.annotateColor;
          const activeBgColor = isEditingTextOverlay
            ? selectedOverlayItem!.bgColor ?? 'transparent'
            : settings.annotateBgColor;

          const applyTextStyle = (patch: {
            fontFamily?: 'sans' | 'serif' | 'mono';
            fontSize?: number;
            bold?: boolean;
            italic?: boolean;
            color?: string;
            bgColor?: string;
          }) => {
            updateSettings({
              ...(patch.fontFamily ? { annotateFontFamily: patch.fontFamily } : {}),
              ...(patch.fontSize ? { annotateFontSize: patch.fontSize } : {}),
              ...(typeof patch.bold === 'boolean' ? { annotateBold: patch.bold } : {}),
              ...(typeof patch.italic === 'boolean' ? { annotateItalic: patch.italic } : {}),
              ...(patch.color ? { annotateColor: patch.color } : {}),
              ...(patch.bgColor ? { annotateBgColor: patch.bgColor } : {}),
            });
            if (currentPage && selectedTextBlock) {
              updateTextBlock(currentPage.id, selectedTextBlock.id, patch, true);
            } else if (currentPage && selectedOverlayItem?.kind === 'text') {
              pushHistorySnapshot();
              updateOverlay(currentPage.id, selectedOverlayItem.id, patch);
            } else if (currentPage && selectedOverlayItem && patch.color && 'color' in selectedOverlayItem) {
              pushHistorySnapshot();
              updateOverlay(currentPage.id, selectedOverlayItem.id, { color: patch.color });
            }
          };

          const subTools = [
            ['edit-text', 'Edit Text'],
            ['select', 'Select'],
            ['text', 'Add Text'],
            ['whiteout', 'Whiteout'],
            ['image', 'Image'],
            ['freehand', 'Pen'],
            ['highlight', 'Highlight'],
            ['rect', 'Rect'],
            ['ellipse', 'Circle'],
            ['line', 'Line'],
            ['arrow', 'Arrow'],
          ] as const;

          const showTextControls =
            settings.annotateSubTool === 'edit-text' ||
            settings.annotateSubTool === 'text' ||
            isEditingTextBlock ||
            isEditingTextOverlay;

          const showStrokeControls = ['freehand', 'rect', 'ellipse', 'line', 'arrow'].includes(
            settings.annotateSubTool
          );

          return (
            <div className="space-y-3">
              {/* Sub-tool Selector Grid */}
              <div className="grid grid-cols-3 gap-1">
                {subTools.map(([tool, label]) => (
                  <button
                    key={tool}
                    type="button"
                    onClick={() => updateSettings({ annotateSubTool: tool })}
                    className={`py-1.5 px-1 rounded-lg border text-[11px] font-medium transition-colors truncate ${
                      settings.annotateSubTool === tool
                        ? 'bg-[#8B5CF6]/20 border-[#8B5CF6] text-[#8B5CF6]'
                        : 'surface-elevated border-subtle text-secondary hover:text-primary'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {settings.annotateSubTool === 'edit-text' && !selectedTextBlock && (
                <p className="text-[11px] text-secondary leading-relaxed p-2.5 rounded-lg surface-elevated border border-subtle">
                  Hover any existing PDF text on the page and click to edit its
                  wording, font, size, or color, or drag to reposition.
                </p>
              )}

              {/* Image Upload when Insert Image active */}
              {settings.annotateSubTool === 'image' && (
                <div className="space-y-2">
                  <label className="block p-3 rounded-lg border border-dashed border-strong text-center text-xs text-secondary hover:border-[#8B5CF6] cursor-pointer">
                    {settings.pendingImageDataUrl
                      ? 'Change Image / Stamp (click page to place)'
                      : 'Upload PNG, JPG, or WebP Image'}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        const r = new FileReader();
                        r.onload = () =>
                          updateSettings({ pendingImageDataUrl: String(r.result) });
                        r.readAsDataURL(f);
                      }}
                    />
                  </label>
                  {settings.pendingImageDataUrl && (
                    <div className="p-1.5 rounded-lg bg-white border border-subtle">
                      <img
                        src={settings.pendingImageDataUrl}
                        alt="Stamp preview"
                        className="max-h-14 mx-auto object-contain"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Whiteout Color */}
              {settings.annotateSubTool === 'whiteout' && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-secondary">Whiteout Fill Color</span>
                    <input
                      type="color"
                      value={settings.whiteoutColor}
                      onChange={(e) => updateSettings({ whiteoutColor: e.target.value })}
                      className="w-7 h-5 rounded bg-transparent cursor-pointer"
                    />
                  </div>
                  <div className="flex gap-1.5">
                    {['#ffffff', '#f8fafc', '#fef9c3', '#000000'].map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => updateSettings({ whiteoutColor: c })}
                        className={`w-5 h-5 rounded border ${
                          settings.whiteoutColor === c
                            ? 'ring-2 ring-[#8B5CF6] border-white'
                            : 'border-strong'
                        }`}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* Text Formatting Controls (existing or new text) */}
              {showTextControls && (
                <div className="space-y-2.5 pt-1 border-t border-subtle">
                  {settings.annotateSubTool === 'text' && !isEditingTextOverlay && (
                    <div className="space-y-1">
                      <label className="block text-[11px] text-secondary">
                        Default New Text
                      </label>
                      <input
                        type="text"
                        value={settings.annotateTextDraft}
                        onChange={(e) =>
                          updateSettings({ annotateTextDraft: e.target.value })
                        }
                        className="w-full px-2.5 py-1.5 rounded-md surface-elevated border border-subtle text-primary"
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-1">
                    {(['sans', 'serif', 'mono'] as const).map((fam) => (
                      <button
                        key={fam}
                        type="button"
                        onClick={() => applyTextStyle({ fontFamily: fam })}
                        className={`py-1 rounded border text-[11px] capitalize ${
                          activeFontFamily === fam
                            ? 'bg-[#8B5CF6]/20 border-[#8B5CF6] text-[#8B5CF6]'
                            : 'surface-elevated border-subtle text-secondary'
                        }`}
                      >
                        {fam}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => applyTextStyle({ bold: !activeBold })}
                      className={`px-2.5 py-1 rounded border text-xs font-bold ${
                        activeBold
                          ? 'bg-[#8B5CF6]/20 border-[#8B5CF6] text-[#8B5CF6]'
                          : 'surface-elevated border-subtle text-secondary'
                      }`}
                    >
                      B
                    </button>
                    <button
                      type="button"
                      onClick={() => applyTextStyle({ italic: !activeItalic })}
                      className={`px-2.5 py-1 rounded border text-xs italic font-serif ${
                        activeItalic
                          ? 'bg-[#8B5CF6]/20 border-[#8B5CF6] text-[#8B5CF6]'
                          : 'surface-elevated border-subtle text-secondary'
                      }`}
                    >
                      I
                    </button>

                    <div className="flex-1 flex items-center gap-1.5 pl-1">
                      <span className="text-[11px] text-secondary">Size</span>
                      <input
                        type="number"
                        min={6}
                        max={72}
                        value={Math.round(activeFontSize)}
                        onChange={(e) =>
                          applyTextStyle({
                            fontSize: Math.max(6, Math.min(72, parseInt(e.target.value, 10) || 12)),
                          })
                        }
                        className="w-full px-2 py-1 rounded surface-elevated border border-subtle text-primary text-xs font-mono"
                      />
                    </div>
                  </div>

                  {(settings.annotateSubTool === 'text' || isEditingTextOverlay) && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-secondary">Text Box Fill</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => applyTextStyle({ bgColor: 'transparent' })}
                          className={`px-2 py-0.5 rounded border text-[10px] ${
                            activeBgColor === 'transparent'
                              ? 'border-[#8B5CF6] text-[#8B5CF6]'
                              : 'border-subtle text-secondary'
                          }`}
                        >
                          None
                        </button>
                        <button
                          type="button"
                          onClick={() => applyTextStyle({ bgColor: '#ffffff' })}
                          className={`w-5 h-5 rounded border bg-white ${
                            activeBgColor === '#ffffff' ? 'ring-2 ring-[#8B5CF6]' : 'border-strong'
                          }`}
                          title="White background"
                        />
                        <input
                          type="color"
                          value={activeBgColor === 'transparent' ? '#fef9c3' : activeBgColor}
                          onChange={(e) => applyTextStyle({ bgColor: e.target.value })}
                          className="w-6 h-5 rounded bg-transparent cursor-pointer"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Shared Color Palette */}
              {settings.annotateSubTool !== 'whiteout' &&
                settings.annotateSubTool !== 'image' && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] text-secondary">
                        {showTextControls ? 'Text Color' : 'Color'}
                      </span>
                      <input
                        type="color"
                        value={activeColor}
                        onChange={(e) => applyTextStyle({ color: e.target.value })}
                        className="w-6 h-5 rounded bg-transparent cursor-pointer"
                      />
                    </div>
                    <div className="flex items-center gap-1.5">
                      {['#111827', '#ef4444', '#2563eb', '#10b981', '#facc15', '#8b5cf6'].map(
                        (c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => applyTextStyle({ color: c })}
                            className={`w-5 h-5 rounded-full border ${
                              activeColor.toLowerCase() === c
                                ? 'ring-2 ring-[#8B5CF6] border-white'
                                : 'border-strong'
                            }`}
                            style={{ backgroundColor: c }}
                          />
                        )
                      )}
                    </div>
                  </div>
                )}

              {/* Stroke Width & Opacity */}
              {showStrokeControls && (
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-secondary">
                    <span>Stroke Width</span>
                    <span>{settings.annotateStrokeWidth}px</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={12}
                    value={settings.annotateStrokeWidth}
                    onChange={(e) =>
                      updateSettings({
                        annotateStrokeWidth: parseInt(e.target.value, 10),
                      })
                    }
                    className="w-full accent-[#8B5CF6]"
                  />
                </div>
              )}

              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-secondary">
                  <span>Opacity</span>
                  <span>{Math.round(settings.annotateOpacity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={settings.annotateOpacity}
                  onChange={(e) => {
                    const opacity = parseFloat(e.target.value);
                    updateSettings({ annotateOpacity: opacity });
                    if (currentPage && selectedOverlayItem) {
                      updateOverlay(currentPage.id, selectedOverlayItem.id, { opacity });
                    }
                  }}
                  className="w-full accent-[#8B5CF6]"
                />
              </div>

              <div className="text-[11px] text-muted flex justify-between pt-1 border-t border-subtle">
                <span>
                  Text edits: <strong className="text-primary">{modifiedBlockCount}</strong>
                </span>
                <span>
                  Added elements: <strong className="text-primary">{currentOverlays.length}</strong>
                </span>
              </div>
            </div>
          );
        })()}

        {activeTool === 'sign' && (
          <div className="space-y-3">
            <SignatureCreator />
            <div className="space-y-1 pt-1">
              <div className="flex justify-between text-[11px] text-secondary">
                <span>Stamp Width</span>
                <span>{Math.round(settings.signaturePlacementSize * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.12}
                max={0.5}
                step={0.02}
                value={settings.signaturePlacementSize}
                onChange={(e) =>
                  updateSettings({
                    signaturePlacementSize: parseFloat(e.target.value),
                  })
                }
                className="w-full accent-violet-500"
              />
            </div>
          </div>
        )}

        {activeTool === 'page-numbers' && (
          <div className="space-y-3">
            <div className="space-y-1">
              <label className="block text-[11px] text-secondary">Position</label>
              <select
                value={settings.pnPosition}
                onChange={(e) =>
                  updateSettings({
                    pnPosition: e.target.value as typeof settings.pnPosition,
                  })
                }
                className="w-full px-2.5 py-1.5 rounded-md surface-elevated border border-subtle text-primary"
              >
                <option value="bottom-center">Bottom Center</option>
                <option value="bottom-right">Bottom Right</option>
                <option value="bottom-left">Bottom Left</option>
                <option value="top-center">Top Center</option>
                <option value="top-right">Top Right</option>
                <option value="top-left">Top Left</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="block text-[11px] text-secondary">Format</label>
                <select
                  value={settings.pnFormat}
                  onChange={(e) =>
                    updateSettings({
                      pnFormat: e.target.value as typeof settings.pnFormat,
                    })
                  }
                  className="w-full px-2 py-1.5 rounded-md surface-elevated border border-subtle text-primary"
                >
                  <option value="page-x-of-y">Page X of Y</option>
                  <option value="page-x">Page X</option>
                  <option value="x-slash-y">X / Y</option>
                  <option value="x">X</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] text-secondary">Start #</label>
                <input
                  type="number"
                  min={0}
                  value={settings.pnStartNumber}
                  onChange={(e) =>
                    updateSettings({
                      pnStartNumber: parseInt(e.target.value, 10) || 1,
                    })
                  }
                  className="w-full px-2 py-1.5 rounded-md surface-elevated border border-subtle text-primary"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] text-secondary">
                Optional Header Text
              </label>
              <input
                type="text"
                value={settings.pnHeaderText}
                onChange={(e) => updateSettings({ pnHeaderText: e.target.value })}
                placeholder="e.g. Internal Report"
                className="w-full px-2.5 py-1.5 rounded-md surface-elevated border border-subtle text-primary"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] text-secondary">
                Optional Footer Text
              </label>
              <input
                type="text"
                value={settings.pnFooterText}
                onChange={(e) => updateSettings({ pnFooterText: e.target.value })}
                placeholder="e.g. Confidential"
                className="w-full px-2.5 py-1.5 rounded-md surface-elevated border border-subtle text-primary"
              />
            </div>
          </div>
        )}

        {activeTool === 'watermark' && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg surface-elevated border border-subtle text-[11px]">
              <button
                type="button"
                onClick={() => updateSettings({ wmType: 'text' })}
                className={`py-1 rounded ${
                  settings.wmType === 'text' ? 'bg-violet-600 text-white' : 'text-secondary'
                }`}
              >
                Text
              </button>
              <button
                type="button"
                onClick={() => updateSettings({ wmType: 'image' })}
                className={`py-1 rounded ${
                  settings.wmType === 'image' ? 'bg-violet-600 text-white' : 'text-secondary'
                }`}
              >
                Image
              </button>
            </div>

            {settings.wmType === 'text' ? (
              <>
                <input
                  type="text"
                  value={settings.wmText}
                  onChange={(e) => updateSettings({ wmText: e.target.value })}
                  placeholder="Watermark text"
                  className="w-full px-2.5 py-1.5 rounded-md surface-elevated border border-subtle text-primary"
                />
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-secondary">Color</span>
                  <input
                    type="color"
                    value={settings.wmColor}
                    onChange={(e) => updateSettings({ wmColor: e.target.value })}
                    className="w-8 h-6 rounded bg-transparent cursor-pointer"
                  />
                </div>
                <div className="space-y-0.5">
                  <div className="flex justify-between text-[11px] text-secondary">
                    <span>Size</span>
                    <span>{settings.wmFontSize}pt</span>
                  </div>
                  <input
                    type="range"
                    min={14}
                    max={96}
                    value={settings.wmFontSize}
                    onChange={(e) =>
                      updateSettings({ wmFontSize: parseInt(e.target.value, 10) })
                    }
                    className="w-full accent-violet-500"
                  />
                </div>
              </>
            ) : (
              <label className="block p-3 rounded-lg border border-dashed border-strong text-center text-secondary cursor-pointer hover:border-violet-400">
                {settings.wmImageDataUrl ? 'Change Watermark Image' : 'Select PNG/JPG Logo'}
                <input
                  type="file"
                  accept="image/png,image/jpeg"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const r = new FileReader();
                    r.onload = () => updateSettings({ wmImageDataUrl: String(r.result) });
                    r.readAsDataURL(f);
                  }}
                />
              </label>
            )}

            <div className="space-y-0.5">
              <div className="flex justify-between text-[11px] text-secondary">
                <span>Opacity</span>
                <span>{Math.round(settings.wmOpacity * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.05}
                max={0.85}
                step={0.05}
                value={settings.wmOpacity}
                onChange={(e) =>
                  updateSettings({ wmOpacity: parseFloat(e.target.value) })
                }
                className="w-full accent-violet-500"
              />
            </div>

            <div className="space-y-0.5">
              <div className="flex justify-between text-[11px] text-secondary">
                <span>Angle</span>
                <span>{settings.wmRotation}°</span>
              </div>
              <input
                type="range"
                min={-90}
                max={90}
                step={5}
                value={settings.wmRotation}
                onChange={(e) =>
                  updateSettings({ wmRotation: parseInt(e.target.value, 10) })
                }
                className="w-full accent-violet-500"
              />
            </div>

            <label className="flex items-center gap-2 cursor-pointer text-secondary">
              <input
                type="checkbox"
                checked={settings.wmTiled}
                onChange={(e) => updateSettings({ wmTiled: e.target.checked })}
                className="accent-violet-500"
              />
              <span>Repeat watermark (tiled grid)</span>
            </label>
          </div>
        )}

        {activeTool === 'protect' && (
          <div className="space-y-3">
            <div className="space-y-1">
              <label className="block text-[11px] text-secondary">
                Open Password (required to view)
              </label>
              <input
                type="password"
                value={settings.userPassword}
                onChange={(e) => updateSettings({ userPassword: e.target.value })}
                placeholder="Enter user password"
                className="w-full px-2.5 py-1.5 rounded-md surface-elevated border border-subtle text-primary"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-[11px] text-secondary">
                Owner Password (optional permissions lock)
              </label>
              <input
                type="password"
                value={settings.ownerPassword}
                onChange={(e) => updateSettings({ ownerPassword: e.target.value })}
                placeholder="Defaults to open password"
                className="w-full px-2.5 py-1.5 rounded-md surface-elevated border border-subtle text-primary"
              />
            </div>
            <div className="space-y-1.5 pt-1 border-t border-subtle">
              <span className="block text-[11px] font-medium text-secondary">
                Permissions
              </span>
              {(
                [
                  ['allowPrinting', 'Allow printing'],
                  ['allowCopying', 'Allow copying text & images'],
                  ['allowModifying', 'Allow editing & annotations'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex items-center gap-2 cursor-pointer text-secondary">
                  <input
                    type="checkbox"
                    checked={settings[key]}
                    onChange={(e) => updateSettings({ [key]: e.target.checked })}
                    className="accent-amber-500"
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </div>
        )}

        {activeTool === 'unlock' && (
          <div className="space-y-3">
            <div className="space-y-1">
              <label className="block text-[11px] text-secondary">
                PDF Password
              </label>
              <input
                type="password"
                value={settings.unlockPassword}
                onChange={(e) => updateSettings({ unlockPassword: e.target.value })}
                placeholder="Enter password to decrypt"
                className="w-full px-2.5 py-1.5 rounded-md surface-elevated border border-subtle text-primary"
              />
            </div>
            <p className="text-[11px] text-muted leading-relaxed">
              Decrypts your password-protected PDF locally and outputs an
              unlocked searchable PDF.
            </p>
          </div>
        )}

        {activeTool === 'redact' && (
          <div className="space-y-3">
            <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[11px] flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Drag black boxes over sensitive text. Affected pages are
                rasterized so underlying text is 100% destroyed.
              </span>
            </div>
            <div className="p-2.5 rounded-lg surface-elevated border border-subtle text-[11px] text-secondary">
              Queued redactions across document:{' '}
              <strong className="text-primary">{totalRedactions}</strong>
            </div>
            <div className="space-y-1">
              <label className="block text-[11px] text-secondary">
                Rasterization DPI Quality
              </label>
              <select
                value={settings.redactDpiScale}
                onChange={(e) =>
                  updateSettings({ redactDpiScale: parseFloat(e.target.value) })
                }
                className="w-full px-2.5 py-1.5 rounded-md surface-elevated border border-subtle text-primary"
              >
                <option value={1.5}>1.5x (Standard)</option>
                <option value={2}>2x (Crisp High-DPI)</option>
              </select>
            </div>
          </div>
        )}

        {activeTool === 'scrub-metadata' && (
          <div className="space-y-2.5">
            <p className="text-secondary leading-relaxed">
              Removes hidden Title, Author, Subject, Keywords, Creator,
              Producer, dates, and XMP XML streams.
            </p>
            {files[0]?.metadata ? (
              <div className="p-2.5 rounded-lg surface-elevated border border-subtle space-y-1 text-[11px]">
                <div className="font-semibold text-primary mb-1">Detected Metadata</div>
                <div>Title: {files[0].metadata.title || '—'}</div>
                <div>Author: {files[0].metadata.author || '—'}</div>
                <div>Creator: {files[0].metadata.creator || '—'}</div>
                <div>Producer: {files[0].metadata.producer || '—'}</div>
                <div>XMP Stream: {files[0].metadata.hasXmpMetadata ? 'Present' : 'None'}</div>
              </div>
            ) : (
              <div className="text-[11px] text-muted">
                Load a PDF to inspect its hidden metadata tags.
              </div>
            )}
          </div>
        )}

        {activeTool === 'ocr' && (
          <div className="space-y-3">
            <div className="space-y-1">
              <label className="block text-[11px] text-secondary">Language</label>
              <select
                value={settings.ocrLanguage}
                onChange={(e) => updateSettings({ ocrLanguage: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded-md surface-elevated border border-subtle text-primary"
              >
                <option value="eng">English (eng)</option>
                <option value="spa">Spanish (spa)</option>
                <option value="fra">French (fra)</option>
                <option value="deu">German (deu)</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="block text-[11px] text-secondary">Scope</label>
              <select
                value={settings.ocrPagesScope}
                onChange={(e) =>
                  updateSettings({ ocrPagesScope: e.target.value as 'all' | 'active' })
                }
                className="w-full px-2.5 py-1.5 rounded-md surface-elevated border border-subtle text-primary"
              >
                <option value="all">All Pages</option>
                <option value="active">Active Page Only</option>
              </select>
            </div>
            <p className="text-[11px] text-muted leading-relaxed">
              Lazy-loads Tesseract.js WASM on demand so initial page load stays
              minimal.
            </p>
          </div>
        )}

        {activeTool === 'pdf-to-text' && (
          <div className="space-y-3">
            <div className="space-y-1">
              <label className="block text-[11px] text-secondary">Output Format</label>
              <div className="grid grid-cols-2 gap-1.5">
                {(['markdown', 'txt'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => updateSettings({ extractTextFormat: fmt })}
                    className={`py-1.5 rounded-md border uppercase font-medium ${
                      settings.extractTextFormat === fmt
                        ? 'bg-rose-500/15 border-rose-500 text-rose-300'
                        : 'surface-elevated border-subtle text-secondary'
                    }`}
                  >
                    {fmt}
                  </button>
                ))}
              </div>
            </div>
            <label className="flex items-center gap-2 cursor-pointer text-secondary">
              <input
                type="checkbox"
                checked={settings.includePageBreaks}
                onChange={(e) =>
                  updateSettings({ includePageBreaks: e.target.checked })
                }
                className="accent-rose-500"
              />
              <span>Include page section dividers</span>
            </label>
          </div>
        )}

        {activeTool === 'office-to-pdf' && (
          <div className="space-y-3">
            <div className="space-y-1">
              <label className="block text-[11px] text-secondary">Output Page Size</label>
              <select
                value={settings.officePageSize}
                onChange={(e) =>
                  updateSettings({ officePageSize: e.target.value as 'a4' | 'letter' })
                }
                className="w-full px-2.5 py-1.5 rounded-md surface-elevated border border-subtle text-primary"
              >
                <option value="a4">A4 Portrait</option>
                <option value="letter">US Letter Portrait</option>
              </select>
            </div>
            <p className="text-[11px] text-muted leading-relaxed">
              Converts `.docx` (via Mammoth), Markdown, or HTML directly to a
              multi-page PDF in your browser.
            </p>
          </div>
        )}

        {activeTool === 'pdf-to-ppt' && (
          <div className="space-y-3">
            <div className="space-y-1">
              <label className="block text-[11px] text-secondary">Conversion Mode</label>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    ['visual', 'Visual Slide'],
                    ['editable', 'Editable Text'],
                  ] as const
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => updateSettings({ pdfToPptMode: mode })}
                    className={`py-1.5 px-2 rounded-lg border text-[11px] font-medium transition-colors ${
                      settings.pdfToPptMode === mode
                        ? 'bg-[#06B6D4]/15 border-[#06B6D4] text-[#06B6D4]'
                        : 'surface-elevated border-subtle text-secondary hover:text-primary'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] text-secondary">Slide DPI Scale</label>
              <select
                value={settings.pdfToPptDpiScale}
                onChange={(e) =>
                  updateSettings({ pdfToPptDpiScale: parseFloat(e.target.value) })
                }
                className="w-full px-2.5 py-1.5 rounded-md surface-elevated border border-subtle text-primary"
              >
                <option value={2}>2x (144 DPI — Recommended)</option>
                <option value={2.5}>2.5x (180 DPI — High)</option>
                <option value={3}>3x (216 DPI — Ultra Sharp)</option>
              </select>
            </div>

            <p className="text-[11px] text-muted leading-relaxed">
              {settings.pdfToPptMode === 'editable'
                ? 'Extracts text blocks as native PowerPoint text boxes while preserving background graphics.'
                : 'Places high-DPI full-bleed page renders onto matching-aspect-ratio slides so layouts stay exact.'}
            </p>
          </div>
        )}

        {activeTool === 'ppt-to-pdf' && (
          <div className="space-y-3">
            <div className="space-y-1">
              <label className="block text-[11px] text-secondary">PDF Quality</label>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    ['high', 'Crisp PNG'],
                    ['compact', 'Compact JPG'],
                  ] as const
                ).map(([q, label]) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => updateSettings({ pptPdfQuality: q })}
                    className={`py-1.5 px-2 rounded-lg border text-[11px] font-medium transition-colors ${
                      settings.pptPdfQuality === q
                        ? 'bg-[#06B6D4]/15 border-[#06B6D4] text-[#06B6D4]'
                        : 'surface-elevated border-subtle text-secondary hover:text-primary'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="p-2.5 rounded-lg surface-elevated border border-subtle text-[11px] text-secondary">
              Parsed slides ready: <strong className="text-primary">{pptSlides.length}</strong>
            </div>
            <p className="text-[11px] text-muted leading-relaxed">
              Parses `.pptx` XML, theme colors, shapes, tables, and embedded media
              100% locally in your browser.
            </p>
          </div>
        )}
      </div>
  );

  const statusAndOutputContent = (
    <>
      {error && (
        <div
          onClick={clearError}
          className="p-2.5 rounded-lg bg-[#F43F5E]/15 border border-[#F43F5E]/40 text-[#F43F5E] text-[11px] flex items-start gap-2 cursor-pointer"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {processing.active && (
        <div className="space-y-1.5">
          <div className="flex justify-between text-[11px] text-secondary">
            <span className="truncate">{processing.message}</span>
            <span className="font-mono">{processing.progress}%</span>
          </div>
          <div className="w-full h-1.5 rounded-full surface-elevated overflow-hidden">
            <div
              className="h-full bg-[#10B981] transition-all duration-200"
              style={{ width: `${processing.progress}%` }}
            />
          </div>
        </div>
      )}

      {lastOutput && (
        <div className="p-3 rounded-xl surface-elevated border border-emerald-500/30 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-1.5 text-emerald-400 text-xs font-semibold">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span className="truncate">{lastOutput.filename}</span>
            </div>
            <button
              type="button"
              onClick={() => downloadOutput(lastOutput)}
              className="p-1 rounded hover:bg-slate-500/20 text-primary"
              title="Download again"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
          </div>

          <p className="text-[11px] text-secondary">{lastOutput.summary}</p>

          {lastOutput.originalBytesSize && (
            <div className="text-[11px] font-mono text-primary flex items-center gap-1.5">
              <span>{formatBytes(lastOutput.originalBytesSize)}</span>
              <ArrowRight className="w-3 h-3 text-muted" />
              <span className="text-emerald-400 font-semibold">
                {formatBytes(lastOutput.outputBytesSize)}
              </span>
              <span className="text-muted">
                ({formatDeltaPercent(lastOutput.originalBytesSize, lastOutput.outputBytesSize)})
              </span>
            </div>
          )}

          {lastOutput.isPdf && (
            <div className="pt-2 border-t border-subtle space-y-1.5">
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted">
                Continue output in next tool
              </span>
              <div className="flex items-center gap-1.5">
                <select
                  value={chainTarget}
                  onChange={(e) => setChainTarget(e.target.value as ToolId)}
                  className="flex-1 px-2 py-1 rounded-md surface-panel border border-subtle text-[11px] text-primary"
                >
                  {TOOLS.filter(
                    (t) =>
                      t.id !== 'images-to-pdf' &&
                      t.id !== 'office-to-pdf' &&
                      t.id !== 'ppt-to-pdf'
                  ).map(
                    (t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    )
                  )}
                </select>
                <button
                  type="button"
                  onClick={() => continueWithOutput(chainTarget)}
                  className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-medium"
                >
                  Open
                </button>
              </div>
              <div className="flex flex-wrap gap-1">
                {CHAIN_TARGETS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => continueWithOutput(c.id)}
                    className="px-1.5 py-0.5 rounded bg-slate-500/15 hover:bg-indigo-500/20 text-[10px] text-secondary hover:text-primary"
                  >
                    → {c.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );

  if (isMobile) {
    return (
      <>
        {mobileSheetOpen && (
          <div
            className="fixed inset-0 z-30 bg-black/50 backdrop-blur-xs md:hidden"
            onClick={() => setMobileSheetOpen(false)}
          />
        )}

        {mobileSheetOpen && (
          <div className="fixed inset-x-2 bottom-[68px] z-40 max-h-[62vh] rounded-2xl surface-panel border border-strong shadow-2xl flex flex-col overflow-hidden md:hidden">
            <div className="px-3.5 py-2.5 border-b border-subtle flex items-center justify-between gap-2 shrink-0">
              <span
                className={`text-[10.5px] font-semibold px-2.5 py-0.5 rounded-full border truncate ${visual.badgeClass}`}
              >
                {visual.label} • {toolMeta.name}
              </span>
              <button
                type="button"
                onClick={() => setMobileSheetOpen(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-secondary hover:text-primary"
                aria-label="Close tool settings"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {controlsContent}
            {(error || processing.active || lastOutput) && (
              <div className="p-3 border-t border-subtle space-y-2 surface-elevated/40 shrink-0">
                {statusAndOutputContent}
              </div>
            )}
          </div>
        )}

        {/* Compact Mobile Collapsible Bottom Bar */}
        <div className="md:hidden shrink-0 rounded-xl surface-panel border border-subtle px-2.5 py-2 flex items-center gap-2 z-40 shadow-sm">
          <button
            type="button"
            onClick={() => setMobileSheetOpen((v) => !v)}
            className="min-h-[40px] px-3 rounded-xl surface-elevated border border-subtle text-xs font-semibold text-primary flex items-center gap-1.5 shrink-0"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-secondary" />
            <span>Settings</span>
            {(lastOutput || error) && (
              <span
                className={`w-2 h-2 rounded-full ${
                  error ? 'bg-[#F43F5E]' : 'bg-[#10B981]'
                }`}
              />
            )}
            {mobileSheetOpen ? (
              <ChevronDown className="w-3.5 h-3.5 text-secondary" />
            ) : (
              <ChevronUp className="w-3.5 h-3.5 text-secondary" />
            )}
          </button>

          <button
            type="button"
            disabled={!canRun || processing.active}
            onClick={() => processCurrentTool(true)}
            className="flex-1 min-h-[40px] px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-950 disabled:opacity-40 disabled:pointer-events-none text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm transition-colors"
          >
            {processing.active ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{processing.progress}%</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 fill-current" />
                <span className="truncate">{ctaLabel}</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setShareModalOpen(true)}
            title="Share Tool"
            aria-label="Share Tool"
            className="min-h-[40px] min-w-[40px] rounded-xl surface-elevated border border-subtle text-primary flex items-center justify-center shrink-0"
          >
            <Share2 className="w-4 h-4 text-secondary" />
          </button>
        </div>
      </>
    );
  }

  return (
    <aside className="w-full lg:w-[30%] min-h-0 rounded-2xl surface-panel border border-subtle flex flex-col overflow-hidden shadow-sm max-h-[45vh] lg:max-h-full">
      <div className="px-4 py-3 border-b border-subtle flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-secondary">
          Tool Settings
        </span>
        <span
          className={`text-[10.5px] font-semibold px-2.5 py-0.5 rounded-full border truncate ${visual.badgeClass}`}
        >
          {visual.label} • {toolMeta.name}
        </span>
      </div>

      {/* Tool-specific controls */}
      {controlsContent}

      {/* Footer: Error, Progress, CTA, Share & Output Chaining */}
      <div className="p-4 border-t border-subtle space-y-3 surface-elevated/40">
        {statusAndOutputContent}

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!canRun || processing.active}
            onClick={() => processCurrentTool(true)}
            className="flex-1 py-2.5 px-4 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-950 disabled:opacity-40 disabled:pointer-events-none text-xs font-semibold flex items-center justify-center gap-2 shadow-sm transition-colors"
          >
            {processing.active ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Processing...</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>{ctaLabel}</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setShareModalOpen(true)}
            title="Share Tool"
            className="py-2.5 px-3 rounded-xl surface-elevated border border-subtle hover:border-strong text-xs font-semibold text-primary flex items-center gap-1.5 transition-colors shrink-0"
          >
            <Share2 className="w-3.5 h-3.5 text-secondary" />
            <span className="hidden xl:inline">Share Tool</span>
          </button>
        </div>
      </div>
    </aside>
  );
}
