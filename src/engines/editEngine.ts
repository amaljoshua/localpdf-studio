import { PDFDocument, type PDFFont, StandardFonts, degrees, rgb } from 'pdf-lib';
import type {
  ExtractedTextBlock,
  LoadedPdfFile,
  PageItem,
  PageOverlay,
  PdfFontFamily,
  ProcessedOutput,
  ToolSettings,
} from '../types/pdf';
import { hexToRgbNormalized, stripPdfExt, uid } from '../utils/format';
import { renderPageToCanvas, sampleBlockColorsFromCanvas } from '../utils/pdfjs';
import { assembleWorkingPdf } from './organizeEngine';

function dataUrlToBytes(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] || '';
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

async function embedAnyImageDataUrl(doc: PDFDocument, dataUrl: string) {
  if (dataUrl.startsWith('data:image/jpeg') || dataUrl.startsWith('data:image/jpg')) {
    return doc.embedJpg(dataUrlToBytes(dataUrl));
  }
  if (dataUrl.startsWith('data:image/png')) {
    return doc.embedPng(dataUrlToBytes(dataUrl));
  }
  // Convert WebP or other raster formats to PNG via offscreen canvas
  const imgEl = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode inserted image'));
    img.src = dataUrl;
  });
  const canvas = document.createElement('canvas');
  canvas.width = imgEl.naturalWidth || 1;
  canvas.height = imgEl.naturalHeight || 1;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(imgEl, 0, 0);
  const pngBytes = await canvasToBytes(canvas, 'image/png', 1);
  return doc.embedPng(pngBytes);
}

function canvasToBytes(canvas: HTMLCanvasElement, mime: string, quality = 0.94): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      async (blob) => {
        if (!blob) {
          reject(new Error('Failed to encode canvas'));
          return;
        }
        resolve(new Uint8Array(await blob.arrayBuffer()));
      },
      mime,
      quality
    );
  });
}

function getVisualSize(width: number, height: number, rotationDeg: number) {
  const rot = ((rotationDeg % 360) + 360) % 360;
  return rot === 90 || rot === 270
    ? { vw: height, vh: width, rot }
    : { vw: width, vh: height, rot };
}

function screenToPdfPoint(
  nx: number,
  ny: number,
  width: number,
  height: number,
  rot: number
): { x: number; y: number } {
  switch (rot) {
    case 90:
      return { x: ny * width, y: nx * height };
    case 180:
      return { x: (1 - nx) * width, y: ny * height };
    case 270:
      return { x: (1 - ny) * width, y: (1 - nx) * height };
    default:
      return { x: nx * width, y: (1 - ny) * height };
  }
}

function screenRectToPdfRect(
  nx: number,
  ny: number,
  nw: number,
  nh: number,
  width: number,
  height: number,
  rot: number
): { x: number; y: number; w: number; h: number } {
  const p1 = screenToPdfPoint(nx, ny, width, height, rot);
  const p2 = screenToPdfPoint(nx + nw, ny + nh, width, height, rot);
  const x = Math.min(p1.x, p2.x);
  const y = Math.min(p1.y, p2.y);
  return {
    x,
    y,
    w: Math.abs(p2.x - p1.x),
    h: Math.abs(p2.y - p1.y),
  };
}

function toWinAnsiSafe(text: string): string {
  // Replace unsupported control chars / non-WinAnsi symbols cleanly so StandardFonts never throw
  return text.replace(/[^\x20-\x7E\xA0-\xFF\n\r\t]/g, ' ');
}

function getFontKey(family: PdfFontFamily = 'sans', bold = false, italic = false): string {
  return `${family}-${bold ? 'b' : 'n'}-${italic ? 'i' : 'n'}`;
}

async function resolveFont(
  doc: PDFDocument,
  cache: Map<string, PDFFont>,
  family: PdfFontFamily = 'sans',
  bold = false,
  italic = false
): Promise<PDFFont> {
  const key = getFontKey(family, bold, italic);
  const existing = cache.get(key);
  if (existing) return existing;

  let std = StandardFonts.Helvetica;
  if (family === 'serif') {
    if (bold && italic) std = StandardFonts.TimesRomanBoldItalic;
    else if (bold) std = StandardFonts.TimesRomanBold;
    else if (italic) std = StandardFonts.TimesRomanItalic;
    else std = StandardFonts.TimesRoman;
  } else if (family === 'mono') {
    if (bold && italic) std = StandardFonts.CourierBoldOblique;
    else if (bold) std = StandardFonts.CourierBold;
    else if (italic) std = StandardFonts.CourierOblique;
    else std = StandardFonts.Courier;
  } else {
    if (bold && italic) std = StandardFonts.HelveticaBoldOblique;
    else if (bold) std = StandardFonts.HelveticaBold;
    else if (italic) std = StandardFonts.HelveticaOblique;
    else std = StandardFonts.Helvetica;
  }

  const font = await doc.embedFont(std);
  cache.set(key, font);
  return font;
}

