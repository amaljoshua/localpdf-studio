import { create } from 'zustand';
import type {
  CropMargins,
  ExtractedTextBlock,
  LoadedImageFile,
  LoadedPdfFile,
  PageItem,
  PageOverlay,
  ProcessedOutput,
  RenderedPptSlide,
  ToolCategory,
  ToolId,
  ToolSettings,
} from '../types/pdf';
import { uid } from '../utils/format';
import { generateThumbnails, inspectPdfBytes } from '../utils/pdfjs';
import { createSamplePdfBytes } from '../utils/samplePdf';
import { convertDocxBufferToHtml } from '../engines/convertEngine';
import { parsePptxToSlides } from '../engines/pptEngine';
import { downloadOutput, executeTool } from '../engines/runTool';

interface HistorySnapshot {
  pages: PageItem[];
  overlays: Record<string, PageOverlay[]>;
  extractedTextBlocks: Record<string, ExtractedTextBlock[]>;
}

const DEFAULT_SETTINGS: ToolSettings = {
  splitMode: 'every-n',
  splitRanges: '1-2, 3',
  splitEveryN: 1,
  extractRanges: '',

  cropScope: 'active',
  cropMargins: { top: 0, right: 0, bottom: 0, left: 0 },

  compressMode: 'target-kb',
  compressPreset: 'balanced',
  targetKb: 200,

  imgPageSize: 'a4',
  imgOrientation: 'auto',
  imgMarginPt: 24,

  exportImageFormat: 'png',
  exportImageDpiScale: 1.5,

  flattenForms: true,
  flattenRasterizeFallback: false,

  annotateSubTool: 'edit-text',
  annotateColor: '#111827',
  annotateBgColor: 'transparent',
  annotateStrokeWidth: 3,
  annotateOpacity: 1,
  annotateFontSize: 14,
  annotateFontFamily: 'sans',
  annotateBold: false,
  annotateItalic: false,
  annotateTextDraft: 'New text',
  whiteoutColor: '#ffffff',
  pendingImageDataUrl: null,

  signatureDataUrl: null,
  signaturePlacementSize: 0.28,

  pnPosition: 'bottom-center',
  pnFormat: 'page-x-of-y',
  pnStartNumber: 1,
  pnFontSize: 10,
  pnHeaderText: '',
  pnFooterText: '',

  wmType: 'text',
  wmText: 'CONFIDENTIAL',
  wmColor: '#6366f1',
  wmFontSize: 44,
  wmOpacity: 0.22,
  wmRotation: -35,
  wmTiled: false,
  wmImageDataUrl: null,

  userPassword: '',
  ownerPassword: '',
  allowPrinting: true,
  allowCopying: false,
  allowModifying: false,
  unlockPassword: '',

  redactDpiScale: 2,

  ocrLanguage: 'eng',
  ocrPagesScope: 'all',

  extractTextFormat: 'markdown',
  includePageBreaks: true,

  officeInputMode: 'markdown',
  officeSourceName: 'document.md',
  officeHtmlContent:
    '<h1>PDF Tools Grid</h1><p>Write or paste HTML here, or drop a <strong>.docx</strong>, <strong>.md</strong>, or <strong>.html</strong> file to render locally into a PDF.</p>',
  officeMarkdownContent:
    '# Project Brief\n\nConverted **100% locally** in your browser via PDF Tools Grid.\n\n- Zero server uploads\n- Clean typography\n- Instant PDF export\n\n| Feature | Status |\n| --- | --- |\n| Offline Ready | Active |\n| Client Processing | 100% |',
  officePageSize: 'a4',

  pdfToPptMode: 'visual',
  pdfToPptDpiScale: 2,
  pptPdfQuality: 'high',
};

interface StudioState {
  activeTool: ToolId;
  categoryFilter: 'all' | ToolCategory;
  searchQuery: string;
  theme: 'dark' | 'light';
  isCommandPaletteOpen: boolean;
  isShareModalOpen: boolean;

