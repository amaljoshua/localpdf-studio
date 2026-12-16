import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Maximize2,
  Redo2,
  Trash2,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useIsMobile } from '../hooks/useIsMobile';
import { useStudioStore } from '../store/useStudioStore';
import type { PageOverlay, PdfFontFamily } from '../types/pdf';
import { uid } from '../utils/format';
import {
  extractEditableTextBlocks,
  renderPageToCanvas,
  sampleBlockColorsFromCanvas,
} from '../utils/pdfjs';

type SelectedTarget =
  | { kind: 'text-block'; id: string }
  | { kind: 'overlay'; id: string }
  | null;

type InteractionState =
  | {
      mode: 'draw';
      start: { x: number; y: number };
      curr: { x: number; y: number };
      freehand: Array<{ x: number; y: number }>;
    }
  | {
      mode: 'move';
      target: NonNullable<SelectedTarget>;
      start: { x: number; y: number };
      initialBox?: { x: number; y: number; w: number; h: number };
      initialLine?: { x1: number; y1: number; x2: number; y2: number };
      initialPoints?: Array<{ x: number; y: number }>;
      moved: boolean;
    }
  | {
      mode: 'resize';
      target: NonNullable<SelectedTarget>;
      start: { x: number; y: number };
      initialBox: { x: number; y: number; w: number; h: number; fontSize?: number };
    }
  | null;

function fontFamilyCss(family: PdfFontFamily = 'sans'): string {
  if (family === 'serif') return 'Georgia, "Times New Roman", serif';
  if (family === 'mono') return '"Courier New", Consolas, monospace';
  return 'Inter, Helvetica, Arial, sans-serif';
}