export async function runApplyOverlays(
  toolId: 'annotate' | 'sign',
  files: LoadedPdfFile[],
  pages: PageItem[],
  overlays: Record<string, PageOverlay[]>,
  onProgress?: (pct: number, msg: string) => void,
  extractedTextBlocks: Record<string, ExtractedTextBlock[]> = {}
): Promise<ProcessedOutput> {
  const activePages = pages.filter((p) => !p.deleted);
  const workingBytes = await assembleWorkingPdf(files, pages, onProgress);
  const doc = await PDFDocument.load(workingBytes);
  const fontCache = new Map<string, PDFFont>();
  const pdfPages = doc.getPages();

  let appliedCount = 0;

  for (let i = 0; i < activePages.length; i++) {
    const pageItem = activePages[i];
    const pageOverlays = overlays[pageItem.id] ?? [];
    const modifiedBlocks = (extractedTextBlocks[pageItem.id] ?? []).filter(
      (b) => b.modified || b.deleted
    );

    if (pageOverlays.length === 0 && modifiedBlocks.length === 0) continue;

    const pdfPage = pdfPages[i];
    const { width, height } = pdfPage.getSize();
    const { vw, vh, rot } = getVisualSize(width, height, pdfPage.getRotation().angle || 0);

    // 1. Apply modified / deleted existing PDF text blocks
    if (modifiedBlocks.length > 0) {
      let renderedCanvas: HTMLCanvasElement | null = null;
      const needsSampling = modifiedBlocks.some((b) => !b.bgColor);
      if (needsSampling && typeof document !== 'undefined') {
        try {
          renderedCanvas = await renderPageToCanvas(workingBytes, i, 1.5);
        } catch {
          renderedCanvas = null;
        }
      }

      for (const block of modifiedBlocks) {
        appliedCount++;
        const bgHex =
          block.bgColor ||
          (renderedCanvas
            ? sampleBlockColorsFromCanvas(renderedCanvas, block).bgColor
            : '#ffffff');
        const bg = hexToRgbNormalized(bgHex);

        // Pad mask slightly in normalized coordinates to cleanly cover antialiasing
        const padX = Math.min(0.004, 2 / vw);
        const padY = Math.min(0.004, 2 / vh);
        const maskRect = screenRectToPdfRect(
          Math.max(0, block.origX - padX),
          Math.max(0, block.origY - padY),
          Math.min(1 - Math.max(0, block.origX - padX), block.origW + padX * 2),
          Math.min(1 - Math.max(0, block.origY - padY), block.origH + padY * 2),
          width,
          height,
          rot
        );

        pdfPage.drawRectangle({
          x: maskRect.x,
          y: maskRect.y,
          width: maskRect.w,
          height: maskRect.h,
          color: rgb(bg.r, bg.g, bg.b),
        });

        if (!block.deleted && block.text.trim().length > 0) {
          const font = await resolveFont(doc, fontCache, block.fontFamily, block.bold, block.italic);
          const fg = hexToRgbNormalized(block.color || '#111827');
          const fontSize = Math.max(6, block.fontSize);
          const lines = toWinAnsiSafe(block.text).split(/\r?\n/);

          for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
            const lineNy = block.y + (fontSize * 0.85 + lineIdx * fontSize * 1.2) / vh;
            const pt = screenToPdfPoint(block.x, lineNy, width, height, rot);
            pdfPage.drawText(lines[lineIdx], {
              x: pt.x,
              y: pt.y,
              size: fontSize,
              font,
              color: rgb(fg.r, fg.g, fg.b),
              rotate: degrees(rot),
            });
          }
        }
      }
    }

    // 2. Apply added overlays (new text, whiteout, images, shapes, highlights, signatures)
    for (const ov of pageOverlays) {
      appliedCount++;
      const opacity = 'opacity' in ov && typeof ov.opacity === 'number' ? ov.opacity : 1;

      if (ov.kind === 'whiteout') {
        const c = hexToRgbNormalized(ov.color || '#ffffff');
        const rect = screenRectToPdfRect(ov.x, ov.y, ov.w, ov.h, width, height, rot);
        pdfPage.drawRectangle({
          x: rect.x,
          y: rect.y,
          width: rect.w,
          height: rect.h,
          color: rgb(c.r, c.g, c.b),
          opacity,
        });
      } else if (ov.kind === 'text') {
        const font = await resolveFont(
          doc,
          fontCache,
          ov.fontFamily ?? 'sans',
          ov.bold ?? false,
          ov.italic ?? false
        );
        const fontSize = Math.max(6, ov.fontSize);
        const lines = toWinAnsiSafe(ov.text).split(/\r?\n/);

        if (ov.bgColor && ov.bgColor !== 'transparent') {
          const bg = hexToRgbNormalized(ov.bgColor);
          const boxW = ov.w ?? Math.min(0.8, Math.max(0.1, (Math.max(...lines.map((l) => l.length), 4) * fontSize * 0.62) / vw));
          const boxH = ov.h ?? Math.min(0.8, (lines.length * fontSize * 1.35) / vh);
          const bgRect = screenRectToPdfRect(ov.x, ov.y, boxW, boxH, width, height, rot);
          pdfPage.drawRectangle({
            x: bgRect.x,
            y: bgRect.y,
            width: bgRect.w,
            height: bgRect.h,
            color: rgb(bg.r, bg.g, bg.b),
            opacity,
          });
        }

        const c = hexToRgbNormalized(ov.color);
        for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
          const lineNy = ov.y + (fontSize * 0.85 + lineIdx * fontSize * 1.2) / vh;
          const pt = screenToPdfPoint(ov.x, lineNy, width, height, rot);
          pdfPage.drawText(lines[lineIdx], {
            x: pt.x,
            y: pt.y,
            size: fontSize,
            font,
            color: rgb(c.r, c.g, c.b),
            opacity,
            rotate: degrees(rot),
          });
        }
      } else if (ov.kind === 'highlight') {
        const c = hexToRgbNormalized(ov.color);
        const rect = screenRectToPdfRect(ov.x, ov.y, ov.w, ov.h, width, height, rot);
        pdfPage.drawRectangle({
          x: rect.x,
          y: rect.y,
          width: rect.w,
          height: rect.h,
          color: rgb(c.r, c.g, c.b),
          opacity: ov.opacity,
        });
      } else if (ov.kind === 'rect') {
        const c = hexToRgbNormalized(ov.color);
        const rect = screenRectToPdfRect(ov.x, ov.y, ov.w, ov.h, width, height, rot);
        pdfPage.drawRectangle({
          x: rect.x,
          y: rect.y,
          width: rect.w,
          height: rect.h,
          borderColor: rgb(c.r, c.g, c.b),
          borderWidth: ov.strokeWidth,
          borderOpacity: opacity,
        });
      } else if (ov.kind === 'ellipse') {
        const c = hexToRgbNormalized(ov.color);
        const rect = screenRectToPdfRect(ov.x, ov.y, ov.w, ov.h, width, height, rot);
        pdfPage.drawEllipse({
          x: rect.x + rect.w / 2,
          y: rect.y + rect.h / 2,
          xScale: rect.w / 2,
          yScale: rect.h / 2,
          borderColor: rgb(c.r, c.g, c.b),
          borderWidth: ov.strokeWidth,
          borderOpacity: opacity,
        });
      } else if (ov.kind === 'line') {
        const c = hexToRgbNormalized(ov.color);
        const p1 = screenToPdfPoint(ov.x1, ov.y1, width, height, rot);
        const p2 = screenToPdfPoint(ov.x2, ov.y2, width, height, rot);
        pdfPage.drawLine({
          start: p1,
          end: p2,
          thickness: ov.strokeWidth,
          color: rgb(c.r, c.g, c.b),
          opacity,
        });
      } else if (ov.kind === 'arrow') {
        const c = hexToRgbNormalized(ov.color);
        const p1 = screenToPdfPoint(ov.x1, ov.y1, width, height, rot);
        const p2 = screenToPdfPoint(ov.x2, ov.y2, width, height, rot);
        pdfPage.drawLine({
          start: p1,
          end: p2,
          thickness: ov.strokeWidth,
          color: rgb(c.r, c.g, c.b),
          opacity,
        });
        const dx = (ov.x2 - ov.x1) * vw;
        const dy = (ov.y2 - ov.y1) * vh;
        const angle = Math.atan2(dy, dx);
        const headLen = 12;
        const h1 = screenToPdfPoint(
          ov.x2 - (headLen * Math.cos(angle - Math.PI / 6)) / vw,
          ov.y2 - (headLen * Math.sin(angle - Math.PI / 6)) / vh,
          width,
          height,
          rot
        );
        const h2 = screenToPdfPoint(
          ov.x2 - (headLen * Math.cos(angle + Math.PI / 6)) / vw,
          ov.y2 - (headLen * Math.sin(angle + Math.PI / 6)) / vh,
          width,
          height,
          rot
        );
        pdfPage.drawLine({ start: p2, end: h1, thickness: ov.strokeWidth, color: rgb(c.r, c.g, c.b), opacity });
        pdfPage.drawLine({ start: p2, end: h2, thickness: ov.strokeWidth, color: rgb(c.r, c.g, c.b), opacity });
      } else if (ov.kind === 'freehand') {
        const c = hexToRgbNormalized(ov.color);
        for (let k = 1; k < ov.points.length; k++) {
          const p1 = screenToPdfPoint(ov.points[k - 1].x, ov.points[k - 1].y, width, height, rot);
          const p2 = screenToPdfPoint(ov.points[k].x, ov.points[k].y, width, height, rot);
          pdfPage.drawLine({
            start: p1,
            end: p2,
            thickness: ov.strokeWidth,
            color: rgb(c.r, c.g, c.b),
            opacity,
          });
        }
      } else if (ov.kind === 'signature' || ov.kind === 'image') {
        const embedded = await embedAnyImageDataUrl(doc, ov.dataUrl);
        const rect = screenRectToPdfRect(ov.x, ov.y, ov.w, ov.h, width, height, rot);
        if (rot === 0) {
          pdfPage.drawImage(embedded, {
            x: rect.x,
            y: rect.y,
            width: rect.w,
            height: rect.h,
            opacity,
          });
        } else {
          const origin = screenToPdfPoint(ov.x, ov.y + ov.h, width, height, rot);
          pdfPage.drawImage(embedded, {
            x: origin.x,
            y: origin.y,
            width: ov.w * vw,
            height: ov.h * vh,
            opacity,
            rotate: degrees(rot),
          });
        }
      }
    }
  }

  onProgress?.(92, 'Saving PDF...');
  const outBytes = await doc.save({ useObjectStreams: true });
  const baseName = files[0] ? stripPdfExt(files[0].name) : 'document';
  const suffix = toolId === 'sign' ? 'signed' : 'edited';

  return {
    id: uid('out'),
    toolId,
    bytes: outBytes,
    filename: `${baseName}-${suffix}.pdf`,
    mimeType: 'application/pdf',
    summary: `Applied ${appliedCount} ${toolId === 'sign' ? 'signature' : 'edit'} element${appliedCount === 1 ? '' : 's'}.`,
    originalBytesSize: files[0]?.size,
    outputBytesSize: outBytes.byteLength,
    isPdf: true,
  };
}