  files: LoadedPdfFile[];
  pages: PageItem[];
  selectedPageIds: string[];
  activePageId: string | null;
  imageQueue: LoadedImageFile[];
  pptSourceName: string;
  pptSourceSize: number;
  pptSlides: RenderedPptSlide[];
  pptLegacyWarning: string | null;
  overlays: Record<string, PageOverlay[]>;
  extractedTextBlocks: Record<string, ExtractedTextBlock[]>;
  selectedEditElement: { kind: 'text-block' | 'overlay'; id: string } | null;
  zoom: number;

  past: HistorySnapshot[];
  future: HistorySnapshot[];

  settings: ToolSettings;
  processing: { active: boolean; progress: number; message: string };
  error: string | null;
  lastOutput: ProcessedOutput | null;

  setActiveTool: (tool: ToolId) => void;
  setCategoryFilter: (cat: 'all' | ToolCategory) => void;
  setSearchQuery: (q: string) => void;
  toggleTheme: () => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setShareModalOpen: (open: boolean) => void;
  setZoom: (zoom: number) => void;
  updateSettings: (partial: Partial<ToolSettings>) => void;
  clearError: () => void;

  loadFiles: (files: FileList | File[]) => Promise<void>;
  loadSamplePdf: () => Promise<void>;
  clearWorkspace: () => void;

  setActivePageId: (pageId: string | null) => void;
  togglePageSelection: (pageId: string, multi?: boolean) => void;
  selectAllPages: () => void;
  clearPageSelection: () => void;

  reorderPages: (oldIndex: number, newIndex: number) => void;
  rotatePage: (pageId: string, deltaDeg?: number) => void;
  rotateAllPages: (deltaDeg?: number) => void;
  deletePage: (pageId: string) => void;
  insertBlankPage: (afterPageId?: string) => void;
  applyCropMargins: (crop: CropMargins, scope: 'active' | 'all') => void;

  reorderImages: (oldIndex: number, newIndex: number) => void;
  removeImage: (id: string) => void;

  addOverlay: (pageId: string, overlay: PageOverlay) => void;
  updateOverlay: (pageId: string, overlayId: string, patch: Partial<PageOverlay>) => void;
  duplicateOverlay: (pageId: string, overlayId: string) => void;
  removeOverlay: (pageId: string, overlayId: string) => void;
  clearPageOverlays: (pageId: string) => void;

  setPageTextBlocks: (pageId: string, blocks: ExtractedTextBlock[]) => void;
  updateTextBlock: (
    pageId: string,
    blockId: string,
    patch: Partial<ExtractedTextBlock>,
    recordHistory?: boolean
  ) => void;
  deleteTextBlock: (pageId: string, blockId: string) => void;
  duplicateTextBlock: (pageId: string, blockId: string) => void;
  setSelectedEditElement: (el: { kind: 'text-block' | 'overlay'; id: string } | null) => void;
  pushHistorySnapshot: () => void;

  undo: () => void;
  redo: () => void;

  processCurrentTool: (autoDownload?: boolean) => Promise<void>;
  continueWithOutput: (nextTool?: ToolId) => Promise<void>;
}

function cloneSnapshot(
  pages: PageItem[],
  overlays: Record<string, PageOverlay[]>,
  extractedTextBlocks: Record<string, ExtractedTextBlock[]>
): HistorySnapshot {
  return {
    pages: pages.map((p) => ({ ...p, crop: p.crop ? { ...p.crop } : undefined })),
    overlays: Object.fromEntries(
      Object.entries(overlays).map(([k, list]) => [k, list.map((o) => ({ ...o }))])
    ),
    extractedTextBlocks: Object.fromEntries(
      Object.entries(extractedTextBlocks).map(([k, list]) => [k, list.map((b) => ({ ...b }))])
    ),
  };
}

function readImageDimensions(dataUrl: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => reject(new Error('Could not decode image'));
    img.src = dataUrl;
  });
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

