import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { PDFDocument, PDFName } from 'pdf-lib';
import type { ExtractedTextBlock, PdfFontFamily, PdfMetadataInfo } from '../types/pdf';
import { uid } from './format';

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

function detectFontTraits(
  fontName: string,
  styleFamily?: string
): { fontFamily: PdfFontFamily; bold: boolean; italic: boolean } {
  const combined = `${fontName} ${styleFamily ?? ''}`.toLowerCase();
  let fontFamily: PdfFontFamily = 'sans';
  if (
    combined.includes('mono') ||
    combined.includes('courier') ||
    combined.includes('consolas') ||
    combined.includes('menlo')
  ) {
    fontFamily = 'mono';
  } else if (
    combined.includes('serif') &&
    !combined.includes('sans')
  ) {
    fontFamily = 'serif';
  } else if (
    combined.includes('times') ||
    combined.includes('georgia') ||
    combined.includes('garamond') ||
    combined.includes('cambria')
  ) {
    fontFamily = 'serif';
  }

  const bold =
    combined.includes('bold') ||
    combined.includes('black') ||
    combined.includes('heavy') ||
    combined.includes('semibold') ||
    combined.includes('700');
  const italic = combined.includes('italic') || combined.includes('oblique');

  return { fontFamily, bold, italic };
}

/**
 * Extracts contiguous editable text blocks for a single 0-based page in viewport space (0..1).
 */
