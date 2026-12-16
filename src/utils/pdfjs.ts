import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { PDFDocument, PDFName } from 'pdf-lib';
import type { PdfMetadataInfo } from '../types/pdf';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

export interface ParsedPdfInfo {
  pageCount: number;
  isEncrypted: boolean;
  pages: Array<{ width: number; height: number; rotation: number }>;
  metadata: PdfMetadataInfo;
}

/**
 * Inspects a PDF in-memory via pdf-lib and pdfjs-dist without making any network requests.
 */
export async function inspectPdfBytes(bytes: Uint8Array, password?: string): Promise<ParsedPdfInfo> {
  let isEncrypted = false;
  let metadata: PdfMetadataInfo = {};

  try {
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    const hasXmp = doc.catalog.has(PDFName.of('Metadata'));
    metadata = {
      title: doc.getTitle() || undefined,
      author: doc.getAuthor() || undefined,
      subject: doc.getSubject() || undefined,
      keywords: doc.getKeywords() || undefined,
      creator: doc.getCreator() || undefined,
      producer: doc.getProducer() || undefined,
      creationDate: doc.getCreationDate()?.toISOString(),
      modificationDate: doc.getModificationDate()?.toISOString(),
      hasXmpMetadata: hasXmp,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : '';
    if (msg.includes('encrypt')) {
      isEncrypted = true;
    }
  }

  try {
    const loadingTask = pdfjsLib.getDocument({
      data: bytes.slice(),
      password,
      useSystemFonts: true,
    });
    const pdf = await loadingTask.promise;
    const pages: Array<{ width: number; height: number; rotation: number }> = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const viewport = page.getViewport({ scale: 1 });
      pages.push({
        width: viewport.width,
        height: viewport.height,
        rotation: page.rotate || 0,
      });
    }
    await pdf.destroy();
    return {
      pageCount: pages.length,
      isEncrypted,
      pages,
      metadata,
    };
  } catch (err) {
    const name = err && typeof err === 'object' && 'name' in err ? String((err as { name: unknown }).name) : '';
    if (name === 'PasswordException' || isEncrypted) {
      return {
        pageCount: 1,
        isEncrypted: true,
        pages: [{ width: 595, height: 842, rotation: 0 }],
        metadata,
      };
    }
    throw err;
  }
}

/**
 * Renders a single 0-based page from a PDF into an HTMLCanvasElement.
 */
export async function renderPageToCanvas(
  bytes: Uint8Array,
  pageIndex: number,
  scale = 1,
  rotation = 0,
  password?: string
): Promise<HTMLCanvasElement> {
  const loadingTask = pdfjsLib.getDocument({
    data: bytes.slice(),
    password,
    useSystemFonts: true,
  });
  const pdf = await loadingTask.promise;
  try {
    const page = await pdf.getPage(pageIndex + 1);
    const baseRotation = page.rotate || 0;
    const viewport = page.getViewport({
      scale,
      rotation: (baseRotation + rotation) % 360,
    });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({
      canvasContext: ctx,
      viewport,
      canvas,
    }).promise;

    return canvas;
  } finally {
    await pdf.destroy();
  }
}

export async function renderPageToDataUrl(
  bytes: Uint8Array,
  pageIndex: number,
  scale = 0.45,
  rotation = 0
): Promise<string> {
  const canvas = await renderPageToCanvas(bytes, pageIndex, scale, rotation);
  return canvas.toDataURL('image/jpeg', 0.82);
}

/**
 * Generates thumbnails for all pages of a PDF sequentially so memory stays bounded.
 */
export async function generateThumbnails(
  bytes: Uint8Array,
  scale = 0.4
): Promise<string[]> {
  const loadingTask = pdfjsLib.getDocument({
    data: bytes.slice(),
    useSystemFonts: true,
  });
  const pdf = await loadingTask.promise;
  const urls: string[] = [];
  try {
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport, canvas }).promise;
        urls.push(canvas.toDataURL('image/jpeg', 0.8));
      } else {
        urls.push('');
      }
    }
    return urls;
  } finally {
    await pdf.destroy();
  }
}

export interface ExtractedTextPage {
  pageNumber: number;
  lines: Array<{ text: string; fontSize: number; y: number }>;
}

export async function extractStructuredText(
  bytes: Uint8Array,
  password?: string
): Promise<ExtractedTextPage[]> {
  const loadingTask = pdfjsLib.getDocument({
    data: bytes.slice(),
    password,
    useSystemFonts: true,
  });
  const pdf = await loadingTask.promise;
  const pages: ExtractedTextPage[] = [];

  try {
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      const linesMap = new Map<number, { parts: Array<{ x: number; str: string }>; maxFont: number }>();

      for (const rawItem of content.items) {
        if (!('str' in rawItem) || !rawItem.str.trim()) continue;
        const transform = rawItem.transform as number[];
        const x = transform[4] ?? 0;
        const y = Math.round((transform[5] ?? 0) / 3) * 3;
        const fontSize = Math.abs(transform[0] || transform[3] || 11);

        const existing = linesMap.get(y);
        if (existing) {
          existing.parts.push({ x, str: rawItem.str });
          if (fontSize > existing.maxFont) existing.maxFont = fontSize;
        } else {
          linesMap.set(y, { parts: [{ x, str: rawItem.str }], maxFont: fontSize });
        }
      }

      const sortedLines = Array.from(linesMap.entries())
        .sort((a, b) => b[0] - a[0])
        .map(([y, group]) => {
          const text = group.parts
            .sort((a, b) => a.x - b.x)
            .map((p) => p.str)
            .join(' ')
            .replace(/\s+/g, ' ')
            .trim();
          return { text, fontSize: group.maxFont, y };
        })
        .filter((l) => l.text.length > 0);

      pages.push({ pageNumber: i, lines: sortedLines });
    }
    return pages;
  } finally {
    await pdf.destroy();
  }
}

export { pdfjsLib };
