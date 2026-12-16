import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type { LoadedPdfFile, PageItem, ProcessedOutput, ToolSettings } from '../types/pdf';
import { stripPdfExt, uid } from '../utils/format';
import { extractStructuredText, renderPageToCanvas } from '../utils/pdfjs';
import { assembleWorkingPdf } from './organizeEngine';

function canvasToJpegBytes(canvas: HTMLCanvasElement, quality = 0.92): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      async (blob) => {
        if (!blob) {
          reject(new Error('Failed to encode canvas'));
          return;
        }
        resolve(new Uint8Array(await blob.arrayBuffer()));
      },
      'image/jpeg',
      quality
    );
  });
}

export async function runPdfToText(
  files: LoadedPdfFile[],
  pages: PageItem[],
  settings: ToolSettings,
  onProgress?: (pct: number, msg: string) => void
): Promise<ProcessedOutput> {
  onProgress?.(25, 'Extracting structured text...');
  const workingBytes = await assembleWorkingPdf(files, pages);
  const extractedPages = await extractStructuredText(workingBytes);

  const chunks: string[] = [];

  for (const page of extractedPages) {
    onProgress?.(
      25 + Math.round((page.pageNumber / extractedPages.length) * 65),
      `Formatting page ${page.pageNumber} of ${extractedPages.length}...`
    );

    if (settings.includePageBreaks) {
      chunks.push(
        settings.extractTextFormat === 'markdown'
          ? `<!-- Page ${page.pageNumber} -->\n## Page ${page.pageNumber}`
          : `=== Page ${page.pageNumber} ===`
      );
    }

    // Compute median font size on page to detect headings in Markdown mode
    const sizes = page.lines.map((l) => l.fontSize).sort((a, b) => a - b);
    const bodySize = sizes.length > 0 ? sizes[Math.floor(sizes.length / 2)] : 11;

    for (const line of page.lines) {
      if (settings.extractTextFormat === 'markdown') {
        if (line.fontSize >= bodySize * 1.45 && line.text.length < 120) {
          chunks.push(`# ${line.text}`);
        } else if (line.fontSize >= bodySize * 1.2 && line.text.length < 120) {
          chunks.push(`## ${line.text}`);
        } else {
          chunks.push(line.text);
        }
      } else {
        chunks.push(line.text);
      }
    }
    chunks.push('');
  }

  const textContent = chunks.join('\n').trim() || '(No selectable text found. Try OCR Text Recognition.)';
  const ext = settings.extractTextFormat === 'markdown' ? 'md' : 'txt';
  const mime = settings.extractTextFormat === 'markdown' ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8';
  const encoder = new TextEncoder();
  const textBytes = encoder.encode(textContent);
  const baseName = files[0] ? stripPdfExt(files[0].name) : 'document';

  return {
    id: uid('out'),
    toolId: 'pdf-to-text',
    bytes: textBytes,
    textContent,
    filename: `${baseName}.${ext}`,
    mimeType: mime,
    summary: `Extracted ${textContent.split(/\s+/).filter(Boolean).length} words into ${ext.toUpperCase()}.`,
    originalBytesSize: files[0]?.size,
    outputBytesSize: textBytes.byteLength,
    isPdf: false,
    isText: true,
  };
}

/**
 * Lazy-loads Tesseract.js WASM OCR engine only when invoked.
 * Outputs a searchable PDF with invisible recognized text overlay + full recognized text preview.
 */
