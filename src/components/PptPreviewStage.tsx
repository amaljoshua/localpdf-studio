import { AlertTriangle, Presentation } from 'lucide-react';
import { useStudioStore } from '../store/useStudioStore';
import { formatBytes } from '../utils/format';

export function PptPreviewStage({
  onBrowseClick,
}: {
  onBrowseClick: () => void;
}) {
  const { pptSourceName, pptSourceSize, pptSlides, pptLegacyWarning } =
    useStudioStore();

  if (pptLegacyWarning) {
    return (
      <div className="h-full flex items-center justify-center p-4">
        <div className="max-w-lg w-full rounded-2xl surface-panel border border-[#F59E0B]/40 p-6 space-y-4 text-center">
          <div className="w-12 h-12 mx-auto rounded-xl bg-[#F59E0B]/15 border border-[#F59E0B]/35 flex items-center justify-center">
            <AlertTriangle className="w-6 h-6 text-[#F59E0B]" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-sm font-semibold text-primary">
              Legacy .ppt format detected ({pptSourceName})
            </h2>
            <p className="text-xs text-secondary leading-relaxed">
              {pptLegacyWarning}
            </p>
          </div>
          <button
            type="button"
            onClick={onBrowseClick}
            className="px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-950 text-xs font-semibold transition-colors"
          >
            Select a .pptx File
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl surface-elevated border border-subtle text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <Presentation className="w-4 h-4 text-[#06B6D4] shrink-0" />
          <span className="font-semibold text-primary truncate">
            {pptSourceName}
          </span>
        </div>
        <span className="text-[11px] font-mono text-secondary">
          {pptSlides.length} slide{pptSlides.length === 1 ? '' : 's'} •{' '}
          {formatBytes(pptSourceSize)}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
        {pptSlides.map((slide) => (
          <div
            key={slide.id}
            className="rounded-xl surface-elevated/60 border border-subtle p-2 space-y-2"
          >
            <div className="flex items-center justify-between px-1 text-[11px] text-secondary font-mono">
              <span>Slide {slide.slideNumber}</span>
              <span>
                {Math.round(slide.widthPt)}×{Math.round(slide.heightPt)} pt
              </span>
            </div>
            <div className="rounded-lg overflow-hidden bg-white border border-subtle shadow-sm">
              <img
                src={slide.previewDataUrl}
                alt={`Slide ${slide.slideNumber}`}
                className="w-full h-auto block object-contain"
                draggable={false}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
