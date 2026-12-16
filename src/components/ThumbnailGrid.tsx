import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  rectSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  Check,
  FilePlus2,
  GripVertical,
  Lock,
  Plus,
  RotateCw,
  Trash2,
} from 'lucide-react';
import { useStudioStore } from '../store/useStudioStore';
import type { LoadedImageFile, PageItem } from '../types/pdf';
import { formatBytes } from '../utils/format';

function SortablePdfCard({
  page,
  index,
  isSelected,
  isActive,
  selectionMode,
}: {
  page: PageItem;
  index: number;
  isSelected: boolean;
  isActive: boolean;
  selectionMode: boolean;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: page.id });

  const {
    rotatePage,
    deletePage,
    insertBlankPage,
    setActivePageId,
    togglePageSelection,
  } = useStudioStore();

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.55 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      onClick={() => {
        setActivePageId(page.id);
        if (selectionMode) togglePageSelection(page.id, true);
      }}
      className={`group relative rounded-xl surface-panel border transition-all p-2 flex flex-col gap-2 cursor-pointer ${
        isSelected
          ? 'border-indigo-500 ring-2 ring-indigo-500/25'
          : isActive
          ? 'border-strong'
          : 'border-subtle hover:border-strong'
      }`}
    >
      {/* Top toolbar */}
      <div className="flex items-center justify-between gap-1 text-[11px] text-muted">
        <button
          type="button"
          {...attributes}
          {...listeners}
          className="flex items-center gap-1 cursor-grab active:cursor-grabbing hover:text-primary"
          title="Drag to reorder"
          onClick={(e) => e.stopPropagation()}
        >
          <GripVertical className="w-3.5 h-3.5" />
          <span className="font-mono font-medium">P.{index + 1}</span>
        </button>

        <div className="flex items-center gap-0.5">
          {selectionMode && (
            <span
              className={`w-4 h-4 rounded flex items-center justify-center border ${
                isSelected
                  ? 'bg-indigo-600 border-indigo-500 text-white'
                  : 'border-strong text-transparent'
              }`}
            >
              <Check className="w-3 h-3" />
            </span>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              rotatePage(page.id, 90);
            }}
            className="p-1 rounded hover:bg-slate-500/15 hover:text-primary"
            title="Rotate 90° clockwise"
          >
            <RotateCw className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              insertBlankPage(page.id);
            }}
            className="p-1 rounded hover:bg-slate-500/15 hover:text-primary"
            title="Insert blank page after"
          >
            <FilePlus2 className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              deletePage(page.id);
            }}
            className="p-1 rounded hover:bg-rose-500/15 hover:text-rose-400"
            title="Delete page"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Page thumbnail preview */}
      <div className="aspect-[3/4] rounded-lg surface-elevated border border-subtle overflow-hidden flex items-center justify-center relative">
        {page.isBlank ? (
          <div className="text-[11px] text-muted flex flex-col items-center gap-1">
            <div className="w-8 h-10 rounded border border-dashed border-strong" />
            <span>Blank Page</span>
          </div>
        ) : page.thumbnailUrl ? (
          <img
            src={page.thumbnailUrl}
            alt={`Page ${index + 1}`}
            className="max-w-full max-h-full object-contain transition-transform duration-150 select-none"
            style={{ transform: `rotate(${page.rotation}deg)` }}
            draggable={false}
          />
        ) : (
          <div className="flex flex-col items-center gap-1.5 text-muted text-[11px] px-2 text-center">
            <Lock className="w-5 h-5 text-amber-400" />
            <span>Protected PDF</span>
          </div>
        )}

        {page.rotation !== 0 && (
          <span className="absolute bottom-1.5 right-1.5 text-[10px] font-mono px-1.5 py-0.5 rounded bg-black/70 text-white">
            {page.rotation}°
          </span>
        )}
      </div>
    </div>
  );
}