export async function runOcrPdf(
  files: LoadedPdfFile[],
  pages: PageItem[],
  activePageId: string | null,
  settings: ToolSettings,
  onProgress?: (pct: number, msg: string) => void
): Promise<ProcessedOutput> {
  const activePages = pages.filter((p) => !p.deleted);
  const workingBytes = await assembleWorkingPdf(files, pages);

  onProgress?.(8, 'Loading Tesseract OCR engine...');
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker(settings.ocrLanguage || 'eng', 1, {
    logger: (m) => {
      if (m.status === 'recognizing text' && typeof m.progress === 'number') {
        onProgress?.(20 + Math.round(m.progress * 60), `Recognizing text (${Math.round(m.progress * 100)}%)...`);
      }
    },
  });

  try {
    const outDoc = await PDFDocument.create();
    const font = await outDoc.embedFont(StandardFonts.Helvetica);
    const extractedAll: string[] = [];

    const activeIdx = activePageId ? activePages.findIndex((p) => p.id === activePageId) : 0;
    const indicesToOcr =
      settings.ocrPagesScope === 'active' && activeIdx >= 0
        ? [activeIdx]
        : activePages.map((_, i) => i);

    const srcDoc = await PDFDocument.load(workingBytes);

    for (let i = 0; i < activePages.length; i++) {
      if (!indicesToOcr.includes(i)) {
        const [copied] = await outDoc.copyPages(srcDoc, [i]);
        outDoc.addPage(copied);
        continue;
      }

      onProgress?.(
        15 + Math.round((i / activePages.length) * 75),
        `Running OCR on page ${i + 1} of ${activePages.length}...`
      );

      const scale = 2;
      const canvas = await renderPageToCanvas(workingBytes, i, scale);
      const { data } = await worker.recognize(canvas);

      extractedAll.push(`--- Page ${i + 1} ---\n${data.text.trim()}`);

      const jpgBytes = await canvasToJpegBytes(canvas, 0.9);
      const embedded = await outDoc.embedJpg(jpgBytes);
      const wPt = activePages[i].width || 595.28;
      const hPt = activePages[i].height || 841.89;
      const newPage = outDoc.addPage([wPt, hPt]);
      newPage.drawImage(embedded, { x: 0, y: 0, width: wPt, height: hPt });

      // Overlay invisible recognized words at mapped PDF coordinates
      const words = (data as { words?: Array<{ text: string; bbox: { x0: number; y0: number; x1: number; y1: number } }> }).words ?? [];
      for (const word of words) {
        if (!word.text.trim()) continue;
        const x = (word.bbox.x0 / canvas.width) * wPt;
        const y = hPt - (word.bbox.y1 / canvas.height) * hPt;
        const boxH = Math.max(6, ((word.bbox.y1 - word.bbox.y0) / canvas.height) * hPt);
        try {
          newPage.drawText(word.text, {
            x,
            y,
            size: Math.min(48, boxH),
            font,
            color: rgb(0, 0, 0),
            opacity: 0,
          });
        } catch {
          // Ignore glyphs outside Helvetica WinAnsi encoding
        }
      }
    }

    onProgress?.(95, 'Saving searchable PDF...');
    const outBytes = await outDoc.save({ useObjectStreams: true });
    const baseName = files[0] ? stripPdfExt(files[0].name) : 'document';
    const textContent = extractedAll.join('\n\n');

    return {
      id: uid('out'),
      toolId: 'ocr',
      bytes: outBytes,
      textContent,
      filename: `${baseName}-ocr-searchable.pdf`,
      mimeType: 'application/pdf',
      summary: `OCR completed on ${indicesToOcr.length} page${indicesToOcr.length === 1 ? '' : 's'} (${textContent.split(/\s+/).filter(Boolean).length} words).`,
      originalBytesSize: files[0]?.size,
      outputBytesSize: outBytes.byteLength,
      isPdf: true,
    };
  } finally {
    await worker.terminate();
  }
}

/**
 * Client-side Office (.docx) / Markdown / HTML to PDF via mammoth + marked + html2canvas + jspdf.
 */
export async function convertDocxBufferToHtml(arrayBuffer: ArrayBuffer): Promise<string> {
  const mammoth = await import('mammoth');
  const result = await mammoth.convertToHtml({ arrayBuffer });
  return result.value;
}

