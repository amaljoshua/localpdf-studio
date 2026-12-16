import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Redo2,
  Trash2,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useStudioStore } from '../store/useStudioStore';
import type { PageOverlay } from '../types/pdf';
import { uid } from '../utils/format';
import { renderPageToCanvas } from '../utils/pdfjs';

export function PageCanvasEditor() {
  const {
    activeTool,
    files,
    pages,
    activePageId,
    setActivePageId,
    overlays,
    addOverlay,
    removeOverlay,
    clearPageOverlays,
    zoom,
    setZoom,
    settings,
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

  const [renderedSrc, setRenderedSrc] = useState<{
    dataUrl: string;
    width: number;
    height: number;
  } | null>(null);
  const [rendering, setRendering] = useState(false);

  // Drag drawing state (normalized 0..1)
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [dragCurrent, setDragCurrent] = useState<{ x: number; y: number } | null>(null);
  const [freehandPoints, setFreehandPoints] = useState<Array<{ x: number; y: number }>>([]);
  const stageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    async function render() {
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

      setRendering(true);
      try {
        const canvas = await renderPageToCanvas(
          sourceFile.bytes,
          currentPage.sourcePageIndex,
          1.5,
          currentPage.rotation
        );
        if (!cancelled) {
          setRenderedSrc({
            dataUrl: canvas.toDataURL('image/png'),
            width: canvas.width / 1.5,
            height: canvas.height / 1.5,
          });
        }
      } finally {
        if (!cancelled) setRendering(false);
      }
    }
    render();
    return () => {
      cancelled = true;
    };
  }, [currentPage, files]);

  if (!currentPage) return null;

  const pageOverlays = overlays[currentPage.id] ?? [];
  const baseWidth = renderedSrc?.width ?? currentPage.width ?? 595;
  const baseHeight = renderedSrc?.height ?? currentPage.height ?? 842;
  const displayW = Math.round(baseWidth * zoom);
  const displayH = Math.round(baseHeight * zoom);

  const getNormalizedCoords = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return { x: 0, y: 0 };
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const isInteractiveOverlayTool =
    activeTool === 'annotate' || activeTool === 'sign' || activeTool === 'redact';

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isInteractiveOverlayTool) return;
    const pt = getNormalizedCoords(e);

    if (activeTool === 'sign') {
      if (!settings.signatureDataUrl) return;
      const w = settings.signaturePlacementSize;
      const h = w * 0.35;
      addOverlay(currentPage.id, {
        id: uid('sig'),
        kind: 'signature',
        x: Math.max(0, Math.min(1 - w, pt.x - w / 2)),
        y: Math.max(0, Math.min(1 - h, pt.y - h / 2)),
        w,
        h,
        dataUrl: settings.signatureDataUrl,
      });
      return;
    }

    if (activeTool === 'annotate' && settings.annotateSubTool === 'text') {
      const text = settings.annotateTextDraft.trim() || 'Note';
      addOverlay(currentPage.id, {
        id: uid('txt'),
        kind: 'text',
        x: pt.x,
        y: pt.y,
        text,
        fontSize: settings.annotateFontSize,
        color: settings.annotateColor,
      });
      return;
    }

    if (activeTool === 'annotate' && settings.annotateSubTool === 'select') {
      return;
    }

    setDragStart(pt);
    setDragCurrent(pt);
    if (activeTool === 'annotate' && settings.annotateSubTool === 'freehand') {
      setFreehandPoints([pt]);
    }
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStart) return;
    const pt = getNormalizedCoords(e);
    setDragCurrent(pt);
    if (activeTool === 'annotate' && settings.annotateSubTool === 'freehand') {
      setFreehandPoints((prev) => [...prev, pt]);
    }
  };

  const handlePointerUp = () => {
    if (!dragStart || !dragCurrent) return;

    const x = Math.min(dragStart.x, dragCurrent.x);
    const y = Math.min(dragStart.y, dragCurrent.y);
    const w = Math.abs(dragCurrent.x - dragStart.x);
    const h = Math.abs(dragCurrent.y - dragStart.y);

    if (activeTool === 'redact') {
      if (w > 0.01 && h > 0.008) {
        addOverlay(currentPage.id, {
          id: uid('red'),
          kind: 'redaction',
          x,
          y,
          w,
          h,
        });
      }
    } else if (activeTool === 'annotate') {
      const sub = settings.annotateSubTool;
      if (sub === 'freehand' && freehandPoints.length > 1) {
        addOverlay(currentPage.id, {
          id: uid('fh'),
          kind: 'freehand',
          points: freehandPoints,
          color: settings.annotateColor,
          strokeWidth: settings.annotateStrokeWidth,
        });
      } else if (sub === 'arrow' && (w > 0.01 || h > 0.01)) {
        addOverlay(currentPage.id, {
          id: uid('arr'),
          kind: 'arrow',
          x1: dragStart.x,
          y1: dragStart.y,
          x2: dragCurrent.x,
          y2: dragCurrent.y,
          color: settings.annotateColor,
          strokeWidth: settings.annotateStrokeWidth,
        });
      } else if ((sub === 'highlight' || sub === 'rect' || sub === 'ellipse') && w > 0.01 && h > 0.008) {
        if (sub === 'highlight') {
          addOverlay(currentPage.id, {
            id: uid('hl'),
            kind: 'highlight',
            x,
            y,
            w,
            h,
            color: settings.annotateColor,
            opacity: 0.35,
          });
        } else {
          addOverlay(currentPage.id, {
            id: uid('shp'),
            kind: sub,
            x,
            y,
            w,
            h,
            color: settings.annotateColor,
            strokeWidth: settings.annotateStrokeWidth,
          });
        }
      }
    }

    setDragStart(null);
    setDragCurrent(null);
    setFreehandPoints([]);
  };

  // Crop preview overlay for Rotate & Crop
  const activeCrop =
    activeTool === 'rotate-crop' ? settings.cropMargins : currentPage.crop;

  return (
    <div className="h-full flex flex-col gap-3">
      {/* Canvas toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl surface-panel border border-subtle shrink-0">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={activeIdx <= 0}
            onClick={() => setActivePageId(activePages[activeIdx - 1]?.id ?? null)}
            className="p-1.5 rounded-md surface-elevated border border-subtle disabled:opacity-40 text-primary"
            title="Previous page"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <span className="text-xs font-mono px-2 text-primary">
            Page {activeIdx + 1} / {activePages.length}
          </span>
          <button
            type="button"
            disabled={activeIdx >= activePages.length - 1}
            onClick={() => setActivePageId(activePages[activeIdx + 1]?.id ?? null)}
            className="p-1.5 rounded-md surface-elevated border border-subtle disabled:opacity-40 text-primary"
            title="Next page"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={past.length === 0}
            onClick={undo}
            className="p-1.5 rounded-md surface-elevated border border-subtle disabled:opacity-40 text-secondary hover:text-primary"
            title="Undo (Ctrl/Cmd+Z)"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={future.length === 0}
            onClick={redo}
            className="p-1.5 rounded-md surface-elevated border border-subtle disabled:opacity-40 text-secondary hover:text-primary"
            title="Redo (Ctrl/Cmd+Shift+Z)"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>

          {pageOverlays.length > 0 && (
            <button
              type="button"
              onClick={() => clearPageOverlays(currentPage.id)}
              className="px-2 py-1 rounded-md surface-elevated border border-subtle hover:border-rose-500/50 text-xs text-rose-400 flex items-center gap-1"
            >
              <Trash2 className="w-3 h-3" /> Clear ({pageOverlays.length})
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setZoom(zoom - 0.25)}
            className="p-1.5 rounded-md surface-elevated border border-subtle text-secondary hover:text-primary"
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
            className="p-1.5 rounded-md surface-elevated border border-subtle text-secondary hover:text-primary"
            title="Zoom in"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Interactive Stage */}
      <div className="flex-1 overflow-auto flex items-start justify-center p-4 rounded-xl surface-elevated border border-subtle">
        <div
          ref={stageRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          style={{ width: displayW, height: displayH }}
          className={`relative bg-white shadow-2xl shrink-0 select-none overflow-hidden ${
            isInteractiveOverlayTool ? 'cursor-crosshair touch-none' : ''
          }`}
        >
          {renderedSrc?.dataUrl && (
            <img
              src={renderedSrc.dataUrl}
              alt={`Page ${activeIdx + 1}`}
              className="w-full h-full object-contain pointer-events-none"
              draggable={false}
            />
          )}

          {rendering && (
            <div className="absolute inset-0 bg-slate-900/15 flex items-center justify-center text-xs text-slate-700 font-medium">
              Rendering page...
            </div>
          )}

          {/* Live Crop Preview */}
          {activeCrop &&
            (activeCrop.top > 0 ||
              activeCrop.right > 0 ||
              activeCrop.bottom > 0 ||
              activeCrop.left > 0) && (
              <div
                className="absolute inset-0 pointer-events-none border-2 border-dashed border-sky-500"
                style={{
                  borderTopWidth: `${activeCrop.top * displayH}px`,
                  borderRightWidth: `${activeCrop.right * displayW}px`,
                  borderBottomWidth: `${activeCrop.bottom * displayH}px`,
                  borderLeftWidth: `${activeCrop.left * displayW}px`,
                  borderColor: 'rgba(14, 165, 233, 0.38)',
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

          {/* SVG Vector Overlays */}
          <svg
            className="absolute inset-0 w-full h-full pointer-events-none"
            viewBox="0 0 1000 1000"
            preserveAspectRatio="none"
          >
            {pageOverlays.map((ov) => renderSvgOverlay(ov))}
            {dragStart && dragCurrent && renderPreviewDraft(activeTool, settings.annotateSubTool, settings.annotateColor, dragStart, dragCurrent, freehandPoints)}
          </svg>

          {/* Interactive DOM overlays (text, signatures, and delete handles) */}
          {pageOverlays.map((ov) => {
            if (ov.kind === 'text') {
              return (
                <div
                  key={ov.id}
                  style={{
                    left: `${ov.x * 100}%`,
                    top: `${ov.y * 100}%`,
                    color: ov.color,
                    fontSize: `${ov.fontSize * zoom}px`,
                  }}
                  className="absolute font-bold leading-none group"
                >
                  <span>{ov.text}</span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      removeOverlay(currentPage.id, ov.id);
                    }}
                    className="ml-1 hidden group-hover:inline-flex px-1 rounded bg-rose-600 text-white text-[10px]"
                  >
                    ×
                  </button>
                </div>
              );
            }
            if (ov.kind === 'signature') {
              return (
                <div
                  key={ov.id}
                  style={{
                    left: `${ov.x * 100}%`,
                    top: `${ov.y * 100}%`,
                    width: `${ov.w * 100}%`,
                    height: `${ov.h * 100}%`,
                  }}
                  className="absolute group border border-dashed border-indigo-400/60"
                >
                  <img
                    src={ov.dataUrl}
                    alt="Signature"
                    className="w-full h-full object-contain pointer-events-none"
                  />
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      removeOverlay(currentPage.id, ov.id);
                    }}
                    className="absolute -top-2 -right-2 w-4 h-4 rounded-full bg-rose-600 text-white text-[10px] hidden group-hover:flex items-center justify-center"
                  >
                    ×
                  </button>
                </div>
              );
            }
            return null;
          })}
        </div>
      </div>
    </div>
  );
}