export async function runPageNumbers(
  files: LoadedPdfFile[],
  pages: PageItem[],
  settings: ToolSettings,
  onProgress?: (pct: number, msg: string) => void
): Promise<ProcessedOutput> {
  const workingBytes = await assembleWorkingPdf(files, pages, onProgress);
  const doc = await PDFDocument.load(workingBytes);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pdfPages = doc.getPages();
  const total = pdfPages.length;

  pdfPages.forEach((page, i) => {
    const { width, height } = page.getSize();
    const num = settings.pnStartNumber + i;
    const totalDisplayed = settings.pnStartNumber + total - 1;
    let label = `Page ${num} of ${totalDisplayed}`;
    if (settings.pnFormat === 'page-x') label = `Page ${num}`;
    else if (settings.pnFormat === 'x-slash-y') label = `${num} / ${totalDisplayed}`;
    else if (settings.pnFormat === 'x') label = `${num}`;

    const textWidth = font.widthOfTextAtSize(label, settings.pnFontSize);
    const marginX = 32;
    const marginY = 24;

    let x = (width - textWidth) / 2;
    if (settings.pnPosition.endsWith('left')) x = marginX;
    else if (settings.pnPosition.endsWith('right')) x = Math.max(marginX, width - textWidth - marginX);

    const y = settings.pnPosition.startsWith('top')
      ? height - marginY - settings.pnFontSize
      : marginY;

    page.drawText(label, {
      x,
      y,
      size: settings.pnFontSize,
      font,
      color: rgb(0.22, 0.27, 0.35),
    });

    if (settings.pnHeaderText.trim()) {
      const hdr = settings.pnHeaderText.trim();
      const hdrW = font.widthOfTextAtSize(hdr, Math.max(9, settings.pnFontSize - 1));
      page.drawText(hdr, {
        x: settings.pnPosition === 'top-center' ? marginX : (width - hdrW) / 2,
        y: height - marginY - settings.pnFontSize,
        size: Math.max(9, settings.pnFontSize - 1),
        font,
        color: rgb(0.35, 0.4, 0.48),
      });
    }

    if (settings.pnFooterText.trim()) {
      const ftr = settings.pnFooterText.trim();
      const ftrW = font.widthOfTextAtSize(ftr, Math.max(9, settings.pnFontSize - 1));
      page.drawText(ftr, {
        x: settings.pnPosition === 'bottom-center' ? marginX : (width - ftrW) / 2,
        y: marginY,
        size: Math.max(9, settings.pnFontSize - 1),
        font,
        color: rgb(0.35, 0.4, 0.48),
      });
    }
  });

  const outBytes = await doc.save({ useObjectStreams: true });
  const baseName = files[0] ? stripPdfExt(files[0].name) : 'document';

  return {
    id: uid('out'),
    toolId: 'page-numbers',
    bytes: outBytes,
    filename: `${baseName}-numbered.pdf`,
    mimeType: 'application/pdf',
    summary: `Added numbering & headers across ${total} page${total === 1 ? '' : 's'}.`,
    originalBytesSize: files[0]?.size,
    outputBytesSize: outBytes.byteLength,
    isPdf: true,
  };
}