function SortableImageCard({ img, index }: { img: LoadedImageFile; index: number }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: img.id });
  const { removeImage } = useStudioStore();

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.55 : 1,
      }}
      className="rounded-xl surface-panel border border-subtle hover:border-strong p-2 flex flex-col gap-2"
    >
      <div className="flex items-center justify-between text-[11px] text-muted">
        <button
          type="button"
          {...attributes}
          {...listeners}
          className="flex items-center gap-1 cursor-grab active:cursor-grabbing hover:text-primary"
        >
          <GripVertical className="w-3.5 h-3.5" />
          <span className="font-mono">#{index + 1}</span>
        </button>
        <button
          type="button"
          onClick={() => removeImage(img.id)}
          className="p-1 rounded hover:bg-rose-500/15 hover:text-rose-400"
          title="Remove image"
        >
          <Trash2 className="w-3 h-3" />
        </button>
      </div>
      <div className="aspect-[3/4] rounded-lg surface-elevated border border-subtle overflow-hidden flex items-center justify-center">
        <img
          src={img.dataUrl}
          alt={img.name}
          className="max-w-full max-h-full object-contain"
          draggable={false}
        />
      </div>
      <div className="text-[11px] truncate text-secondary" title={img.name}>
        {img.name}
      </div>
      <div className="text-[10px] text-muted">
        {img.width}×{img.height} • {formatBytes(img.size)}
      </div>
    </div>
  );
}

export function ThumbnailGrid({
  onAddMoreClick,
}: {
  onAddMoreClick: () => void;
}) {
  const {
    activeTool,
    pages,
    imageQueue,
    selectedPageIds,
    activePageId,
    reorderPages,
    reorderImages,
    insertBlankPage,
  } = useStudioStore();

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } })
  );

  if (activeTool === 'images-to-pdf') {
    const handleImageDragEnd = (e: DragEndEvent) => {
      const over = e.over;
      if (!over || e.active.id === over.id) return;
      const oldIdx = imageQueue.findIndex((i) => i.id === e.active.id);
      const newIdx = imageQueue.findIndex((i) => i.id === over.id);
      if (oldIdx >= 0 && newIdx >= 0) reorderImages(oldIdx, newIdx);
    };

    return (
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={handleImageDragEnd}
      >
        <SortableContext
          items={imageQueue.map((i) => i.id)}
          strategy={rectSortingStrategy}
        >
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3">
            {imageQueue.map((img, idx) => (
              <SortableImageCard key={img.id} img={img} index={idx} />
            ))}
            <button
              type="button"
              onClick={onAddMoreClick}
              className="aspect-[3/4] rounded-xl border-2 border-dashed border-subtle hover:border-indigo-500/60 flex flex-col items-center justify-center gap-2 text-muted hover:text-indigo-400 transition-colors"
            >
              <Plus className="w-6 h-6" />
              <span className="text-xs font-medium">Add Images</span>
            </button>
          </div>
        </SortableContext>
      </DndContext>
    );
  }

  const activePages = pages.filter((p) => !p.deleted);
  const selectionMode = activeTool === 'extract';

  const handleDragEnd = (e: DragEndEvent) => {
    const over = e.over;
    if (!over || e.active.id === over.id) return;
    const oldIdx = activePages.findIndex((p) => p.id === e.active.id);
    const newIdx = activePages.findIndex((p) => p.id === over.id);
    if (oldIdx >= 0 && newIdx >= 0) reorderPages(oldIdx, newIdx);
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={handleDragEnd}
    >
      <SortableContext
        items={activePages.map((p) => p.id)}
        strategy={rectSortingStrategy}
      >
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3">
          {activePages.map((page, idx) => (
            <SortablePdfCard
              key={page.id}
              page={page}
              index={idx}
              isSelected={selectedPageIds.includes(page.id)}
              isActive={activePageId === page.id}
              selectionMode={selectionMode}
            />
          ))}
          {(activeTool === 'merge' || activeTool === 'organize') && (
            <button
              type="button"
              onClick={
                activeTool === 'merge' ? onAddMoreClick : () => insertBlankPage()
              }
              className="aspect-[3/4] rounded-xl border-2 border-dashed border-subtle hover:border-indigo-500/60 flex flex-col items-center justify-center gap-2 text-muted hover:text-indigo-400 transition-colors"
            >
              <Plus className="w-6 h-6" />
              <span className="text-xs font-medium">
                {activeTool === 'merge' ? 'Add PDF' : 'Insert Blank'}
              </span>
            </button>
          )}
        </div>
      </SortableContext>
    </DndContext>
  );
}