export async function runOfficeToPdf(
  settings: ToolSettings,
  onProgress?: (pct: number, msg: string) => void
): Promise<ProcessedOutput> {
  onProgress?.(20, 'Preparing document markup...');
  let htmlBody = '';

  if (settings.officeInputMode === 'markdown') {
    const { marked } = await import('marked');
    htmlBody = await marked.parse(settings.officeMarkdownContent || '# Empty Document');
  } else {
    htmlBody = settings.officeHtmlContent || '<p>Empty document</p>';
  }

  onProgress?.(45, 'Rendering layout offscreen...');
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
    import('html2canvas'),
    import('jspdf'),
  ]);

  // Isolated clean light-paper container (avoids Tailwind v4 oklch styles in parent DOM)
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.left = '-9999px';
  iframe.style.top = '0';
  iframe.style.width = '794px';
  iframe.style.height = '1123px';
  iframe.style.border = 'none';
  document.body.appendChild(iframe);

  try {
    const doc = iframe.contentDocument!;
    doc.open();
    doc.write(`<!doctype html><html><head><style>
      body {
        margin: 0;
        padding: 48px 56px;
        background: #ffffff;
        color: #111827;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        font-size: 14px;
        line-height: 1.6;
        width: 682px;
      }
      h1 { font-size: 24px; margin: 0 0 14px; color: #0f172a; }
      h2 { font-size: 18px; margin: 20px 0 10px; color: #1e293b; }
      h3 { font-size: 15px; margin: 16px 0 8px; color: #334155; }
      p { margin: 0 0 10px; }
      ul, ol { margin: 0 0 12px; padding-left: 22px; }
      code { background: #f1f5f9; padding: 2px 5px; border-radius: 4px; font-size: 12px; }
      pre { background: #f1f5f9; padding: 12px; border-radius: 6px; overflow-x: auto; }
      table { border-collapse: collapse; width: 100%; margin: 12px 0; }
      th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; }
      th { background: #f8fafc; font-weight: 600; }
      blockquote { border-left: 3px solid #6366f1; margin: 12px 0; padding-left: 12px; color: #475569; }
    </style></head><body>${htmlBody}</body></html>`);
    doc.close();

    await new Promise((r) => setTimeout(r, 80));

    onProgress?.(70, 'Rasterizing pages to PDF...');
    const contentHeight = Math.max(doc.body.scrollHeight, 100);
    iframe.style.height = `${contentHeight + 40}px`;

    const canvas = await html2canvas(doc.body, {
      scale: 2,
      backgroundColor: '#ffffff',
      useCORS: false,
    });

    const format = settings.officePageSize === 'letter' ? 'letter' : 'a4';
    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'pt',
      format,
    });

    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();
    const pxPerPt = canvas.width / pageW;
    const sliceHeightPx = Math.floor(pageH * pxPerPt);

    let offsetY = 0;
    let pageIdx = 0;
    while (offsetY < canvas.height) {
      const hPx = Math.min(sliceHeightPx, canvas.height - offsetY);
      const sliceCanvas = document.createElement('canvas');
      sliceCanvas.width = canvas.width;
      sliceCanvas.height = hPx;
      const ctx = sliceCanvas.getContext('2d')!;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
      ctx.drawImage(canvas, 0, offsetY, canvas.width, hPx, 0, 0, canvas.width, hPx);

      const imgData = sliceCanvas.toDataURL('image/jpeg', 0.94);
      if (pageIdx > 0) pdf.addPage(format, 'portrait');
      pdf.addImage(imgData, 'JPEG', 0, 0, pageW, hPx / pxPerPt);

      offsetY += hPx;
      pageIdx++;
    }

    const arrayBuf = pdf.output('arraybuffer');
    const outBytes = new Uint8Array(arrayBuf);
    const cleanName = (settings.officeSourceName || 'document').replace(/\.(docx|md|markdown|html|htm|txt)$/i, '');

    return {
      id: uid('out'),
      toolId: 'office-to-pdf',
      bytes: outBytes,
      filename: `${cleanName}.pdf`,
      mimeType: 'application/pdf',
      summary: `Converted ${settings.officeInputMode.toUpperCase()} document into ${pageIdx}-page PDF.`,
      outputBytesSize: outBytes.byteLength,
      isPdf: true,
    };
  } finally {
    iframe.remove();
  }
}
