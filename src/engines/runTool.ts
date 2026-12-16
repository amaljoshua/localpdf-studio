import { saveAs } from 'file-saver';
import type {
  ExtractedTextBlock,
  LoadedImageFile,
  LoadedPdfFile,
  PageItem,
  PageOverlay,
  ProcessedOutput,
  RenderedPptSlide,
  ToolId,
  ToolSettings,
} from '../types/pdf';
import {
  runExtractPages,
  runMergeOrOrganize,
  runSplitPdf,
} from './organizeEngine';
import {
  runCompressPdf,
  runFlattenPdf,
  runImagesToPdf,
  runPdfToImages,
} from './optimizeEngine';
import {
  runApplyOverlays,
  runPageNumbers,
  runPermanentRedact,
  runWatermark,
} from './editEngine';
import {
  runProtectPdf,
  runScrubMetadata,
  runUnlockPdf,
} from './securityEngine';
import { runOcrPdf, runOfficeToPdf, runPdfToText } from './convertEngine';
import { runPdfToPpt, runPptToPdf } from './pptEngine';

export interface RunToolInput {
  toolId: ToolId;
  files: LoadedPdfFile[];
  pages: PageItem[];
  selectedPageIds: string[];
  activePageId: string | null;
  imageQueue: LoadedImageFile[];
  overlays: Record<string, PageOverlay[]>;
  extractedTextBlocks?: Record<string, ExtractedTextBlock[]>;
  pptSlides?: RenderedPptSlide[];
  pptSourceName?: string;
  settings: ToolSettings;
  onProgress?: (pct: number, msg: string) => void;
}

export async function executeTool(input: RunToolInput): Promise<ProcessedOutput> {
  const {
    toolId,
    files,
    pages,
    selectedPageIds,
    activePageId,
    imageQueue,
    overlays,
    extractedTextBlocks,
    pptSlides = [],
    pptSourceName = 'presentation.pptx',
    settings,
    onProgress,
  } = input;

  switch (toolId) {
    case 'merge':
    case 'organize':
    case 'rotate-crop':
      return runMergeOrOrganize(toolId, files, pages, onProgress);

    case 'split':
      return runSplitPdf(files, pages, settings, onProgress);

    case 'extract':
      return runExtractPages(files, pages, selectedPageIds, settings, onProgress);

    case 'compress':
      return runCompressPdf(files, pages, settings, onProgress);

    case 'images-to-pdf':
      return runImagesToPdf(imageQueue, settings, onProgress);

    case 'pdf-to-images':
      return runPdfToImages(files, pages, settings, onProgress);

    case 'flatten':
      return runFlattenPdf(files, pages, settings, onProgress);

    case 'annotate':
    case 'sign':
      return runApplyOverlays(
        toolId,
        files,
        pages,
        overlays,
        onProgress,
        extractedTextBlocks
      );

    case 'page-numbers':
      return runPageNumbers(files, pages, settings, onProgress);

    case 'watermark':
      return runWatermark(files, pages, settings, onProgress);

    case 'protect':
      return runProtectPdf(files, pages, settings, onProgress);

    case 'unlock':
      return runUnlockPdf(files, settings, onProgress);

    case 'redact':
      return runPermanentRedact(files, pages, overlays, settings, onProgress);

    case 'scrub-metadata':
      return runScrubMetadata(files, pages, onProgress);

    case 'ocr':
      return runOcrPdf(files, pages, activePageId, settings, onProgress);

    case 'pdf-to-text':
      return runPdfToText(files, pages, settings, onProgress);

    case 'office-to-pdf':
      return runOfficeToPdf(settings, onProgress);

    case 'pdf-to-ppt':
      return runPdfToPpt(files, pages, settings, onProgress);

    case 'ppt-to-pdf':
      return runPptToPdf(pptSlides, pptSourceName, settings, onProgress);
  }
}

export function downloadOutput(output: ProcessedOutput): void {
  if (output.blob) {
    saveAs(output.blob, output.filename);
    return;
  }
  if (output.bytes) {
    const copy = new Uint8Array(output.bytes.byteLength);
    copy.set(output.bytes);
    const blob = new Blob([copy.buffer], { type: output.mimeType });
    saveAs(blob, output.filename);
  }
}