export function PageCanvasEditor() {
  const {
    activeTool,
    files,
    pages,
    activePageId,
    setActivePageId,
    overlays,
    extractedTextBlocks,
    selectedEditElement: selected,
    setSelectedEditElement: setSelected,
    setPageTextBlocks,
    updateTextBlock,
    deleteTextBlock,
    duplicateTextBlock,
    addOverlay,
    updateOverlay,
    duplicateOverlay,
    removeOverlay,
    clearPageOverlays,
    pushHistorySnapshot,
    zoom,
    setZoom,
    settings,
    updateSettings,
    undo,
    redo,
    past,
    future,
  } = useStudioStore();

  const activePages = useMemo(() => pages.filter((p) => !p.deleted), [pages]);
  const activeIdx = Math.max(
    0,
    activePages.findIndex((p) => p.id === activePageId)
  );
  const currentPage = activePages[activeIdx];

  const isMobile = useIsMobile();
  const [renderedSrc, setRenderedSrc] = useState<{
    dataUrl: string;
    width: number;
    height: number;
  } | null>(null);
  const [rendering, setRendering] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [hoveredBlockId, setHoveredBlockId] = useState<string | null>(null);
  const [interaction, setInteraction] = useState<InteractionState>(null);

  const stageRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const inlineImageInputRef = useRef<HTMLInputElement>(null);
  const autoFitKeyRef = useRef<string | null>(null);
  const mobileDefaultedRef = useRef<boolean>(false);
  const pinchRef = useRef<{ dist: number; zoom: number } | null>(null);

  // Default mobile touch interaction to Select / Scroll mode
  useEffect(() => {
    if (isMobile && activeTool === 'annotate' && !mobileDefaultedRef.current) {
      mobileDefaultedRef.current = true;
      if (settings.annotateSubTool === 'edit-text') {
        updateSettings({ annotateSubTool: 'select' });
      }
    }
  }, [isMobile, activeTool, settings.annotateSubTool, updateSettings]);

  // Clear selection when page or tool changes
  useEffect(() => {
    setSelected(null);
    setEditingId(null);
    setHoveredBlockId(null);
  }, [currentPage?.id, activeTool, setSelected]);

  // Render page and lazily extract editable text blocks with canvas color sampling
  useEffect(() => {
    let cancelled = false;
    async function renderAndExtract() {
      if (!currentPage) {
        setRenderedSrc(null);
        return;
      }
      if (currentPage.isBlank) {
        setRenderedSrc({
          dataUrl: '',
          width: currentPage.width || 595,
          height: currentPage.height || 842,
        });
        return;
      }
      const sourceFile = files.find((f) => f.id === currentPage.sourceFileId);
      if (!sourceFile || sourceFile.isEncrypted) return;

      const renderScale = isMobile
        ? Math.max(window.devicePixelRatio || 1, 2)
        : 1.5;

      setRendering(true);
      try {
        const canvas = await renderPageToCanvas(
          sourceFile.bytes,
          currentPage.sourcePageIndex,
          renderScale,
          currentPage.rotation
        );
        if (cancelled) return;

        const baseW = canvas.width / renderScale;
        const baseH = canvas.height / renderScale;

        setRenderedSrc({
          dataUrl: canvas.toDataURL('image/png'),
          width: baseW,
          height: baseH,
        });

        // Auto-fit to screen width on mobile when a file is newly opened
        if (isMobile && autoFitKeyRef.current !== sourceFile.id) {
          autoFitKeyRef.current = sourceFile.id;
          const availW = Math.max(
            240,
            (scrollContainerRef.current?.clientWidth || window.innerWidth) - 16
          );
          setZoom(Math.max(0.35, Math.min(2, availW / baseW)));
        }

        // Extract text blocks once per page if not yet extracted
        const existingBlocks = useStudioStore.getState().extractedTextBlocks[currentPage.id];
        if (!existingBlocks) {
          const blocks = await extractEditableTextBlocks(
            sourceFile.bytes,
            currentPage.sourcePageIndex,
            currentPage.rotation
          );
          if (cancelled) return;
          const sampled = blocks.map((b) => {
            const { bgColor, color } = sampleBlockColorsFromCanvas(canvas, b);
            return { ...b, bgColor, color };
          });
          setPageTextBlocks(currentPage.id, sampled);
        }
      } finally {
        if (!cancelled) setRendering(false);
      }
    }
    renderAndExtract();
    return () => {
      cancelled = true;
    };
  }, [currentPage, files, isMobile, setPageTextBlocks, setZoom]);

  // Delete selected element via Delete/Backspace when not typing inside textarea/input
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!currentPage || !selected) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        if (selected.kind === 'text-block') {
          deleteTextBlock(currentPage.id, selected.id);
        } else {
          removeOverlay(currentPage.id, selected.id);
        }
        setSelected(null);
        setEditingId(null);
      } else if (e.key === 'Escape') {
        setSelected(null);
        setEditingId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentPage, selected, deleteTextBlock, removeOverlay, setSelected]);

  if (!currentPage) return null;

  const pageOverlays = overlays[currentPage.id] ?? [];
  const textBlocks = (extractedTextBlocks[currentPage.id] ?? []).filter(
    (b) => !b.deleted
  );
  const deletedBlocks = (extractedTextBlocks[currentPage.id] ?? []).filter(
    (b) => b.deleted
  );
  const modifiedBlocks = textBlocks.filter((b) => b.modified);

  const baseWidth = renderedSrc?.width ?? currentPage.width ?? 595;
  const baseHeight = renderedSrc?.height ?? currentPage.height ?? 842;
  const displayW = Math.round(baseWidth * zoom);
  const displayH = Math.round(baseHeight * zoom);

  const getNormalizedCoords = (clientX: number, clientY: number) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return { x: 0, y: 0 };
    return {
      x: Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (clientY - rect.top) / rect.height)),
    };
  };

  const isEditPdf = activeTool === 'annotate';
  const subTool = settings.annotateSubTool;
  const isDragDrawSubTool = ['freehand', 'highlight', 'rect', 'ellipse', 'line', 'arrow', 'whiteout'].includes(
    subTool
  );
  const isDrawingMode =
    activeTool === 'redact' ||
    activeTool === 'sign' ||
    (isEditPdf && (isDragDrawSubTool || subTool === 'text' || subTool === 'image'));
  const captureSingleTouchDraw =
    activeTool === 'redact' || (isEditPdf && isDragDrawSubTool);

  const handleFitToWidth = () => {
    const availW = Math.max(
      240,
      (scrollContainerRef.current?.clientWidth || window.innerWidth) - 16
    );
    setZoom(Math.max(0.35, Math.min(2, availW / baseWidth)));
  };

  const placeImageAt = (dataUrl: string, pt: { x: number; y: number }) => {
    const img = new Image();
    img.onload = () => {
      const ratio = img.naturalWidth > 0 ? img.naturalHeight / img.naturalWidth : 0.75;
      const w = 0.28;
      const h = Math.min(0.6, Math.max(0.06, (w * displayW * ratio) / displayH));
      const id = uid('img');
      addOverlay(currentPage.id, {
        id,
        kind: 'image',
        x: Math.max(0, Math.min(1 - w, pt.x - w / 2)),
        y: Math.max(0, Math.min(1 - h, pt.y - h / 2)),
        w,
        h,
        dataUrl,
        opacity: settings.annotateOpacity,
      });
      setSelected({ kind: 'overlay', id });
    };
    img.src = dataUrl;
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Clicking empty background deselects active element
    if (e.target === stageRef.current || (e.target as HTMLElement).dataset.stageBg === 'true') {
      setSelected(null);
      setEditingId(null);
    }

    if (!isDrawingMode) return;
    const pt = getNormalizedCoords(e.clientX, e.clientY);

    if (activeTool === 'sign') {
      if (!settings.signatureDataUrl) return;
      const w = settings.signaturePlacementSize;
      const h = w * 0.35;
      const id = uid('sig');
      addOverlay(currentPage.id, {
        id,
        kind: 'signature',
        x: Math.max(0, Math.min(1 - w, pt.x - w / 2)),
        y: Math.max(0, Math.min(1 - h, pt.y - h / 2)),
        w,
        h,
        dataUrl: settings.signatureDataUrl,
      });
      setSelected({ kind: 'overlay', id });
      return;
    }

    if (isEditPdf && subTool === 'image') {
      if (settings.pendingImageDataUrl) {
        placeImageAt(settings.pendingImageDataUrl, pt);
      } else {
        inlineImageInputRef.current?.click();
      }
      return;
    }

    if (isEditPdf && subTool === 'text') {
      const id = uid('txt');
      addOverlay(currentPage.id, {
        id,
        kind: 'text',
        x: Math.min(0.82, pt.x),
        y: Math.min(0.92, pt.y),
        w: 0.24,
        h: 0.05,
        text: settings.annotateTextDraft || 'New text',
        fontSize: settings.annotateFontSize,
        fontFamily: settings.annotateFontFamily,
        bold: settings.annotateBold,
        italic: settings.annotateItalic,
        color: settings.annotateColor,
        bgColor: settings.annotateBgColor,
        opacity: settings.annotateOpacity,
      });
      setSelected({ kind: 'overlay', id });
      setEditingId(id);
      return;
    }

    setInteraction({
      mode: 'draw',
      start: pt,
      curr: pt,
      freehand: subTool === 'freehand' ? [pt] : [],
    });
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!interaction) return;
    const pt = getNormalizedCoords(e.clientX, e.clientY);

    if (interaction.mode === 'draw') {
      setInteraction({
        ...interaction,
        curr: pt,
        freehand:
          subTool === 'freehand' ? [...interaction.freehand, pt] : interaction.freehand,
      });
      return;
    }

    const dx = pt.x - interaction.start.x;
    const dy = pt.y - interaction.start.y;

    if (interaction.mode === 'move') {
      if (!interaction.moved && (Math.abs(dx) > 0.002 || Math.abs(dy) > 0.002)) {
        pushHistorySnapshot();
        interaction.moved = true;
      }
      if (!interaction.moved) return;

      if (interaction.target.kind === 'text-block' && interaction.initialBox) {
        updateTextBlock(currentPage.id, interaction.target.id, {
          x: Math.max(0, Math.min(1 - interaction.initialBox.w, interaction.initialBox.x + dx)),
          y: Math.max(0, Math.min(1 - interaction.initialBox.h, interaction.initialBox.y + dy)),
        });
      } else if (interaction.target.kind === 'overlay') {
        if (interaction.initialBox) {
          updateOverlay(currentPage.id, interaction.target.id, {
            x: Math.max(0, Math.min(1 - interaction.initialBox.w, interaction.initialBox.x + dx)),
            y: Math.max(0, Math.min(1 - interaction.initialBox.h, interaction.initialBox.y + dy)),
          });
        } else if (interaction.initialLine) {
          updateOverlay(currentPage.id, interaction.target.id, {
            x1: Math.max(0, Math.min(1, interaction.initialLine.x1 + dx)),
            y1: Math.max(0, Math.min(1, interaction.initialLine.y1 + dy)),
            x2: Math.max(0, Math.min(1, interaction.initialLine.x2 + dx)),
            y2: Math.max(0, Math.min(1, interaction.initialLine.y2 + dy)),
          });
        } else if (interaction.initialPoints) {
          updateOverlay(currentPage.id, interaction.target.id, {
            points: interaction.initialPoints.map((p) => ({
              x: Math.max(0, Math.min(1, p.x + dx)),
              y: Math.max(0, Math.min(1, p.y + dy)),
            })),
          });
        }
      }
      return;
    }

    if (interaction.mode === 'resize') {
      const nextW = Math.max(0.03, Math.min(1 - interaction.initialBox.x, interaction.initialBox.w + dx));
      const nextH = Math.max(0.015, Math.min(1 - interaction.initialBox.y, interaction.initialBox.h + dy));
      if (interaction.target.kind === 'text-block') {
        const scaleRatio = nextH / Math.max(0.015, interaction.initialBox.h);
        const nextFont = interaction.initialBox.fontSize
          ? Math.max(7, Math.min(72, Math.round(interaction.initialBox.fontSize * scaleRatio)))
          : undefined;
        updateTextBlock(currentPage.id, interaction.target.id, {
          w: nextW,
          h: nextH,
          ...(nextFont ? { fontSize: nextFont } : {}),
        });
      } else {
        updateOverlay(currentPage.id, interaction.target.id, {
          w: nextW,
          h: nextH,
        });
      }
    }
  };

  const handleStagePointerUp = () => {
    if (!interaction) return;

    if (interaction.mode === 'draw') {
      const { start, curr, freehand } = interaction;
      const x = Math.min(start.x, curr.x);
      const y = Math.min(start.y, curr.y);
      const w = Math.abs(curr.x - start.x);
      const h = Math.abs(curr.y - start.y);

      if (activeTool === 'redact') {
        if (w > 0.01 && h > 0.008) {
          addOverlay(currentPage.id, { id: uid('red'), kind: 'redaction', x, y, w, h });
        }
      } else if (isEditPdf) {
        if (subTool === 'freehand' && freehand.length > 1) {
          const id = uid('fh');
          addOverlay(currentPage.id, {
            id,
            kind: 'freehand',
            points: freehand,
            color: settings.annotateColor,
            strokeWidth: settings.annotateStrokeWidth,
            opacity: settings.annotateOpacity,
          });
        } else if ((subTool === 'line' || subTool === 'arrow') && (w > 0.01 || h > 0.01)) {
          const id = uid(subTool);
          addOverlay(currentPage.id, {
            id,
            kind: subTool,
            x1: start.x,
            y1: start.y,
            x2: curr.x,
            y2: curr.y,
            color: settings.annotateColor,
            strokeWidth: settings.annotateStrokeWidth,
            opacity: settings.annotateOpacity,
          });
          setSelected({ kind: 'overlay', id });
        } else if (subTool === 'whiteout' && w > 0.008 && h > 0.006) {
          const id = uid('wo');
          addOverlay(currentPage.id, {
            id,
            kind: 'whiteout',
            x,
            y,
            w,
            h,
            color: settings.whiteoutColor,
            opacity: settings.annotateOpacity,
          });
          setSelected({ kind: 'overlay', id });
        } else if (subTool === 'highlight' && w > 0.01 && h > 0.006) {
          const id = uid('hl');
          addOverlay(currentPage.id, {
            id,
            kind: 'highlight',
            x,
            y,
            w,
            h,
            color: settings.annotateColor === '#111827' ? '#facc15' : settings.annotateColor,
            opacity: Math.min(0.65, settings.annotateOpacity === 1 ? 0.35 : settings.annotateOpacity),
          });
          setSelected({ kind: 'overlay', id });
        } else if ((subTool === 'rect' || subTool === 'ellipse') && w > 0.01 && h > 0.008) {
          const id = uid(subTool);
          addOverlay(currentPage.id, {
            id,
            kind: subTool,
            x,
            y,
            w,
            h,
            color: settings.annotateColor,
            strokeWidth: settings.annotateStrokeWidth,
            opacity: settings.annotateOpacity,
          });
          setSelected({ kind: 'overlay', id });
        }
      }
    }

    setInteraction(null);
  };

  const startMoveOverlay = (e: React.PointerEvent, ov: PageOverlay) => {
    e.stopPropagation();
    setSelected({ kind: 'overlay', id: ov.id });
    const pt = getNormalizedCoords(e.clientX, e.clientY);
    switch (ov.kind) {
      case 'line':
      case 'arrow':
        setInteraction({
          mode: 'move',
          target: { kind: 'overlay', id: ov.id },
          start: pt,
          initialLine: { x1: ov.x1, y1: ov.y1, x2: ov.x2, y2: ov.y2 },
          moved: false,
        });
        break;
      case 'freehand':
        setInteraction({
          mode: 'move',
          target: { kind: 'overlay', id: ov.id },
          start: pt,
          initialPoints: ov.points.map((p) => ({ ...p })),
          moved: false,
        });
        break;
      default:
        setInteraction({
          mode: 'move',
          target: { kind: 'overlay', id: ov.id },
          start: pt,
          initialBox: { x: ov.x, y: ov.y, w: ov.w ?? 0.2, h: ov.h ?? 0.05 },
          moved: false,
        });
        break;
    }
  };

  const startResize = (
    e: React.PointerEvent,
    target: NonNullable<SelectedTarget>,
    box: { x: number; y: number; w: number; h: number; fontSize?: number }
  ) => {
    e.stopPropagation();
    pushHistorySnapshot();
    const pt = getNormalizedCoords(e.clientX, e.clientY);
    setInteraction({
      mode: 'resize',
      target,
      start: pt,
      initialBox: box,
    });
  };

  // Crop preview overlay for Rotate & Crop
  const activeCrop = activeTool === 'rotate-crop' ? settings.cropMargins : currentPage.crop;

  const selectedOverlay =
    selected?.kind === 'overlay'
      ? pageOverlays.find((o) => o.id === selected.id) ?? null
      : null;
  const selectedBlock =
    selected?.kind === 'text-block'
      ? textBlocks.find((b) => b.id === selected.id) ?? null
      : null;

  const mobileSubTools = [
    ['select', 'Select / Scroll'],
    ['edit-text', 'Edit Text'],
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

  const editingTextOverlay =
    editingId && selectedOverlay?.kind === 'text' ? selectedOverlay : null;
  const editingTextBlock =
    editingId && selectedBlock?.id === editingId ? selectedBlock : null;

  return (
    <div className="h-full flex flex-col gap-2 md:gap-3 relative">
      {/* Canvas toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 md:gap-2 px-2 py-1.5 md:px-3 md:py-2 rounded-xl surface-elevated border border-subtle shrink-0">
        <div className="flex items-center gap-1 md:gap-1.5">
          <button
            type="button"
            disabled={activeIdx <= 0}
            onClick={() => setActivePageId(activePages[activeIdx - 1]?.id ?? null)}
            className="min-h-[40px] min-w-[40px] md:min-h-0 md:min-w-0 p-1.5 rounded-lg surface-panel border border-subtle disabled:opacity-40 text-primary flex items-center justify-center"
            title="Previous page"
          >
            <ChevronLeft className="w-4 h-4 md:w-3.5 md:h-3.5" />
          </button>
          <span className="text-xs font-mono px-1.5 md:px-2 text-primary">
            {activeIdx + 1}/{activePages.length}
          </span>
          <button
            type="button"
            disabled={activeIdx >= activePages.length - 1}
            onClick={() => setActivePageId(activePages[activeIdx + 1]?.id ?? null)}
            className="min-h-[40px] min-w-[40px] md:min-h-0 md:min-w-0 p-1.5 rounded-lg surface-panel border border-subtle disabled:opacity-40 text-primary flex items-center justify-center"
            title="Next page"
          >
            <ChevronRight className="w-4 h-4 md:w-3.5 md:h-3.5" />
          </button>
        </div>

        {/* Selected Element Quick Actions + Undo/Redo */}
        <div className="flex items-center gap-1 md:gap-1.5">
          {(selectedOverlay || selectedBlock) && (
            <div className="flex items-center gap-1 pr-1.5 md:pr-2 mr-0.5 md:mr-1 border-r border-subtle">
              <button
                type="button"
                onClick={() => {
                  if (selectedBlock) duplicateTextBlock(currentPage.id, selectedBlock.id);
                  else if (selectedOverlay) duplicateOverlay(currentPage.id, selectedOverlay.id);
                }}
                className="min-h-[40px] min-w-[40px] md:min-h-0 md:min-w-0 px-2 py-1 rounded-lg surface-panel border border-subtle hover:border-strong text-[11px] text-primary flex items-center justify-center gap-1"
                title="Duplicate selected element"
              >
                <Copy className="w-3.5 h-3.5 md:w-3 md:h-3" />
                <span className="hidden md:inline">Duplicate</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (selectedBlock) deleteTextBlock(currentPage.id, selectedBlock.id);
                  else if (selectedOverlay) removeOverlay(currentPage.id, selectedOverlay.id);
                  setSelected(null);
                  setEditingId(null);
                }}
                className="min-h-[40px] min-w-[40px] md:min-h-0 md:min-w-0 px-2 py-1 rounded-lg surface-panel border border-subtle hover:border-[#F43F5E]/60 text-[11px] text-[#F43F5E] flex items-center justify-center gap-1"
                title="Delete selected element (Del)"
              >
                <Trash2 className="w-3.5 h-3.5 md:w-3 md:h-3" />
                <span className="hidden md:inline">Delete</span>
              </button>
            </div>
          )}

          <button
            type="button"
            disabled={past.length === 0}
            onClick={undo}
            className="min-h-[40px] min-w-[40px] md:min-h-0 md:min-w-0 p-1.5 rounded-lg surface-panel border border-subtle disabled:opacity-40 text-secondary hover:text-primary flex items-center justify-center"
            title="Undo (Ctrl/Cmd+Z)"
          >
            <Undo2 className="w-4 h-4 md:w-3.5 md:h-3.5" />
          </button>
          <button
            type="button"
            disabled={future.length === 0}
            onClick={redo}
            className="min-h-[40px] min-w-[40px] md:min-h-0 md:min-w-0 p-1.5 rounded-lg surface-panel border border-subtle disabled:opacity-40 text-secondary hover:text-primary flex items-center justify-center"
            title="Redo (Ctrl/Cmd+Shift+Z)"
          >
            <Redo2 className="w-4 h-4 md:w-3.5 md:h-3.5" />
          </button>

          {(pageOverlays.length > 0 || modifiedBlocks.length > 0 || deletedBlocks.length > 0) && (
            <button
              type="button"
              onClick={() => {
                clearPageOverlays(currentPage.id);
                setSelected(null);
                setEditingId(null);
              }}
              className="hidden md:flex px-2 py-1 rounded-lg surface-panel border border-subtle hover:border-[#F43F5E]/50 text-[11px] text-[#F43F5E] items-center gap-1"
            >
              <Trash2 className="w-3 h-3" /> Reset Page
            </button>
          )}
        </div>

        {/* Desktop Zoom Controls (mobile uses floating zoom bar) */}
        <div className="hidden md:flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setZoom(zoom - 0.25)}
            className="p-1.5 rounded-lg surface-panel border border-subtle text-secondary hover:text-primary"
            title="Zoom out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="text-xs font-mono w-12 text-center text-primary">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom(zoom + 0.25)}
            className="p-1.5 rounded-lg surface-panel border border-subtle text-secondary hover:text-primary"
            title="Zoom in"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Mobile-Only Horizontally Scrollable Edit PDF Toolbar */}
      {isEditPdf && (
        <div className="flex md:hidden items-center gap-1.5 overflow-x-auto whitespace-nowrap px-1 py-0.5 shrink-0">
          {mobileSubTools.map(([tool, label]) => (
            <button
              key={tool}
              type="button"
              onClick={() => updateSettings({ annotateSubTool: tool })}
              className={`min-h-[40px] px-3 rounded-lg border text-xs font-medium shrink-0 transition-colors ${
                subTool === tool
                  ? 'bg-[#8B5CF6]/20 border-[#8B5CF6] text-[#8B5CF6]'
                  : 'surface-elevated border-subtle text-secondary'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {/* Interactive Stage */}
      <div
        ref={scrollContainerRef}
        onTouchStart={(e) => {
          if (e.touches.length === 2) {
            const dx = e.touches[0].clientX - e.touches[1].clientX;
            const dy = e.touches[0].clientY - e.touches[1].clientY;
            pinchRef.current = { dist: Math.hypot(dx, dy), zoom };
          }
        }}
        onTouchMove={(e) => {
          if (e.touches.length === 2 && pinchRef.current) {
            const dx = e.touches[0].clientX - e.touches[1].clientX;
            const dy = e.touches[0].clientY - e.touches[1].clientY;
            const dist = Math.hypot(dx, dy);
            if (pinchRef.current.dist > 10) {
              setZoom(pinchRef.current.zoom * (dist / pinchRef.current.dist));
            }
          }
        }}
        onTouchEnd={(e) => {
          if (e.touches.length < 2) pinchRef.current = null;
        }}
        className="flex-1 overflow-auto flex items-start justify-center p-1 md:p-4 rounded-xl surface-elevated/50 border border-subtle touch-pan-x touch-pan-y"
      >
        <div
          ref={stageRef}
          onPointerDown={handleStagePointerDown}
          onPointerMove={handleStagePointerMove}
          onPointerUp={handleStagePointerUp}
          style={{ width: displayW, height: displayH }}
          className={`relative bg-white shadow-2xl shrink-0 select-none overflow-hidden ${
            captureSingleTouchDraw
              ? 'cursor-crosshair touch-none'
              : isDrawingMode
              ? subTool === 'text'
                ? 'cursor-text'
                : 'cursor-crosshair md:touch-none'
              : 'cursor-default'
          }`}
        >
          {renderedSrc?.dataUrl && (
            <img
              src={renderedSrc.dataUrl}
              alt={`Page ${activeIdx + 1}`}
              data-stage-bg="true"
              className="w-full h-full object-contain pointer-events-none"
              draggable={false}
            />
          )}

          {rendering && (
            <div className="absolute inset-0 bg-black/15 flex items-center justify-center text-xs text-zinc-800 font-medium">
              Rendering page...
            </div>
          )}

          {/* Background masks for deleted & modified original PDF text blocks */}
          {isEditPdf &&
            [...deletedBlocks, ...modifiedBlocks].map((b) => (
              <div
                key={`mask-${b.id}`}
                style={{
                  left: `${b.origX * 100}%`,
                  top: `${b.origY * 100}%`,
                  width: `${b.origW * 100}%`,
                  height: `${b.origH * 100}%`,
                  backgroundColor: b.bgColor || '#ffffff',
                }}
                className="absolute pointer-events-none"
              />
            ))}

          {/* Interactive Extracted PDF Text Blocks (Click-to-Edit) */}
          {isEditPdf &&
            (subTool === 'edit-text' || subTool === 'select') &&
            textBlocks.map((b) => {
              const isSelected =
                selected?.kind === 'text-block' && selected.id === b.id;
              const isEditing = editingId === b.id;
              const isHovered = hoveredBlockId === b.id;

              return (
                <div
                  key={b.id}
                  onMouseEnter={() => setHoveredBlockId(b.id)}
                  onMouseLeave={() =>
                    setHoveredBlockId((curr) => (curr === b.id ? null : curr))
                  }
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    if (isMobile && e.pointerType === 'touch' && !isSelected) {
                      return;
                    }
                    setSelected({ kind: 'text-block', id: b.id });
                    if (isEditing) return;
                    const pt = getNormalizedCoords(e.clientX, e.clientY);
                    setInteraction({
                      mode: 'move',
                      target: { kind: 'text-block', id: b.id },
                      start: pt,
                      initialBox: { x: b.x, y: b.y, w: b.w, h: b.h },
                      moved: false,
                    });
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelected({ kind: 'text-block', id: b.id });
                    setEditingId(b.id);
                  }}
                  style={{
                    left: `${b.x * 100}%`,
                    top: `${b.y * 100}%`,
                    minWidth: `${b.w * 100}%`,
                    minHeight: `${b.h * 100}%`,
                  }}
                  className={`absolute rounded-xs transition-colors ${
                    isSelected
                      ? 'ring-2 ring-[#8B5CF6] bg-[#8B5CF6]/5 z-20'
                      : isHovered
                      ? 'border border-dashed border-[#8B5CF6]/80 bg-[#8B5CF6]/10 z-10 cursor-text'
                      : 'border border-transparent z-10'
                  }`}
                >
                  {isEditing && !isMobile ? (
                    <textarea
                      autoFocus
                      value={b.text}
                      onFocus={() => pushHistorySnapshot()}
                      onChange={(e) =>
                        updateTextBlock(currentPage.id, b.id, {
                          text: e.target.value,
                        })
                      }
                      onPointerDown={(e) => e.stopPropagation()}
                      style={{
                        color: b.color,
                        fontSize: `${b.fontSize * zoom}px`,
                        fontFamily: fontFamilyCss(b.fontFamily),
                        fontWeight: b.bold ? 700 : 400,
                        fontStyle: b.italic ? 'italic' : 'normal',
                        lineHeight: 1.2,
                        backgroundColor: b.bgColor || '#ffffff',
                        minWidth: `${Math.max(80, b.w * displayW + 24)}px`,
                      }}
                      rows={Math.max(1, b.text.split('\n').length)}
                      className="w-full p-0.5 outline-none resize-both rounded-xs shadow-sm"
                    />
                  ) : b.modified ? (
                    <div
                      style={{
                        color: b.color,
                        fontSize: `${b.fontSize * zoom}px`,
                        fontFamily: fontFamilyCss(b.fontFamily),
                        fontWeight: b.bold ? 700 : 400,
                        fontStyle: b.italic ? 'italic' : 'normal',
                        lineHeight: 1.2,
                        whiteSpace: 'pre-wrap',
                      }}
                      className="pointer-events-none"
                    >
                      {b.text}
                    </div>
                  ) : null}

                  {isSelected && !isEditing && (
                    <div
                      onPointerDown={(e) =>
                        startResize(
                          e,
                          { kind: 'text-block', id: b.id },
                          { x: b.x, y: b.y, w: b.w, h: b.h, fontSize: b.fontSize }
                        )
                      }
                      className="absolute -bottom-3 -right-3 w-6 h-6 md:-bottom-1.5 md:-right-1.5 md:w-3 md:h-3 rounded-full md:rounded-xs bg-[#8B5CF6] border-2 md:border border-white cursor-nwse-resize"
                      title="Drag to scale text"
                    />
                  )}
                </div>
              );
            })}

          {/* Live Crop Preview */}
          {activeCrop &&
            (activeCrop.top > 0 ||
              activeCrop.right > 0 ||
              activeCrop.bottom > 0 ||
              activeCrop.left > 0) && (
              <div
                className="absolute inset-0 pointer-events-none border-2 border-dashed border-[#10B981]"
                style={{
                  borderTopWidth: `${activeCrop.top * displayH}px`,
                  borderRightWidth: `${activeCrop.right * displayW}px`,
                  borderBottomWidth: `${activeCrop.bottom * displayH}px`,
                  borderLeftWidth: `${activeCrop.left * displayW}px`,
                  borderColor: 'rgba(16, 185, 129, 0.35)',
                }}
              />
            )}

          {/* Live Watermark Preview */}
          {activeTool === 'watermark' && (
            <div className="absolute inset-0 pointer-events-none overflow-hidden flex items-center justify-center">
              {settings.wmType === 'image' && settings.wmImageDataUrl ? (
                <img
                  src={settings.wmImageDataUrl}
                  alt="Watermark preview"
                  style={{
                    opacity: settings.wmOpacity,
                    transform: `rotate(${-settings.wmRotation}deg)`,
                    maxWidth: '45%',
                  }}
                />
              ) : (
                <div
                  style={{
                    color: settings.wmColor,
                    opacity: settings.wmOpacity,
                    fontSize: `${settings.wmFontSize * zoom}px`,
                    fontWeight: 700,
                    transform: `rotate(${-settings.wmRotation}deg)`,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {settings.wmText || 'CONFIDENTIAL'}
                </div>
              )}
            </div>
          )}

          {/* Live Page Number / Header / Footer Preview */}
          {activeTool === 'page-numbers' && (
            <div className="absolute inset-0 pointer-events-none text-slate-700">
              {settings.pnHeaderText && (
                <div
                  className="absolute top-3 left-1/2 -translate-x-1/2"
                  style={{ fontSize: `${Math.max(9, settings.pnFontSize - 1) * zoom}px` }}
                >
                  {settings.pnHeaderText}
                </div>
              )}
              {settings.pnFooterText && (
                <div
                  className="absolute bottom-3 left-1/2 -translate-x-1/2"
                  style={{ fontSize: `${Math.max(9, settings.pnFontSize - 1) * zoom}px` }}
                >
                  {settings.pnFooterText}
                </div>
              )}
              <div
                className={`absolute ${
                  settings.pnPosition.startsWith('top') ? 'top-3' : 'bottom-3'
                } ${
                  settings.pnPosition.endsWith('left')
                    ? 'left-6'
                    : settings.pnPosition.endsWith('right')
                    ? 'right-6'
                    : 'left-1/2 -translate-x-1/2'
                }`}
                style={{ fontSize: `${settings.pnFontSize * zoom}px` }}
              >
                {settings.pnFormat === 'page-x-of-y'
                  ? `Page ${settings.pnStartNumber + activeIdx} of ${
                      settings.pnStartNumber + activePages.length - 1
                    }`
                  : settings.pnFormat === 'page-x'
                  ? `Page ${settings.pnStartNumber + activeIdx}`
                  : settings.pnFormat === 'x-slash-y'
                  ? `${settings.pnStartNumber + activeIdx} / ${
                      settings.pnStartNumber + activePages.length - 1
                    }`
                  : `${settings.pnStartNumber + activeIdx}`}
              </div>
            </div>
          )}

          {/* SVG Vector Overlays (whiteout, highlight, shapes, lines, arrows, freehand, redaction) */}
          <svg
            className="absolute inset-0 w-full h-full pointer-events-none z-15"
            viewBox="0 0 1000 1000"
            preserveAspectRatio="none"
          >
            {pageOverlays.map((ov) => renderSvgOverlay(ov))}
            {interaction?.mode === 'draw' &&
              renderPreviewDraft(
                activeTool,
                subTool,
                subTool === 'whiteout' ? settings.whiteoutColor : settings.annotateColor,
                settings.annotateOpacity,
                interaction.start,
                interaction.curr,
                interaction.freehand
              )}
          </svg>

          {/* Interactive DOM Overlay Handles (move/resize/inline edit for added elements) */}
          {pageOverlays.map((ov) => {
            const isSel = selected?.kind === 'overlay' && selected.id === ov.id;

            if (ov.kind === 'text') {
              const isEd = editingId === ov.id;
              return (
                <div
                  key={ov.id}
                  onPointerDown={(e) => {
                    if (isEd) {
                      e.stopPropagation();
                      return;
                    }
                    if (isMobile && e.pointerType === 'touch' && !isSel) {
                      e.stopPropagation();
                      return;
                    }
                    startMoveOverlay(e, ov);
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    setSelected({ kind: 'overlay', id: ov.id });
                    setEditingId(ov.id);
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelected({ kind: 'overlay', id: ov.id });
                  }}
                  style={{
                    left: `${ov.x * 100}%`,
                    top: `${ov.y * 100}%`,
                    minWidth: ov.w ? `${ov.w * 100}%` : undefined,
                    color: ov.color,
                    backgroundColor:
                      ov.bgColor && ov.bgColor !== 'transparent' ? ov.bgColor : undefined,
                    opacity: ov.opacity ?? 1,
                    fontSize: `${ov.fontSize * zoom}px`,
                    fontFamily: fontFamilyCss(ov.fontFamily),
                    fontWeight: ov.bold ? 700 : 400,
                    fontStyle: ov.italic ? 'italic' : 'normal',
                  }}
                  className={`absolute leading-tight z-20 px-1 py-0.5 rounded-xs ${
                    isSel ? 'ring-2 ring-[#8B5CF6] cursor-move' : 'hover:ring-1 hover:ring-[#8B5CF6]/60 cursor-move'
                  }`}
                >
                  {isEd && !isMobile ? (
                    <textarea
                      autoFocus
                      value={ov.text}
                      onFocus={() => pushHistorySnapshot()}
                      onChange={(e) =>
                        updateOverlay(currentPage.id, ov.id, { text: e.target.value })
                      }
                      onPointerDown={(e) => e.stopPropagation()}
                      style={{
                        color: ov.color,
                        fontSize: `${ov.fontSize * zoom}px`,
                        fontFamily: fontFamilyCss(ov.fontFamily),
                        fontWeight: ov.bold ? 700 : 400,
                        fontStyle: ov.italic ? 'italic' : 'normal',
                      }}
                      rows={Math.max(1, ov.text.split('\n').length)}
                      className="bg-transparent outline-none resize-both min-w-[110px]"
                    />
                  ) : (
                    <span className="whitespace-pre-wrap">{ov.text}</span>
                  )}
                </div>
              );
            }

            if (ov.kind === 'signature' || ov.kind === 'image') {
              return (
                <div
                  key={ov.id}
                  onPointerDown={(e) => {
                    if (isMobile && e.pointerType === 'touch' && !isSel) {
                      e.stopPropagation();
                      return;
                    }
                    startMoveOverlay(e, ov);
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelected({ kind: 'overlay', id: ov.id });
                  }}
                  style={{
                    left: `${ov.x * 100}%`,
                    top: `${ov.y * 100}%`,
                    width: `${ov.w * 100}%`,
                    height: `${ov.h * 100}%`,
                    opacity: ov.opacity ?? 1,
                  }}
                  className={`absolute z-20 cursor-move ${
                    isSel
                      ? 'ring-2 ring-[#8B5CF6]'
                      : 'border border-dashed border-transparent hover:border-[#8B5CF6]/60'
                  }`}
                >
                  <img
                    src={ov.dataUrl}
                    alt={ov.kind === 'signature' ? 'Signature' : 'Inserted image'}
                    className="w-full h-full object-contain pointer-events-none"
                    draggable={false}
                  />
                  {isSel && (
                    <div
                      onPointerDown={(e) =>
                        startResize(
                          e,
                          { kind: 'overlay', id: ov.id },
                          { x: ov.x, y: ov.y, w: ov.w, h: ov.h }
                        )
                      }
                      className="absolute -bottom-3 -right-3 w-6 h-6 md:-bottom-1.5 md:-right-1.5 md:w-3 md:h-3 rounded-full md:rounded-xs bg-[#8B5CF6] border-2 md:border border-white cursor-nwse-resize"
                    />
                  )}
                </div>
              );
            }

            if (
              ov.kind === 'whiteout' ||
              ov.kind === 'highlight' ||
              ov.kind === 'rect' ||
              ov.kind === 'ellipse' ||
              ov.kind === 'redaction'
            ) {
              return (
                <div
                  key={ov.id}
                  onPointerDown={(e) => {
                    if (isMobile && e.pointerType === 'touch' && !isSel) {
                      e.stopPropagation();
                      return;
                    }
                    startMoveOverlay(e, ov);
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelected({ kind: 'overlay', id: ov.id });
                  }}
                  style={{
                    left: `${ov.x * 100}%`,
                    top: `${ov.y * 100}%`,
                    width: `${ov.w * 100}%`,
                    height: `${ov.h * 100}%`,
                  }}
                  className={`absolute z-20 cursor-move ${
                    isSel ? 'ring-2 ring-[#8B5CF6]' : 'hover:ring-1 hover:ring-[#8B5CF6]/50'
                  }`}
                >
                  {isSel && (
                    <div
                      onPointerDown={(e) =>
                        startResize(
                          e,
                          { kind: 'overlay', id: ov.id },
                          { x: ov.x, y: ov.y, w: ov.w, h: ov.h }
                        )
                      }
                      className="absolute -bottom-3 -right-3 w-6 h-6 md:-bottom-1.5 md:-right-1.5 md:w-3 md:h-3 rounded-full md:rounded-xs bg-[#8B5CF6] border-2 md:border border-white cursor-nwse-resize"
                    />
                  )}
                </div>
              );
            }

            if (ov.kind === 'line' || ov.kind === 'arrow') {
              const lx = Math.min(ov.x1, ov.x2);
              const ly = Math.min(ov.y1, ov.y2);
              const lw = Math.max(0.02, Math.abs(ov.x2 - ov.x1));
              const lh = Math.max(0.02, Math.abs(ov.y2 - ov.y1));
              return (
                <div
                  key={ov.id}
                  onPointerDown={(e) => startMoveOverlay(e, ov)}
                  style={{
                    left: `${lx * 100}%`,
                    top: `${ly * 100}%`,
                    width: `${lw * 100}%`,
                    height: `${lh * 100}%`,
                  }}
                  className={`absolute z-20 cursor-move ${
                    isSel ? 'ring-1 ring-dashed ring-[#8B5CF6]' : ''
                  }`}
                />
              );
            }

            return null;
          })}
        </div>
      </div>

      {/* Mobile Floating Zoom Bar (-, Fit, +) */}
      <div className="md:hidden absolute bottom-3 right-3 z-25 flex items-center gap-1 p-1 rounded-xl surface-panel/95 backdrop-blur-md border border-strong shadow-xl">
        <button
          type="button"
          onClick={() => setZoom(zoom - 0.2)}
          className="min-h-[40px] min-w-[40px] rounded-lg surface-elevated text-primary flex items-center justify-center"
          aria-label="Zoom out"
        >
          <ZoomOut className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={handleFitToWidth}
          className="min-h-[40px] px-2.5 rounded-lg surface-elevated text-xs font-semibold text-primary flex items-center gap-1"
          aria-label="Fit PDF to screen width"
        >
          <Maximize2 className="w-3.5 h-3.5" />
          <span>Fit</span>
        </button>
        <button
          type="button"
          onClick={() => setZoom(zoom + 0.2)}
          className="min-h-[40px] min-w-[40px] rounded-lg surface-elevated text-primary flex items-center justify-center"
          aria-label="Zoom in"
        >
          <ZoomIn className="w-4 h-4" />
        </button>
      </div>

      {/* Keyboard-Safe Mobile Floating Text Edit Bar */}
      {isMobile && (editingTextBlock || editingTextOverlay) && (() => {
        const isBlock = Boolean(editingTextBlock);
        const textVal = isBlock ? editingTextBlock!.text : editingTextOverlay!.text;
        const fontSize = isBlock ? editingTextBlock!.fontSize : editingTextOverlay!.fontSize;
        const bold = isBlock ? editingTextBlock!.bold : Boolean(editingTextOverlay!.bold);
        const italic = isBlock ? editingTextBlock!.italic : Boolean(editingTextOverlay!.italic);
        const color = isBlock ? editingTextBlock!.color : editingTextOverlay!.color;

        const patchItem = (patch: {
          text?: string;
          fontSize?: number;
          bold?: boolean;
          italic?: boolean;
          color?: string;
        }) => {
          if (isBlock) {
            updateTextBlock(currentPage.id, editingTextBlock!.id, patch, true);
          } else {
            pushHistorySnapshot();
            updateOverlay(currentPage.id, editingTextOverlay!.id, patch);
          }
        };

        return (
          <div className="md:hidden fixed top-14 inset-x-2 z-50 rounded-2xl surface-panel border border-strong shadow-2xl p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-primary">
                {isBlock ? 'Edit PDF Text' : 'Edit Text Box'}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    if (isBlock) deleteTextBlock(currentPage.id, editingTextBlock!.id);
                    else removeOverlay(currentPage.id, editingTextOverlay!.id);
                    setEditingId(null);
                    setSelected(null);
                  }}
                  className="min-h-[40px] px-3 rounded-lg bg-[#F43F5E]/15 border border-[#F43F5E]/40 text-[#F43F5E] text-xs font-semibold flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete
                </button>
                <button
                  type="button"
                  onClick={() => setEditingId(null)}
                  className="min-h-[40px] px-3 rounded-lg bg-[#10B981] text-zinc-950 text-xs font-semibold flex items-center gap-1"
                >
                  <Check className="w-3.5 h-3.5" /> Apply
                </button>
              </div>
            </div>

            <textarea
              autoFocus
              value={textVal}
              onChange={(e) => {
                if (isBlock) {
                  updateTextBlock(currentPage.id, editingTextBlock!.id, {
                    text: e.target.value,
                  });
                } else {
                  updateOverlay(currentPage.id, editingTextOverlay!.id, {
                    text: e.target.value,
                  });
                }
              }}
              rows={2}
              className="w-full px-3 py-2 rounded-xl surface-elevated border border-subtle focus:outline-none focus:border-[#8B5CF6] text-sm text-primary"
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => patchItem({ fontSize: Math.max(6, Math.round(fontSize - 2)) })}
                  className="min-h-[40px] min-w-[40px] rounded-lg surface-elevated border border-subtle text-sm font-bold text-primary"
                >
                  A-
                </button>
                <span className="text-xs font-mono px-1.5 text-primary">
                  {Math.round(fontSize)}pt
                </span>
                <button
                  type="button"
                  onClick={() => patchItem({ fontSize: Math.min(72, Math.round(fontSize + 2)) })}
                  className="min-h-[40px] min-w-[40px] rounded-lg surface-elevated border border-subtle text-sm font-bold text-primary"
                >
                  A+
                </button>
                <button
                  type="button"
                  onClick={() => patchItem({ bold: !bold })}
                  className={`min-h-[40px] min-w-[40px] rounded-lg border text-xs font-bold ${
                    bold
                      ? 'bg-[#8B5CF6]/20 border-[#8B5CF6] text-[#8B5CF6]'
                      : 'surface-elevated border-subtle text-secondary'
                  }`}
                >
                  B
                </button>
                <button
                  type="button"
                  onClick={() => patchItem({ italic: !italic })}
                  className={`min-h-[40px] min-w-[40px] rounded-lg border text-xs italic font-serif ${
                    italic
                      ? 'bg-[#8B5CF6]/20 border-[#8B5CF6] text-[#8B5CF6]'
                      : 'surface-elevated border-subtle text-secondary'
                  }`}
                >
                  I
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                {['#111827', '#ef4444', '#2563eb', '#10b981', '#8b5cf6'].map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => patchItem({ color: c })}
                    className={`w-7 h-7 rounded-full border ${
                      color.toLowerCase() === c
                        ? 'ring-2 ring-[#8B5CF6] border-white'
                        : 'border-strong'
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Inline hidden file input if user clicks stage in Image mode before uploading */}
      <input
        ref={inlineImageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          const r = new FileReader();
          r.onload = () => {
            const url = String(r.result);
            updateSettings({ pendingImageDataUrl: url });
            placeImageAt(url, { x: 0.5, y: 0.5 });
          };
          r.readAsDataURL(f);
        }}
      />
    </div>
  );
}

function renderSvgOverlay(ov: PageOverlay) {
  const opacity = 'opacity' in ov && typeof ov.opacity === 'number' ? ov.opacity : 1;

  switch (ov.kind) {
    case 'whiteout':
      return (
        <rect
          key={ov.id}
          x={ov.x * 1000}
          y={ov.y * 1000}
          width={ov.w * 1000}
          height={ov.h * 1000}
          fill={ov.color || '#ffffff'}
          fillOpacity={opacity}
        />
      );
    case 'highlight':
      return (
        <rect
          key={ov.id}
          x={ov.x * 1000}
          y={ov.y * 1000}
          width={ov.w * 1000}
          height={ov.h * 1000}
          fill={ov.color}
          fillOpacity={ov.opacity}
        />
      );
    case 'rect':
      return (
        <rect
          key={ov.id}
          x={ov.x * 1000}
          y={ov.y * 1000}
          width={ov.w * 1000}
          height={ov.h * 1000}
          fill="none"
          stroke={ov.color}
          strokeOpacity={opacity}
          strokeWidth={ov.strokeWidth * 1.5}
        />
      );
    case 'ellipse':
      return (
        <ellipse
          key={ov.id}
          cx={(ov.x + ov.w / 2) * 1000}
          cy={(ov.y + ov.h / 2) * 1000}
          rx={(ov.w / 2) * 1000}
          ry={(ov.h / 2) * 1000}
          fill="none"
          stroke={ov.color}
          strokeOpacity={opacity}
          strokeWidth={ov.strokeWidth * 1.5}
        />
      );
    case 'line':
      return (
        <line
          key={ov.id}
          x1={ov.x1 * 1000}
          y1={ov.y1 * 1000}
          x2={ov.x2 * 1000}
          y2={ov.y2 * 1000}
          stroke={ov.color}
          strokeOpacity={opacity}
          strokeWidth={ov.strokeWidth * 1.5}
          strokeLinecap="round"
        />
      );
    case 'arrow': {
      const dx = (ov.x2 - ov.x1) * 1000;
      const dy = (ov.y2 - ov.y1) * 1000;
      const angle = Math.atan2(dy, dx);
      const len = 18;
      const ax1 = ov.x2 * 1000 - len * Math.cos(angle - Math.PI / 6);
      const ay1 = ov.y2 * 1000 - len * Math.sin(angle - Math.PI / 6);
      const ax2 = ov.x2 * 1000 - len * Math.cos(angle + Math.PI / 6);
      const ay2 = ov.y2 * 1000 - len * Math.sin(angle + Math.PI / 6);
      return (
        <g key={ov.id} stroke={ov.color} strokeOpacity={opacity} strokeWidth={ov.strokeWidth * 1.5} strokeLinecap="round">
          <line x1={ov.x1 * 1000} y1={ov.y1 * 1000} x2={ov.x2 * 1000} y2={ov.y2 * 1000} />
          <line x1={ov.x2 * 1000} y1={ov.y2 * 1000} x2={ax1} y2={ay1} />
          <line x1={ov.x2 * 1000} y1={ov.y2 * 1000} x2={ax2} y2={ay2} />
        </g>
      );
    }
    case 'freehand':
      return (
        <polyline
          key={ov.id}
          fill="none"
          stroke={ov.color}
          strokeOpacity={opacity}
          strokeWidth={ov.strokeWidth * 1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
          points={ov.points.map((p) => `${p.x * 1000},${p.y * 1000}`).join(' ')}
        />
      );
    case 'redaction':
      return (
        <rect
          key={ov.id}
          x={ov.x * 1000}
          y={ov.y * 1000}
          width={ov.w * 1000}
          height={ov.h * 1000}
          fill="#000000"
          stroke="#ef4444"
          strokeWidth={2}
          strokeDasharray="6 4"
        />
      );
    default:
      return null;
  }
}

function renderPreviewDraft(
  activeTool: string,
  subTool: string,
  color: string,
  opacity: number,
  start: { x: number; y: number },
  curr: { x: number; y: number },
  freehand: Array<{ x: number; y: number }>
) {
  const x = Math.min(start.x, curr.x) * 1000;
  const y = Math.min(start.y, curr.y) * 1000;
  const w = Math.abs(curr.x - start.x) * 1000;
  const h = Math.abs(curr.y - start.y) * 1000;

  if (activeTool === 'redact') {
    return (
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        fill="rgba(0,0,0,0.75)"
        stroke="#ef4444"
        strokeWidth={2}
        strokeDasharray="6 4"
      />
    );
  }
  if (subTool === 'freehand') {
    return (
      <polyline
        fill="none"
        stroke={color}
        strokeOpacity={opacity}
        strokeWidth={3}
        points={freehand.map((p) => `${p.x * 1000},${p.y * 1000}`).join(' ')}
      />
    );
  }
  if (subTool === 'line' || subTool === 'arrow') {
    return (
      <line
        x1={start.x * 1000}
        y1={start.y * 1000}
        x2={curr.x * 1000}
        y2={curr.y * 1000}
        stroke={color}
        strokeOpacity={opacity}
        strokeWidth={3}
      />
    );
  }
  if (subTool === 'whiteout') {
    return (
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        fill={color}
        fillOpacity={opacity}
        stroke="#8B5CF6"
        strokeWidth={1.5}
        strokeDasharray="4 4"
      />
    );
  }
  if (subTool === 'ellipse') {
    return (
      <ellipse
        cx={x + w / 2}
        cy={y + h / 2}
        rx={w / 2}
        ry={h / 2}
        fill="none"
        stroke={color}
        strokeOpacity={opacity}
        strokeWidth={2}
      />
    );
  }
  return (
    <rect
      x={x}
      y={y}
      width={w}
      height={h}
      fill={subTool === 'highlight' ? (color === '#111827' ? '#facc15' : color) : 'none'}
      fillOpacity={subTool === 'highlight' ? 0.35 : 0}
      stroke={subTool === 'highlight' ? 'none' : color}
      strokeOpacity={opacity}
      strokeWidth={2}
    />
  );
}
