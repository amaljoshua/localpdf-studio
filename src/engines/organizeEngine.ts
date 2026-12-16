import { PDFDocument, degrees } from 'pdf-lib';
import JSZip from 'jszip';
import type { CropMargins, LoadedPdfFile, PageItem, ProcessedOutput, ToolSettings } from '../types/pdf';
import { parsePageRanges, parseSplitGroups, stripPdfExt, uid } from '../utils/format';

/**
 * Maps visual crop fractions (top/right/bottom/left from the user's rotated viewport)
 * into PDF unrotated MediaBox coordinates.
 */
export function computeVisualCropBox(
  mediaBox: { x: number; y: number; width: number; height: number },
  effectiveRotation: number,
  crop: CropMargins
): { x: number; y: number; width: number; height: number } {
  const rot = ((effectiveRotation % 360) + 360) % 360;
  let pdfTop = crop.top;
  let pdfRight = crop.right;
  let pdfBottom = crop.bottom;
  let pdfLeft = crop.left;

  if (rot === 90) {
    // Visual top was unrotated left; visual right was unrotated top
    pdfLeft = crop.top;
    pdfTop = crop.right;
    pdfRight = crop.bottom;
    pdfBottom = crop.left;
  } else if (rot === 180) {
    pdfBottom = crop.top;
    pdfLeft = crop.right;
    pdfTop = crop.bottom;
    pdfRight = crop.left;
  } else if (rot === 270) {
    pdfRight = crop.top;
    pdfBottom = crop.right;
    pdfLeft = crop.bottom;
    pdfTop = crop.left;
  }

  const cropX = mediaBox.x + mediaBox.width * pdfLeft;
  const cropY = mediaBox.y + mediaBox.height * pdfBottom;
  const cropW = Math.max(20, mediaBox.width * (1 - pdfLeft - pdfRight));
  const cropH = Math.max(20, mediaBox.height * (1 - pdfTop - pdfBottom));

  return { x: cropX, y: cropY, width: cropW, height: cropH };
}

/**
 * Builds a single PDFDocument reflecting current page order, deletions, blank pages, rotations, and crops.
 */
export async function assembleWorkingPdf(
  files: LoadedPdfFile[],
  pages: PageItem[],
  onProgress?: (pct: number, msg: string) => void
): Promise<Uint8Array> {
  const activePages = pages.filter((p) => !p.deleted);
  if (activePages.length === 0) {
    throw new Error('No active pages remain to export.');
  }

  const outDoc = await PDFDocument.create();
  const sourceDocs = new Map<string, PDFDocument>();

  for (const file of files) {
    const needed = activePages.some((p) => !p.isBlank && p.sourceFileId === file.id);
    if (needed) {
      sourceDocs.set(file.id, await PDFDocument.load(file.bytes));
    }
  }

  for (let i = 0; i < activePages.length; i++) {
    const item = activePages[i];
    onProgress?.(Math.round(((i + 1) / activePages.length) * 85), `Assembling page ${i + 1} of ${activePages.length}`);

    if (item.isBlank) {
      const blank = outDoc.addPage([item.width || 595.28, item.height || 841.89]);
      if (item.rotation) {
        blank.setRotation(degrees(item.rotation % 360));
      }
      continue;
    }

    const srcDoc = sourceDocs.get(item.sourceFileId);
    if (!srcDoc) continue;

    const [copied] = await outDoc.copyPages(srcDoc, [item.sourcePageIndex]);
    const baseRot = copied.getRotation().angle || 0;
    const totalRot = (baseRot + item.rotation) % 360;
    if (item.rotation !== 0) {
      copied.setRotation(degrees(totalRot));
    }

    if (
      item.crop &&
      (item.crop.top > 0 || item.crop.right > 0 || item.crop.bottom > 0 || item.crop.left > 0)
    ) {
      const mb = copied.getMediaBox();
      const box = computeVisualCropBox(mb, totalRot, item.crop);
      copied.setCropBox(box.x, box.y, box.width, box.height);
      copied.setMediaBox(box.x, box.y, box.width, box.height);
    }

    outDoc.addPage(copied);
  }

  onProgress?.(95, 'Finalizing PDF...');
  return outDoc.save({ useObjectStreams: true });
}

export async function runMergeOrOrganize(
  toolId: 'merge' | 'organize' | 'rotate-crop',
  files: LoadedPdfFile[],
  pages: PageItem[],
  onProgress?: (pct: number, msg: string) => void
): Promise<ProcessedOutput> {
  const activeCount = pages.filter((p) => !p.deleted).length;
  const originalSize = files.reduce((acc, f) => acc + f.size, 0);
  const bytes = await assembleWorkingPdf(files, pages, onProgress);

  const baseName =
    files.length === 1 ? stripPdfExt(files[0].name) : `merged-${files.length}-files`;
  const suffix =
    toolId === 'merge' ? 'merged' : toolId === 'organize' ? 'organized' : 'edited';

  return {
    id: uid('out'),
    toolId,
    bytes,
    filename: `${baseName}-${suffix}.pdf`,
    mimeType: 'application/pdf',
    summary: `Exported ${activeCount} page${activeCount === 1 ? '' : 's'} into ${baseName}-${suffix}.pdf`,
    originalBytesSize: originalSize,
    outputBytesSize: bytes.byteLength,
    isPdf: true,
  };
}