export const useStudioStore = create<StudioState>((set, get) => ({
  activeTool: 'merge',
  categoryFilter: 'all',
  searchQuery: '',
  theme: 'dark',
  isCommandPaletteOpen: false,
  isShareModalOpen: false,

  files: [],
  pages: [],
  selectedPageIds: [],
  activePageId: null,
  imageQueue: [],
  pptSourceName: '',
  pptSourceSize: 0,
  pptSlides: [],
  pptLegacyWarning: null,
  overlays: {},
  extractedTextBlocks: {},
  selectedEditElement: null,
  zoom: 1,

  past: [],
  future: [],

  settings: DEFAULT_SETTINGS,
  processing: { active: false, progress: 0, message: '' },
  error: null,
  lastOutput: null,

  setActiveTool: (tool) => set({ activeTool: tool, error: null }),
  setCategoryFilter: (cat) => set({ categoryFilter: cat }),
  setSearchQuery: (q) => set({ searchQuery: q }),
  toggleTheme: () =>
    set((state) => {
      const next = state.theme === 'dark' ? 'light' : 'dark';
      document.documentElement.classList.toggle('dark', next === 'dark');
      return { theme: next };
    }),
  setCommandPaletteOpen: (open) => set({ isCommandPaletteOpen: open }),
  setShareModalOpen: (open) => set({ isShareModalOpen: open }),
  setZoom: (zoom) => set({ zoom: Math.max(0.35, Math.min(2.5, zoom)) }),
  updateSettings: (partial) =>
    set((state) => ({
      settings: { ...state.settings, ...partial },
      error: null,
    })),
  clearError: () => set({ error: null }),

  clearWorkspace: () =>
    set({
      files: [],
      pages: [],
      selectedPageIds: [],
      activePageId: null,
      imageQueue: [],
      pptSourceName: '',
      pptSourceSize: 0,
      pptSlides: [],
      pptLegacyWarning: null,
      overlays: {},
      extractedTextBlocks: {},
      selectedEditElement: null,
      past: [],
      future: [],
      lastOutput: null,
      error: null,
    }),

  loadFiles: async (fileList) => {
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    set({
      processing: { active: true, progress: 10, message: 'Reading local files...' },
      error: null,
    });

    try {
      const pdfs = incoming.filter(
        (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
      );
      const images = incoming.filter((f) =>
        ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(f.type) ||
        /\.(jpg|jpeg|png|webp)$/i.test(f.name)
      );
      const officeFiles = incoming.filter((f) =>
        /\.(docx|md|markdown|html|htm|txt)$/i.test(f.name)
      );
      const pptFiles = incoming.filter(
        (f) =>
          /\.(pptx|ppt)$/i.test(f.name) ||
          f.type ===
            'application/vnd.openxmlformats-officedocument.presentationml.presentation' ||
          f.type === 'application/vnd.ms-powerpoint'
      );

      // Handle PowerPoint (.pptx / legacy .ppt)
      if (pptFiles.length > 0 && pdfs.length === 0 && images.length === 0) {
        const pptFile = pptFiles[0];
        if (pptFile.name.toLowerCase().endsWith('.ppt')) {
          set({
            activeTool: 'ppt-to-pdf',
            pptSourceName: pptFile.name,
            pptSourceSize: pptFile.size,
            pptSlides: [],
            pptLegacyWarning:
              'Legacy binary .ppt files are not supported in browser. Please open the presentation in PowerPoint, Keynote, or LibreOffice and save it as .pptx first.',
            lastOutput: null,
            processing: { active: false, progress: 0, message: '' },
          });
          return;
        }
        const bytes = new Uint8Array(await pptFile.arrayBuffer());
        const slides = await parsePptxToSlides(pptFile.name, bytes, (progress, message) => {
          set({ processing: { active: true, progress, message } });
        });
        set({
          activeTool: 'ppt-to-pdf',
          pptSourceName: pptFile.name,
          pptSourceSize: pptFile.size,
          pptSlides: slides,
          pptLegacyWarning: null,
          lastOutput: null,
          processing: { active: false, progress: 0, message: '' },
        });
        return;
      }

      // Handle Office / Markdown / HTML
      if (officeFiles.length > 0 && pdfs.length === 0 && images.length === 0) {
        const docFile = officeFiles[0];
        const lower = docFile.name.toLowerCase();
        if (lower.endsWith('.docx')) {
          const buf = await docFile.arrayBuffer();
          const html = await convertDocxBufferToHtml(buf);
          set((s) => ({
            activeTool: 'office-to-pdf',
            settings: {
              ...s.settings,
              officeInputMode: 'html',
              officeSourceName: docFile.name,
              officeHtmlContent: html,
            },
            processing: { active: false, progress: 0, message: '' },
          }));
        } else if (lower.endsWith('.md') || lower.endsWith('.markdown') || lower.endsWith('.txt')) {
          const text = await docFile.text();
          set((s) => ({
            activeTool: 'office-to-pdf',
            settings: {
              ...s.settings,
              officeInputMode: 'markdown',
              officeSourceName: docFile.name,
              officeMarkdownContent: text,
            },
            processing: { active: false, progress: 0, message: '' },
          }));
        } else {
          const html = await docFile.text();
          set((s) => ({
            activeTool: 'office-to-pdf',
            settings: {
              ...s.settings,
              officeInputMode: 'html',
              officeSourceName: docFile.name,
              officeHtmlContent: html,
            },
            processing: { active: false, progress: 0, message: '' },
          }));
        }
        return;
      }

      // Handle Images
      if (images.length > 0 && pdfs.length === 0) {
        const loadedImages: LoadedImageFile[] = [];
        for (const img of images) {
          const bytes = new Uint8Array(await img.arrayBuffer());
          const dataUrl = await fileToDataUrl(img);
          const dims = await readImageDimensions(dataUrl);
          loadedImages.push({
            id: uid('img'),
            name: img.name,
            mimeType: img.type || 'image/png',
            bytes,
            dataUrl,
            width: dims.width,
            height: dims.height,
            size: img.size,
          });
        }
        set((s) => ({
          activeTool: 'images-to-pdf',
          imageQueue: [...s.imageQueue, ...loadedImages],
          processing: { active: false, progress: 0, message: '' },
        }));
        return;
      }

      // Handle PDFs
      const state = get();
      const shouldAppend = state.activeTool === 'merge' || state.activeTool === 'organize';
      const newFiles: LoadedPdfFile[] = shouldAppend ? [...state.files] : [];
      const newPages: PageItem[] = shouldAppend ? [...state.pages] : [];

      for (let fIdx = 0; fIdx < pdfs.length; fIdx++) {
        const file = pdfs[fIdx];
        const bytes = new Uint8Array(await file.arrayBuffer());
        set({
          processing: {
            active: true,
            progress: Math.round(((fIdx + 0.3) / pdfs.length) * 60),
            message: `Inspecting ${file.name}...`,
          },
        });

        const info = await inspectPdfBytes(bytes);
        const fileId = uid('file');
        newFiles.push({
          id: fileId,
          name: file.name,
          bytes,
          size: file.size,
          pageCount: info.pageCount,
          isEncrypted: info.isEncrypted,
          metadata: info.metadata,
        });

        let thumbs: string[] = [];
        if (!info.isEncrypted) {
          set({
            processing: {
              active: true,
              progress: Math.round(((fIdx + 0.7) / pdfs.length) * 90),
              message: `Rendering thumbnails for ${file.name}...`,
            },
          });
          thumbs = await generateThumbnails(bytes, 0.38);
        }

        info.pages.forEach((p, idx) => {
          newPages.push({
            id: uid('pg'),
            sourceFileId: fileId,
            sourcePageIndex: idx,
            rotation: 0,
            deleted: false,
            width: p.width,
            height: p.height,
            thumbnailUrl: thumbs[idx] || undefined,
          });
        });
      }

      const encryptedLoaded = newFiles.some((f) => f.isEncrypted);
      set((s) => ({
        files: newFiles,
        pages: newPages,
        activePageId: newPages[0]?.id ?? null,
        selectedPageIds: [],
        overlays: shouldAppend ? s.overlays : {},
        extractedTextBlocks: shouldAppend ? s.extractedTextBlocks : {},
        past: [],
        future: [],
        lastOutput: null,
        activeTool: encryptedLoaded && newFiles.length === 1 ? 'unlock' : s.activeTool,
        processing: { active: false, progress: 0, message: '' },
      }));
    } catch (err) {
      set({
        processing: { active: false, progress: 0, message: '' },
        error: err instanceof Error ? err.message : 'Failed to load file.',
      });
    }
  },

  loadSamplePdf: async () => {
    set({
      processing: { active: true, progress: 25, message: 'Generating local 3-page sample PDF...' },
      error: null,
    });
    try {
      const bytes = await createSamplePdfBytes();
      const info = await inspectPdfBytes(bytes);
      const thumbs = await generateThumbnails(bytes, 0.38);
      const fileId = uid('file');

      const loadedFile: LoadedPdfFile = {
        id: fileId,
        name: 'PDF-Tools-Grid-Sample.pdf',
        bytes,
        size: bytes.byteLength,
        pageCount: info.pageCount,
        isEncrypted: false,
        metadata: info.metadata,
      };

      const pageItems: PageItem[] = info.pages.map((p, idx) => ({
        id: uid('pg'),
        sourceFileId: fileId,
        sourcePageIndex: idx,
        rotation: 0,
        deleted: false,
        width: p.width,
        height: p.height,
        thumbnailUrl: thumbs[idx],
      }));

      set({
        files: [loadedFile],
        pages: pageItems,
        activePageId: pageItems[0]?.id ?? null,
        selectedPageIds: [],
        overlays: {},
        extractedTextBlocks: {},
        past: [],
        future: [],
        lastOutput: null,
        processing: { active: false, progress: 0, message: '' },
      });
    } catch (err) {
      set({
        processing: { active: false, progress: 0, message: '' },
        error: err instanceof Error ? err.message : 'Failed to create sample PDF.',
      });
    }
  },

  setActivePageId: (pageId) => set({ activePageId: pageId }),

  togglePageSelection: (pageId, multi = true) =>
    set((s) => {
      const exists = s.selectedPageIds.includes(pageId);
      if (!multi) {
        return { selectedPageIds: exists && s.selectedPageIds.length === 1 ? [] : [pageId] };
      }
      return {
        selectedPageIds: exists
          ? s.selectedPageIds.filter((id) => id !== pageId)
          : [...s.selectedPageIds, pageId],
      };
    }),

  selectAllPages: () =>
    set((s) => ({
      selectedPageIds: s.pages.filter((p) => !p.deleted).map((p) => p.id),
    })),

  clearPageSelection: () => set({ selectedPageIds: [] }),

  reorderPages: (oldIndex, newIndex) =>
    set((s) => {
      const snapshot = cloneSnapshot(s.pages, s.overlays, s.extractedTextBlocks);
      const active = s.pages.filter((p) => !p.deleted);
      const moved = active[oldIndex];
      if (!moved) return s;
      const reordered = [...active];
      reordered.splice(oldIndex, 1);
      reordered.splice(newIndex, 0, moved);
      return {
        pages: reordered,
        past: [...s.past.slice(-24), snapshot],
        future: [],
      };
    }),

  rotatePage: (pageId, deltaDeg = 90) =>
    set((s) => {
      const snapshot = cloneSnapshot(s.pages, s.overlays, s.extractedTextBlocks);
      return {
        pages: s.pages.map((p) =>
          p.id === pageId ? { ...p, rotation: (p.rotation + deltaDeg + 360) % 360 } : p
        ),
        past: [...s.past.slice(-24), snapshot],
        future: [],
      };
    }),

  rotateAllPages: (deltaDeg = 90) =>
    set((s) => {
      const snapshot = cloneSnapshot(s.pages, s.overlays, s.extractedTextBlocks);
      return {
        pages: s.pages.map((p) => ({
          ...p,
          rotation: (p.rotation + deltaDeg + 360) % 360,
        })),
        past: [...s.past.slice(-24), snapshot],
        future: [],
      };
    }),

  deletePage: (pageId) =>
    set((s) => {
      const remaining = s.pages.filter((p) => p.id !== pageId && !p.deleted);
      if (remaining.length === 0) {
        return { error: 'Cannot delete the last remaining page.' };
      }
      const snapshot = cloneSnapshot(s.pages, s.overlays, s.extractedTextBlocks);
      const nextPages = s.pages.filter((p) => p.id !== pageId);
      return {
        pages: nextPages,
        activePageId: s.activePageId === pageId ? (nextPages[0]?.id ?? null) : s.activePageId,
        selectedPageIds: s.selectedPageIds.filter((id) => id !== pageId),
        past: [...s.past.slice(-24), snapshot],
        future: [],
      };
    }),

  insertBlankPage: (afterPageId) =>
    set((s) => {
      const snapshot = cloneSnapshot(s.pages, s.overlays, s.extractedTextBlocks);
      const ref = s.pages.find((p) => p.id === afterPageId) ?? s.pages[s.pages.length - 1];
      const blank: PageItem = {
        id: uid('blank'),
        sourceFileId: '',
        sourcePageIndex: -1,
        rotation: 0,
        deleted: false,
        isBlank: true,
        width: ref?.width ?? 595.28,
        height: ref?.height ?? 841.89,
      };
      const nextPages = [...s.pages];
      const idx = afterPageId ? nextPages.findIndex((p) => p.id === afterPageId) : -1;
      if (idx >= 0) nextPages.splice(idx + 1, 0, blank);
      else nextPages.push(blank);

      return {
        pages: nextPages,
        activePageId: blank.id,
        past: [...s.past.slice(-24), snapshot],
        future: [],
      };
    }),

  applyCropMargins: (crop, scope) =>
    set((s) => {
      const snapshot = cloneSnapshot(s.pages, s.overlays, s.extractedTextBlocks);
      return {
        pages: s.pages.map((p) => {
          if (scope === 'all' || p.id === s.activePageId) {
            return { ...p, crop: { ...crop } };
          }
          return p;
        }),
        settings: { ...s.settings, cropMargins: { ...crop } },
        past: [...s.past.slice(-24), snapshot],
        future: [],
      };
    }),

  reorderImages: (oldIndex, newIndex) =>
    set((s) => {
      const next = [...s.imageQueue];
      const [moved] = next.splice(oldIndex, 1);
      if (!moved) return s;
      next.splice(newIndex, 0, moved);
      return { imageQueue: next };
    }),

  removeImage: (id) =>
    set((s) => ({
      imageQueue: s.imageQueue.filter((img) => img.id !== id),
    })),

  setSelectedEditElement: (el) => set({ selectedEditElement: el }),

  pushHistorySnapshot: () =>
    set((s) => ({
      past: [
        ...s.past.slice(-24),
        cloneSnapshot(s.pages, s.overlays, s.extractedTextBlocks),
      ],
      future: [],
    })),

  addOverlay: (pageId, overlay) =>
    set((s) => {
      const snapshot = cloneSnapshot(s.pages, s.overlays, s.extractedTextBlocks);
      const current = s.overlays[pageId] ?? [];
      return {
        overlays: {
          ...s.overlays,
          [pageId]: [...current, overlay],
        },
        past: [...s.past.slice(-24), snapshot],
        future: [],
      };
    }),

  updateOverlay: (pageId, overlayId, patch) =>
    set((s) => {
      const current = s.overlays[pageId] ?? [];
      return {
        overlays: {
          ...s.overlays,
          [pageId]: current.map((o) =>
            o.id === overlayId ? ({ ...o, ...patch } as PageOverlay) : o
          ),
        },
      };
    }),

  duplicateOverlay: (pageId, overlayId) =>
    set((s) => {
      const current = s.overlays[pageId] ?? [];
      const src = current.find((o) => o.id === overlayId);
      if (!src) return s;
      const snapshot = cloneSnapshot(s.pages, s.overlays, s.extractedTextBlocks);
      let copy: PageOverlay;
      switch (src.kind) {
        case 'line':
        case 'arrow':
          copy = {
            ...src,
            id: uid('dup'),
            x1: Math.min(0.96, src.x1 + 0.02),
            y1: Math.min(0.96, src.y1 + 0.02),
            x2: Math.min(0.98, src.x2 + 0.02),
            y2: Math.min(0.98, src.y2 + 0.02),
          };
          break;
        case 'freehand':
          copy = {
            ...src,
            id: uid('dup'),
            points: src.points.map((pt) => ({
              x: Math.min(0.99, pt.x + 0.02),
              y: Math.min(0.99, pt.y + 0.02),
            })),
          };
          break;
        default:
          copy = {
            ...src,
            id: uid('dup'),
            x: Math.min(0.95, src.x + 0.02),
            y: Math.min(0.95, src.y + 0.02),
          };
          break;
      }
      return {
        overlays: {
          ...s.overlays,
          [pageId]: [...current, copy],
        },
        past: [...s.past.slice(-24), snapshot],
        future: [],
      };
    }),

  removeOverlay: (pageId, overlayId) =>
    set((s) => {
      const snapshot = cloneSnapshot(s.pages, s.overlays, s.extractedTextBlocks);
      const current = s.overlays[pageId] ?? [];
      return {
        overlays: {
          ...s.overlays,
          [pageId]: current.filter((o) => o.id !== overlayId),
        },
        past: [...s.past.slice(-24), snapshot],
        future: [],
      };
    }),

  clearPageOverlays: (pageId) =>
    set((s) => {
      const snapshot = cloneSnapshot(s.pages, s.overlays, s.extractedTextBlocks);
      return {
        overlays: {
          ...s.overlays,
          [pageId]: [],
        },
        extractedTextBlocks: {
          ...s.extractedTextBlocks,
          [pageId]: (s.extractedTextBlocks[pageId] ?? []).map((b) => ({
            ...b,
            text: b.originalText,
            x: b.origX,
            y: b.origY,
            w: b.origW,
            h: b.origH,
            modified: false,
            deleted: false,
          })),
        },
        past: [...s.past.slice(-24), snapshot],
        future: [],
      };
    }),

  setPageTextBlocks: (pageId, blocks) =>
    set((s) => ({
      extractedTextBlocks: {
        ...s.extractedTextBlocks,
        [pageId]: blocks,
      },
    })),

  updateTextBlock: (pageId, blockId, patch, recordHistory = false) =>
    set((s) => {
      const list = s.extractedTextBlocks[pageId] ?? [];
      const snapshot = recordHistory
        ? cloneSnapshot(s.pages, s.overlays, s.extractedTextBlocks)
        : null;
      return {
        extractedTextBlocks: {
          ...s.extractedTextBlocks,
          [pageId]: list.map((b) =>
            b.id === blockId ? { ...b, ...patch, modified: true } : b
          ),
        },
        ...(snapshot
          ? { past: [...s.past.slice(-24), snapshot], future: [] }
          : {}),
      };
    }),

  deleteTextBlock: (pageId, blockId) =>
    set((s) => {
      const list = s.extractedTextBlocks[pageId] ?? [];
      const snapshot = cloneSnapshot(s.pages, s.overlays, s.extractedTextBlocks);
      return {
        extractedTextBlocks: {
          ...s.extractedTextBlocks,
          [pageId]: list.map((b) =>
            b.id === blockId ? { ...b, deleted: true, modified: true } : b
          ),
        },
        past: [...s.past.slice(-24), snapshot],
        future: [],
      };
    }),

  duplicateTextBlock: (pageId, blockId) =>
    set((s) => {
      const list = s.extractedTextBlocks[pageId] ?? [];
      const src = list.find((b) => b.id === blockId);
      if (!src) return s;
      const snapshot = cloneSnapshot(s.pages, s.overlays, s.extractedTextBlocks);
      const currentOverlays = s.overlays[pageId] ?? [];
      const copy: PageOverlay = {
        id: uid('txt'),
        kind: 'text',
        x: Math.min(0.92, src.x + 0.02),
        y: Math.min(0.92, src.y + 0.02),
        w: src.w,
        h: src.h,
        text: src.text,
        fontSize: src.fontSize,
        fontFamily: src.fontFamily,
        bold: src.bold,
        italic: src.italic,
        color: src.color,
        bgColor: 'transparent',
        opacity: 1,
      };
      return {
        overlays: {
          ...s.overlays,
          [pageId]: [...currentOverlays, copy],
        },
        past: [...s.past.slice(-24), snapshot],
        future: [],
      };
    }),

  undo: () =>
    set((s) => {
      if (s.past.length === 0) return s;
      const previous = s.past[s.past.length - 1];
      const current = cloneSnapshot(s.pages, s.overlays, s.extractedTextBlocks);
      return {
        pages: previous.pages,
        overlays: previous.overlays,
        extractedTextBlocks: previous.extractedTextBlocks,
        past: s.past.slice(0, -1),
        future: [current, ...s.future.slice(0, 24)],
      };
    }),

  redo: () =>
    set((s) => {
      if (s.future.length === 0) return s;
      const next = s.future[0];
      const current = cloneSnapshot(s.pages, s.overlays, s.extractedTextBlocks);
      return {
        pages: next.pages,
        overlays: next.overlays,
        extractedTextBlocks: next.extractedTextBlocks,
        past: [...s.past, current],
        future: s.future.slice(1),
      };
    }),

  processCurrentTool: async (autoDownload = true) => {
    const state = get();
    set({
      processing: { active: true, progress: 5, message: 'Starting local processing...' },
      error: null,
    });

    try {
      const output = await executeTool({
        toolId: state.activeTool,
        files: state.files,
        pages: state.pages,
        selectedPageIds: state.selectedPageIds,
        activePageId: state.activePageId,
        imageQueue: state.imageQueue,
        overlays: state.overlays,
        extractedTextBlocks: state.extractedTextBlocks,
        pptSlides: state.pptSlides,
        pptSourceName: state.pptSourceName,
        settings: state.settings,
        onProgress: (progress, message) => {
          set({ processing: { active: true, progress, message } });
        },
      });

      set({
        lastOutput: output,
        processing: { active: false, progress: 100, message: '' },
      });

      if (autoDownload && !output.isText) {
        downloadOutput(output);
      }
    } catch (err) {
      set({
        processing: { active: false, progress: 0, message: '' },
        error: err instanceof Error ? err.message : 'Processing failed.',
      });
    }
  },

  continueWithOutput: async (nextTool) => {
    const state = get();
    const out = state.lastOutput;
    if (!out || !out.isPdf || !out.bytes) return;

    set({
      processing: { active: true, progress: 20, message: 'Loading processed PDF into workspace...' },
      error: null,
    });

    try {
      const info = await inspectPdfBytes(out.bytes);
      const thumbs = info.isEncrypted ? [] : await generateThumbnails(out.bytes, 0.38);
      const fileId = uid('file');

      const newFile: LoadedPdfFile = {
        id: fileId,
        name: out.filename,
        bytes: out.bytes,
        size: out.bytes.byteLength,
        pageCount: info.pageCount,
        isEncrypted: info.isEncrypted,
        metadata: info.metadata,
      };

      const newPages: PageItem[] = info.pages.map((p, idx) => ({
        id: uid('pg'),
        sourceFileId: fileId,
        sourcePageIndex: idx,
        rotation: 0,
        deleted: false,
        width: p.width,
        height: p.height,
        thumbnailUrl: thumbs[idx],
      }));

      set({
        files: [newFile],
        pages: newPages,
        activePageId: newPages[0]?.id ?? null,
        selectedPageIds: [],
        overlays: {},
        extractedTextBlocks: {},
        past: [],
        future: [],
        lastOutput: null,
        activeTool: nextTool ?? state.activeTool,
        processing: { active: false, progress: 0, message: '' },
      });
    } catch (err) {
      set({
        processing: { active: false, progress: 0, message: '' },
        error: err instanceof Error ? err.message : 'Could not load output PDF.',
      });
    }
  },
}));
