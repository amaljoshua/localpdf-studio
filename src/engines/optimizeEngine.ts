import { PDFDocument } from 'pdf-lib';
import JSZip from 'jszip';
import type { LoadedImageFile, LoadedPdfFile, PageItem, ProcessedOutput, ToolSettings } from '../types/pdf';
import { formatBytes, stripPdfExt, uid } from '../utils/format';
import { renderPageToCanvas } from '../utils/pdfjs';
import { assembleWorkingPdf } from './organizeEngine';

function canvasToBytes(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      async (blob) => {
        if (!blob) {
          reject(new Error('Failed to encode canvas image'));
          return;
        }
        const buf = await blob.arrayBuffer();
        resolve(new Uint8Array(buf));
      },
      mime,
      quality
    );
  });
}

async function buildImagePdf(
  renderedPages: Array<{ bytes: Uint8Array; widthPt: number; heightPt: number }>
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (const pageData of renderedPages) {
    const img = await doc.embedJpg(pageData.bytes);
    const page = doc.addPage([pageData.widthPt, pageData.heightPt]);
    page.drawImage(img, {
      x: 0,
      y: 0,
      width: pageData.widthPt,
      height: pageData.heightPt,
    });
  }
  return doc.save({ useObjectStreams: true });
}

export async function runCompressPdf(
  files: LoadedPdfFile[],
  pages: PageItem[],
  settings: ToolSettings,
  onProgress?: (pct: number, msg: string) => void
): Promise<ProcessedOutput> {
  const workingBytes = await assembleWorkingPdf(files, pages);
  const originalSize = files.reduce((acc, f) => acc + f.size, 0) || workingBytes.byteLength;
  const baseName = files[0] ? stripPdfExt(files[0].name) : 'document';

  // Lossless structural cleanup
  if (settings.compressMode === 'lossless') {
    onProgress?.(40, 'Stripping unused objects & optimizing streams...');
    const srcDoc = await PDFDocument.load(workingBytes, { updateMetadata: false });
    const cleanDoc = await PDFDocument.create();
    const copied = await cleanDoc.copyPages(srcDoc, srcDoc.getPageIndices());
    for (const p of copied) cleanDoc.addPage(p);
    onProgress?.(90, 'Saving compressed PDF...');
    const outBytes = await cleanDoc.save({ useObjectStreams: true });

    return {
      id: uid('out'),
      toolId: 'compress',
      bytes: outBytes,
      filename: `${baseName}-compressed.pdf`,
      mimeType: 'application/pdf',
      summary: `Lossless optimization: ${formatBytes(originalSize)} → ${formatBytes(outBytes.byteLength)}`,
      originalBytesSize: originalSize,
      outputBytesSize: outBytes.byteLength,
      isPdf: true,
    };
  }

  // Target KB binary search mode
  const targetBytes = Math.max(20, settings.targetKb) * 1024;
  const activePages = pages.filter((p) => !p.deleted);
  const pageCount = activePages.length;

  // Candidate DPI scale ladder (highest to lowest)
  const scaleCandidates = [1.35, 1.1, 0.9, 0.75, 0.6, 0.45, 0.35];
  let bestUnderTarget: Uint8Array | null = null;
  let smallestAttempt: Uint8Array | null = null;

  for (let sIdx = 0; sIdx < scaleCandidates.length; sIdx++) {
    const scale = scaleCandidates[sIdx];
    const basePct = Math.round((sIdx / scaleCandidates.length) * 85);
    onProgress?.(basePct + 5, `Rendering pages at ${Math.round(scale * 72)} DPI...`);

    const canvases: Array<{ canvas: HTMLCanvasElement; widthPt: number; heightPt: number }> = [];
    for (let p = 0; p < pageCount; p++) {
      const canvas = await renderPageToCanvas(workingBytes, p, scale);
      canvases.push({
        canvas,
        widthPt: activePages[p].width || 595.28,
        heightPt: activePages[p].height || 841.89,
      });
    }

    // First check minimum acceptable quality (0.28) at this scale; if even 0.28 exceeds target, drop scale immediately
    const encodeAtQuality = async (q: number) => {
      const encoded = await Promise.all(
        canvases.map(async (c) => ({
          bytes: await canvasToBytes(c.canvas, 'image/jpeg', q),
          widthPt: c.widthPt,
          heightPt: c.heightPt,
        }))
      );
      return buildImagePdf(encoded);
    };

    const minBytes = await encodeAtQuality(0.28);
    if (!smallestAttempt || minBytes.byteLength < smallestAttempt.byteLength) {
      smallestAttempt = minBytes;
    }

    if (minBytes.byteLength > targetBytes && sIdx < scaleCandidates.length - 1) {
      continue;
    }

    // Binary search JPEG quality between 0.28 and 0.90 to maximize quality while staying <= targetBytes
    let low = 0.28;
    let high = 0.9;
    let localBest = minBytes;

    for (let step = 0; step < 5; step++) {
      const mid = (low + high) / 2;
      onProgress?.(
        basePct + 10 + step * 2,
        `Optimizing quality (${Math.round(mid * 100)}%) toward ${settings.targetKb} KB target...`
      );
      const attempt = await encodeAtQuality(mid);
      if (attempt.byteLength <= targetBytes) {
        localBest = attempt;
        low = mid;
      } else {
        high = mid;
      }
    }

    if (localBest.byteLength <= targetBytes) {
      bestUnderTarget = localBest;
      break;
    }
  }

  const finalBytes = bestUnderTarget ?? smallestAttempt!;
  const hitTarget = finalBytes.byteLength <= targetBytes;

  onProgress?.(100, 'Compression complete');
  return {
    id: uid('out'),
    toolId: 'compress',
    bytes: finalBytes,
    filename: `${baseName}-${settings.targetKb}kb.pdf`,
    mimeType: 'application/pdf',
    summary: hitTarget
      ? `Compressed to ${formatBytes(finalBytes.byteLength)} (under ${settings.targetKb} KB target)`
      : `Best achievable size: ${formatBytes(finalBytes.byteLength)} (target was ${settings.targetKb} KB)`,
    originalBytesSize: originalSize,
    outputBytesSize: finalBytes.byteLength,
    isPdf: true,
  };
}