function renderSvgOverlay(ov: PageOverlay) {
  switch (ov.kind) {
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
          strokeWidth={ov.strokeWidth * 1.5}
        />
      );
    case 'arrow':
      return (
        <line
          key={ov.id}
          x1={ov.x1 * 1000}
          y1={ov.y1 * 1000}
          x2={ov.x2 * 1000}
          y2={ov.y2 * 1000}
          stroke={ov.color}
          strokeWidth={ov.strokeWidth * 1.5}
          strokeLinecap="round"
        />
      );
    case 'freehand':
      return (
        <polyline
          key={ov.id}
          fill="none"
          stroke={ov.color}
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
        strokeWidth={3}
        points={freehand.map((p) => `${p.x * 1000},${p.y * 1000}`).join(' ')}
      />
    );
  }
  if (subTool === 'arrow') {
    return (
      <line
        x1={start.x * 1000}
        y1={start.y * 1000}
        x2={curr.x * 1000}
        y2={curr.y * 1000}
        stroke={color}
        strokeWidth={3}
      />
    );
  }
  return (
    <rect
      x={x}
      y={y}
      width={w}
      height={h}
      fill={subTool === 'highlight' ? color : 'none'}
      fillOpacity={subTool === 'highlight' ? 0.3 : 0}
      stroke={color}
      strokeWidth={2}
    />
  );
}