export async function runWatermark(
  files: LoadedPdfFile[],
  pages: PageItem[],
  settings: ToolSettings,
  onProgress?: (pct: number, msg: string) => void
): Promise<ProcessedOutput> {
  const workingBytes = await assembleWorkingPdf(files, pages, onProgress);
  const doc = await PDFDocument.load(workingBytes);
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const pdfPages = doc.getPages();
  const c = hexToRgbNormalized(settings.wmColor);

  let embeddedImg = null;
  if (settings.wmType === 'image' && settings.wmImageDataUrl) {
    embeddedImg = await embedAnyImageDataUrl(doc, settings.wmImageDataUrl);
  }

  for (const page of pdfPages) {
    const { width, height } = page.getSize();

    if (settings.wmType === 'image' && embeddedImg) {
      const targetW = Math.min(width * 0.45, embeddedImg.width);
      const scale = targetW / embeddedImg.width;
      const drawW = embeddedImg.width * scale;
      const drawH = embeddedImg.height * scale;

      if (settings.wmTiled) {
        for (let x = 30; x < width; x += drawW + 80) {
          for (let y = 30; y < height; y += drawH + 80) {
            page.drawImage(embeddedImg, {
              x,
              y,
              width: drawW,
              height: drawH,
              opacity: settings.wmOpacity,
              rotate: degrees(settings.wmRotation),
            });
          }
        }
      } else {
        page.drawImage(embeddedImg, {
          x: (width - drawW) / 2,
          y: (height - drawH) / 2,
          width: drawW,
          height: drawH,
          opacity: settings.wmOpacity,
          rotate: degrees(settings.wmRotation),
        });
      }
    } else {
      const text = settings.wmText.trim() || 'CONFIDENTIAL';
      const fontSize = settings.wmFontSize;
      const textW = font.widthOfTextAtSize(text, fontSize);

      if (settings.wmTiled) {
        const stepX = Math.max(140, textW + 60);
        const stepY = Math.max(120, fontSize * 3.5);
        for (let x = 20; x < width + 40; x += stepX) {
          for (let y = 30; y < height + 40; y += stepY) {
            page.drawText(text, {
              x,
              y,
              size: fontSize,
              font,
              color: rgb(c.r, c.g, c.b),
              opacity: settings.wmOpacity,
              rotate: degrees(settings.wmRotation),
            });
          }
        }
      } else {
        const rad = (settings.wmRotation * Math.PI) / 180;
        const centerX = width / 2 - (textW / 2) * Math.cos(rad);
        const centerY = height / 2 - (textW / 2) * Math.sin(rad);
        page.drawText(text, {
          x: centerX,
          y: centerY,
          size: fontSize,
          font,
          color: rgb(c.r, c.g, c.b),
          opacity: settings.wmOpacity,
          rotate: degrees(settings.wmRotation),
        });
      }
    }
  }

  const outBytes = await doc.save({ useObjectStreams: true });
  const baseName = files[0] ? stripPdfExt(files[0].name) : 'document';

  return {
    id: uid('out'),
    toolId: 'watermark',
    bytes: outBytes,
    filename: `${baseName}-watermarked.pdf`,
    mimeType: 'application/pdf',
    summary: `Applied watermark to ${pdfPages.length} page${pdfPages.length === 1 ? '' : 's'}.`,
    originalBytesSize: files[0]?.size,
    outputBytesSize: outBytes.byteLength,
    isPdf: true,
  };
}