export async function runExtractPages(
  files: LoadedPdfFile[],
  pages: PageItem[],
  selectedPageIds: string[],
  settings: ToolSettings,
  onProgress?: (pct: number, msg: string) => void
): Promise<ProcessedOutput> {
  const activePages = pages.filter((p) => !p.deleted);
  let targetIndices: number[] = [];

  if (settings.extractRanges.trim()) {
    targetIndices = parsePageRanges(settings.extractRanges, activePages.length);
  } else if (selectedPageIds.length > 0) {
    const selectedSet = new Set(selectedPageIds);
    targetIndices = activePages
      .map((p, idx) => (selectedSet.has(p.id) ? idx : -1))
      .filter((idx) => idx >= 0);
  }

  if (targetIndices.length === 0) {
    throw new Error('Select pages in the grid or enter a page range (e.g. "1-3, 5") to extract.');
  }

  const chosenPages = targetIndices.map((idx) => activePages[idx]);
  const bytes = await assembleWorkingPdf(files, chosenPages, onProgress);
  const baseName = files[0] ? stripPdfExt(files[0].name) : 'document';

  return {
    id: uid('out'),
    toolId: 'extract',
    bytes,
    filename: `${baseName}-extracted.pdf`,
    mimeType: 'application/pdf',
    summary: `Extracted ${chosenPages.length} page${chosenPages.length === 1 ? '' : 's'}.`,
    originalBytesSize: files[0]?.size,
    outputBytesSize: bytes.byteLength,
    isPdf: true,
  };
}

export async function runSplitPdf(
  files: LoadedPdfFile[],
  pages: PageItem[],
  settings: ToolSettings,
  onProgress?: (pct: number, msg: string) => void
): Promise<ProcessedOutput> {
  const activePages = pages.filter((p) => !p.deleted);
  if (activePages.length === 0) throw new Error('No pages loaded to split.');

  let groups: number[][] = [];
  if (settings.splitMode === 'all-single') {
    groups = activePages.map((_, i) => [i]);
  } else if (settings.splitMode === 'every-n') {
    const n = Math.max(1, settings.splitEveryN || 1);
    for (let i = 0; i < activePages.length; i += n) {
      const chunk: number[] = [];
      for (let j = i; j < Math.min(activePages.length, i + n); j++) {
        chunk.push(j);
      }
      groups.push(chunk);
    }
  } else {
    groups = parseSplitGroups(settings.splitRanges, activePages.length);
    if (groups.length === 0) {
      throw new Error('Enter valid split ranges (e.g. "1-2, 3-5" or "1-3; 4-6").');
    }
  }

  const baseName = files[0] ? stripPdfExt(files[0].name) : 'document';

  if (groups.length === 1) {
    const subset = groups[0].map((idx) => activePages[idx]);
    const bytes = await assembleWorkingPdf(files, subset, onProgress);
    return {
      id: uid('out'),
      toolId: 'split',
      bytes,
      filename: `${baseName}-part-1.pdf`,
      mimeType: 'application/pdf',
      summary: `Created 1 PDF with ${subset.length} page${subset.length === 1 ? '' : 's'}.`,
      originalBytesSize: files[0]?.size,
      outputBytesSize: bytes.byteLength,
      isPdf: true,
    };
  }

  const zip = new JSZip();
  for (let g = 0; g < groups.length; g++) {
    onProgress?.(
      Math.round(((g + 1) / groups.length) * 90),
      `Building split part ${g + 1} of ${groups.length}`
    );
    const subset = groups[g].map((idx) => activePages[idx]);
    const partBytes = await assembleWorkingPdf(files, subset);
    const pad = String(g + 1).padStart(2, '0');
    zip.file(`${baseName}-part-${pad}.pdf`, partBytes);
  }

  onProgress?.(96, 'Packaging ZIP archive...');
  const zipBlob = await zip.generateAsync({ type: 'blob' });

  return {
    id: uid('out'),
    toolId: 'split',
    blob: zipBlob,
    filename: `${baseName}-split-${groups.length}-parts.zip`,
    mimeType: 'application/zip',
    summary: `Split into ${groups.length} PDF files inside ZIP archive.`,
    originalBytesSize: files[0]?.size,
    outputBytesSize: zipBlob.size,
    isPdf: false,
    isZip: true,
  };
}