async function imageToPngOrJpgBytes(
  img: LoadedImageFile
): Promise<{ type: 'jpg' | 'png'; bytes: Uint8Array }> {
  if (img.mimeType === 'image/jpeg' || img.mimeType === 'image/jpg') {
    return { type: 'jpg', bytes: img.bytes };
  }
  if (img.mimeType === 'image/png') {
    return { type: 'png', bytes: img.bytes };
  }
  // Convert WebP or other browser-supported formats to PNG via canvas
  const el = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Failed to decode image ${img.name}`));
    image.src = img.dataUrl;
  });
  const canvas = document.createElement('canvas');
  canvas.width = el.naturalWidth;
  canvas.height = el.naturalHeight;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(el, 0, 0);
  const bytes = await canvasToBytes(canvas, 'image/png', 1);
  return { type: 'png', bytes };
}

export async function runImagesToPdf(
  images: LoadedImageFile[],
  settings: ToolSettings,
  onProgress?: (pct: number, msg: string) => void
): Promise<ProcessedOutput> {
  if (images.length === 0) {
    throw new Error('Add one or more JPG, PNG, or WebP images first.');
  }

  const doc = await PDFDocument.create();
  const totalSize = images.reduce((acc, i) => acc + i.size, 0);

  for (let i = 0; i < images.length; i++) {
    const item = images[i];
    onProgress?.(Math.round(((i + 1) / images.length) * 90), `Embedding image ${i + 1} of ${images.length}`);
    const converted = await imageToPngOrJpgBytes(item);
    const embedded =
      converted.type === 'jpg'
        ? await doc.embedJpg(converted.bytes)
        : await doc.embedPng(converted.bytes);

    let pageW: number;
    let pageH: number;

    if (settings.imgPageSize === 'fit') {
      pageW = embedded.width + settings.imgMarginPt * 2;
      pageH = embedded.height + settings.imgMarginPt * 2;
    } else {
      const base =
        settings.imgPageSize === 'letter' ? { w: 612, h: 792 } : { w: 595.28, h: 841.89 };
      const isLandscape =
        settings.imgOrientation === 'landscape' ||
        (settings.imgOrientation === 'auto' && embedded.width > embedded.height);
      pageW = isLandscape ? base.h : base.w;
      pageH = isLandscape ? base.w : base.h;
    }

    const page = doc.addPage([pageW, pageH]);
    const availW = Math.max(10, pageW - settings.imgMarginPt * 2);
    const availH = Math.max(10, pageH - settings.imgMarginPt * 2);
    const ratio = Math.min(availW / embedded.width, availH / embedded.height);
    const drawW = embedded.width * ratio;
    const drawH = embedded.height * ratio;

    page.drawImage(embedded, {
      x: (pageW - drawW) / 2,
      y: (pageH - drawH) / 2,
      width: drawW,
      height: drawH,
    });
  }

  const bytes = await doc.save({ useObjectStreams: true });
  return {
    id: uid('out'),
    toolId: 'images-to-pdf',
    bytes,
    filename: `images-bundle-${images.length}.pdf`,
    mimeType: 'application/pdf',
    summary: `Converted ${images.length} image${images.length === 1 ? '' : 's'} into PDF.`,
    originalBytesSize: totalSize,
    outputBytesSize: bytes.byteLength,
    isPdf: true,
  };
}

export async function runPdfToImages(
  files: LoadedPdfFile[],
  pages: PageItem[],
  settings: ToolSettings,
  onProgress?: (pct: number, msg: string) => void
): Promise<ProcessedOutput> {
  const workingBytes = await assembleWorkingPdf(files, pages);
  const activePages = pages.filter((p) => !p.deleted);
  const baseName = files[0] ? stripPdfExt(files[0].name) : 'document';
  const ext = settings.exportImageFormat === 'jpeg' ? 'jpg' : 'png';
  const mime = settings.exportImageFormat === 'jpeg' ? 'image/jpeg' : 'image/png';

  const zip = new JSZip();
  for (let i = 0; i < activePages.length; i++) {
    onProgress?.(
      Math.round(((i + 1) / activePages.length) * 90),
      `Rendering page ${i + 1} of ${activePages.length} (${settings.exportImageDpiScale}x)...`
    );
    const canvas = await renderPageToCanvas(workingBytes, i, settings.exportImageDpiScale);
    const imgBytes = await canvasToBytes(canvas, mime, 0.92);
    const pad = String(i + 1).padStart(3, '0');
    zip.file(`${baseName}-page-${pad}.${ext}`, imgBytes);
  }

  onProgress?.(96, 'Packaging images ZIP...');
  const blob = await zip.generateAsync({ type: 'blob' });
  return {
    id: uid('out'),
    toolId: 'pdf-to-images',
    blob,
    filename: `${baseName}-pages-${ext}.zip`,
    mimeType: 'application/zip',
    summary: `Exported ${activePages.length} ${ext.toUpperCase()} image${activePages.length === 1 ? '' : 's'} in ZIP.`,
    originalBytesSize: files[0]?.size,
    outputBytesSize: blob.size,
    isPdf: false,
    isZip: true,
  };
}

export async function runFlattenPdf(
  files: LoadedPdfFile[],
  pages: PageItem[],
  settings: ToolSettings,
  onProgress?: (pct: number, msg: string) => void
): Promise<ProcessedOutput> {
  const workingBytes = await assembleWorkingPdf(files, pages);
  const originalSize = files[0]?.size || workingBytes.byteLength;
  const baseName = files[0] ? stripPdfExt(files[0].name) : 'document';

  onProgress?.(35, 'Flattening interactive form fields...');
  const doc = await PDFDocument.load(workingBytes);

  if (settings.flattenForms) {
    try {
      const form = doc.getForm();
      form.flatten();
    } catch {
      // Document has no AcroForm or form flattening not needed
    }
  }

  if (settings.flattenRasterizeFallback) {
    const activePages = pages.filter((p) => !p.deleted);
    const rasterized: Array<{ bytes: Uint8Array; widthPt: number; heightPt: number }> = [];
    for (let i = 0; i < activePages.length; i++) {
      onProgress?.(
        40 + Math.round(((i + 1) / activePages.length) * 50),
        `Baking static layer for page ${i + 1} of ${activePages.length}...`
      );
      const canvas = await renderPageToCanvas(workingBytes, i, 2);
      const bytes = await canvasToBytes(canvas, 'image/jpeg', 0.92);
      rasterized.push({
        bytes,
        widthPt: activePages[i].width || 595.28,
        heightPt: activePages[i].height || 841.89,
      });
    }
    const outBytes = await buildImagePdf(rasterized);
    return {
      id: uid('out'),
      toolId: 'flatten',
      bytes: outBytes,
      filename: `${baseName}-flattened.pdf`,
      mimeType: 'application/pdf',
      summary: `Flattened forms & baked ${activePages.length} static page layers.`,
      originalBytesSize: originalSize,
      outputBytesSize: outBytes.byteLength,
      isPdf: true,
    };
  }

  onProgress?.(90, 'Saving flattened PDF...');
  const outBytes = await doc.save({ useObjectStreams: true });
  return {
    id: uid('out'),
    toolId: 'flatten',
    bytes: outBytes,
    filename: `${baseName}-flattened.pdf`,
    mimeType: 'application/pdf',
    summary: 'Flattened all interactive form fields into static PDF layers.',
    originalBytesSize: originalSize,
    outputBytesSize: outBytes.byteLength,
    isPdf: true,
  };
}