/**
 * True Permanent Redaction:
 * Renders each affected page to a high-DPI offscreen canvas, burns solid black redaction
 * rectangles directly into the pixel buffer, and replaces the page in the PDF with the
 * rasterized image so underlying text cannot be highlighted, copied, or searched.
 */
export async function runPermanentRedact(
  files: LoadedPdfFile[],
  pages: PageItem[],
  overlays: Record<string, PageOverlay[]>,
  settings: ToolSettings,
  onProgress?: (pct: number, msg: string) => void
): Promise<ProcessedOutput> {
  const activePages = pages.filter((p) => !p.deleted);
  const workingBytes = await assembleWorkingPdf(files, pages);
  const srcDoc = await PDFDocument.load(workingBytes);
  const outDoc = await PDFDocument.create();

  let redactedBoxes = 0;
  let redactedPages = 0;

  for (let i = 0; i < activePages.length; i++) {
    const pageItem = activePages[i];
    const boxes = (overlays[pageItem.id] ?? []).filter(
      (o): o is Extract<PageOverlay, { kind: 'redaction' }> => o.kind === 'redaction'
    );

    onProgress?.(
      Math.round(((i + 1) / activePages.length) * 90),
      boxes.length > 0
        ? `Burning in ${boxes.length} redaction${boxes.length === 1 ? '' : 's'} on page ${i + 1}...`
        : `Copying clean page ${i + 1}...`
    );

    if (boxes.length === 0) {
      const [copied] = await outDoc.copyPages(srcDoc, [i]);
      outDoc.addPage(copied);
      continue;
    }

    redactedPages++;
    redactedBoxes += boxes.length;

    const canvas = await renderPageToCanvas(workingBytes, i, settings.redactDpiScale || 2);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#000000';
    for (const box of boxes) {
      ctx.fillRect(
        Math.floor(box.x * canvas.width),
        Math.floor(box.y * canvas.height),
        Math.ceil(box.w * canvas.width),
        Math.ceil(box.h * canvas.height)
      );
    }

    const pngBytes = await canvasToBytes(canvas, 'image/png', 1);
    const embedded = await outDoc.embedPng(pngBytes);

    const srcPage = srcDoc.getPage(i);
    const { width, height } = srcPage.getSize();
    const { vw, vh } = getVisualSize(width, height, srcPage.getRotation().angle || 0);

    const newPage = outDoc.addPage([vw, vh]);
    newPage.drawImage(embedded, { x: 0, y: 0, width: vw, height: vh });
  }

  if (redactedBoxes === 0) {
    throw new Error('Draw at least one redaction box on the page before processing.');
  }

  const outBytes = await outDoc.save({ useObjectStreams: true });
  const baseName = files[0] ? stripPdfExt(files[0].name) : 'document';

  return {
    id: uid('out'),
    toolId: 'redact',
    bytes: outBytes,
    filename: `${baseName}-redacted.pdf`,
    mimeType: 'application/pdf',
    summary: `Permanently burned ${redactedBoxes} redaction${redactedBoxes === 1 ? '' : 's'} into ${redactedPages} rasterized page${redactedPages === 1 ? '' : 's'}.`,
    originalBytesSize: files[0]?.size,
    outputBytesSize: outBytes.byteLength,
    isPdf: true,
  };
}