export async function extractEditableTextBlocks(
  bytes: Uint8Array,
  pageIndex: number,
  rotation = 0,
  password?: string
): Promise<ExtractedTextBlock[]> {
  const loadingTask = pdfjsLib.getDocument({
    data: bytes.slice(),
    password,
    useSystemFonts: true,
  });
  const pdf = await loadingTask.promise;

  try {
    const page = await pdf.getPage(pageIndex + 1);
    const viewport = page.getViewport({
      scale: 1,
      rotation: ((page.rotate || 0) + rotation) % 360,
    });
    const content = await page.getTextContent();
    const styles = (content.styles ?? {}) as Record<string, { fontFamily?: string }>;

    interface RawSpan {
      str: string;
      vx: number;
      vy: number;
      rightX: number;
      topY: number;
      height: number;
      fontSize: number;
      fontFamily: PdfFontFamily;
      bold: boolean;
      italic: boolean;
    }

    const spans: RawSpan[] = [];

    for (const rawItem of content.items) {
      if (!('str' in rawItem) || !rawItem.str || !rawItem.str.trim()) continue;
      const m = pdfjsLib.Util.transform(viewport.transform, rawItem.transform as number[]);
      const vx = m[4] ?? 0;
      const vy = m[5] ?? 0;
      const fontSize = Math.max(
        6,
        Math.min(96, Math.hypot(m[2] ?? 0, m[3] ?? 0) || Math.hypot(m[0] ?? 0, m[1] ?? 0) || rawItem.height || 12)
      );
      const widthPt = Math.max(fontSize * 0.35, rawItem.width || rawItem.str.length * fontSize * 0.5);
      const traits = detectFontTraits(rawItem.fontName || '', styles[rawItem.fontName]?.fontFamily);

      spans.push({
        str: rawItem.str,
        vx,
        vy,
        rightX: vx + widthPt,
        topY: vy - fontSize * 0.88,
        height: fontSize * 1.2,
        fontSize,
        ...traits,
      });
    }

    spans.sort((a, b) => {
      const dy = Math.round(a.vy / 3) - Math.round(b.vy / 3);
      return dy !== 0 ? dy : a.vx - b.vx;
    });

    interface SpanGroup {
      text: string;
      vx: number;
      vy: number;
      rightX: number;
      topY: number;
      bottomY: number;
      fontSize: number;
      fontFamily: PdfFontFamily;
      bold: boolean;
      italic: boolean;
    }

    const groups: SpanGroup[] = [];

    for (const s of spans) {
      const prev = groups[groups.length - 1];
      const sameBaseline =
        prev &&
        Math.abs(s.vy - prev.vy) <= Math.max(3, prev.fontSize * 0.35) &&
        s.vx >= prev.vx - 4 &&
        s.vx - prev.rightX <= Math.max(12, prev.fontSize * 1.4) &&
        Math.abs(s.fontSize - prev.fontSize) <= Math.max(2.5, prev.fontSize * 0.25);

      if (sameBaseline) {
        const gap = s.vx - prev.rightX;
        const needsSpace =
          gap > prev.fontSize * 0.16 &&
          !prev.text.endsWith(' ') &&
          !s.str.startsWith(' ');
        prev.text = `${prev.text}${needsSpace ? ' ' : ''}${s.str}`;
        prev.rightX = Math.max(prev.rightX, s.rightX);
        prev.topY = Math.min(prev.topY, s.topY);
        prev.bottomY = Math.max(prev.bottomY, s.topY + s.height);
      } else {
        groups.push({
          text: s.str.trimStart(),
          vx: s.vx,
          vy: s.vy,
          rightX: s.rightX,
          topY: s.topY,
          bottomY: s.topY + s.height,
          fontSize: s.fontSize,
          fontFamily: s.fontFamily,
          bold: s.bold,
          italic: s.italic,
        });
      }
    }

    const vw = Math.max(1, viewport.width);
    const vh = Math.max(1, viewport.height);

    return groups
      .map((g) => {
        const text = g.text.replace(/\s+$/g, '');
        const x = Math.max(0, Math.min(0.98, g.vx / vw));
        const y = Math.max(0, Math.min(0.98, g.topY / vh));
        const w = Math.max(0.02, Math.min(1 - x, (g.rightX - g.vx) / vw));
        const h = Math.max(0.012, Math.min(1 - y, (g.bottomY - g.topY) / vh));
        return {
          id: uid('tb'),
          originalText: text,
          text,
          origX: x,
          origY: y,
          origW: w,
          origH: h,
          x,
          y,
          w,
          h,
          fontSize: Math.round(g.fontSize * 10) / 10,
          fontFamily: g.fontFamily,
          bold: g.bold,
          italic: g.italic,
          color: '#111827',
          bgColor: '#ffffff',
          modified: false,
          deleted: false,
        };
      })
      .filter((b) => b.text.length > 0);
  } finally {
    await pdf.destroy();
  }
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/**
 * Samples surrounding page background color and dominant foreground text color
 * from a rendered page canvas for a normalized text bounding box.
 */
export function sampleBlockColorsFromCanvas(
  canvas: HTMLCanvasElement,
  box: { origX: number; origY: number; origW: number; origH: number }
): { bgColor: string; color: string } {
  const ctx = canvas.getContext('2d');
  if (!ctx || canvas.width === 0 || canvas.height === 0) {
    return { bgColor: '#ffffff', color: '#111827' };
  }

  const x0 = Math.max(0, Math.floor(box.origX * canvas.width));
  const y0 = Math.max(0, Math.floor(box.origY * canvas.height));
  const x1 = Math.min(canvas.width - 1, Math.ceil((box.origX + box.origW) * canvas.width));
  const y1 = Math.min(canvas.height - 1, Math.ceil((box.origY + box.origH) * canvas.height));

  const pad = 4;
  const rx = Math.max(0, x0 - pad);
  const ry = Math.max(0, y0 - pad);
  const rw = Math.max(1, Math.min(canvas.width - rx, x1 - x0 + pad * 2));
  const rh = Math.max(1, Math.min(canvas.height - ry, y1 - y0 + pad * 2));

  const imgData = ctx.getImageData(rx, ry, rw, rh).data;

  // Sample border ring pixels for surrounding background
  const bgSamples: Array<[number, number, number]> = [];
  for (let py = 0; py < rh; py++) {
    for (let px = 0; px < rw; px++) {
      const isBorder = px < 2 || px >= rw - 2 || py < 2 || py >= rh - 2;
      if (!isBorder) continue;
      const idx = (py * rw + px) * 4;
      bgSamples.push([imgData[idx], imgData[idx + 1], imgData[idx + 2]]);
    }
  }

  let bgR = 255;
  let bgG = 255;
  let bgB = 255;
  if (bgSamples.length > 0) {
    const rs = bgSamples.map((s) => s[0]).sort((a, b) => a - b);
    const gs = bgSamples.map((s) => s[1]).sort((a, b) => a - b);
    const bs = bgSamples.map((s) => s[2]).sort((a, b) => a - b);
    const mid = Math.floor(bgSamples.length / 2);
    bgR = rs[mid];
    bgG = gs[mid];
    bgB = bs[mid];
  }

  // Sample interior pixels farthest in color distance from background for text ink color
  let bestDist = 0;
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let fgCount = 0;

  for (let py = 2; py < rh - 2; py++) {
    for (let px = 2; px < rw - 2; px++) {
      const idx = (py * rw + px) * 4;
      const r = imgData[idx];
      const g = imgData[idx + 1];
      const b = imgData[idx + 2];
      const dist = Math.abs(r - bgR) + Math.abs(g - bgG) + Math.abs(b - bgB);
      if (dist > 60) {
        sumR += r;
        sumG += g;
        sumB += b;
        fgCount++;
        if (dist > bestDist) bestDist = dist;
      }
    }
  }

  const fgHex =
    fgCount > 0 && bestDist > 60
      ? rgbToHex(sumR / fgCount, sumG / fgCount, sumB / fgCount)
      : bgR + bgG + bgB < 380
      ? '#f8fafc'
      : '#111827';

  return {
    bgColor: rgbToHex(bgR, bgG, bgB),
    color: fgHex,
  };
}

export { pdfjsLib };
