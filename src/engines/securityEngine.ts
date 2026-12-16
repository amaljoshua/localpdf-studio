import { PDFDocument, PDFName, StandardFonts, rgb } from 'pdf-lib';
import { encryptPDF } from '@pdfsmaller/pdf-encrypt-lite';
import type { LoadedPdfFile, PageItem, ProcessedOutput, ToolSettings } from '../types/pdf';
import { stripPdfExt, uid } from '../utils/format';
import { pdfjsLib, renderPageToCanvas } from '../utils/pdfjs';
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

export async function runProtectPdf(
  files: LoadedPdfFile[],
  pages: PageItem[],
  settings: ToolSettings,
  onProgress?: (pct: number, msg: string) => void
): Promise<ProcessedOutput> {
  if (!settings.userPassword && !settings.ownerPassword) {
    throw new Error('Enter a document open password or owner permissions password.');
  }

  onProgress?.(30, 'Preparing document...');
  const workingBytes = await assembleWorkingPdf(files, pages);

  onProgress?.(70, 'Encrypting with RC4 128-bit security...');
  const encryptedBytes = await encryptPDF(workingBytes, settings.userPassword, {
    ownerPassword: settings.ownerPassword || settings.userPassword,
    allowPrinting: settings.allowPrinting,
    allowCopying: settings.allowCopying,
    allowModifying: settings.allowModifying,
    allowAnnotating: settings.allowModifying,
    allowFillingForms: true,
    allowExtraction: settings.allowCopying,
    allowAssembly: settings.allowModifying,
    allowHighQualityPrint: settings.allowPrinting,
  });

  const baseName = files[0] ? stripPdfExt(files[0].name) : 'document';
  return {
    id: uid('out'),
    toolId: 'protect',
    bytes: encryptedBytes,
    filename: `${baseName}-protected.pdf`,
    mimeType: 'application/pdf',
    summary: settings.userPassword
      ? 'Encrypted with open password & RC4 128-bit permissions.'
      : 'Applied owner permissions lock (RC4 128-bit).',
    originalBytesSize: files[0]?.size,
    outputBytesSize: encryptedBytes.byteLength,
    isPdf: true,
  };
}

export async function runUnlockPdf(
  files: LoadedPdfFile[],
  settings: ToolSettings,
  onProgress?: (pct: number, msg: string) => void
): Promise<ProcessedOutput> {
  const file = files[0];
  if (!file) throw new Error('Load an encrypted PDF first.');

  onProgress?.(15, 'Decrypting PDF in memory...');
  const loadingTask = pdfjsLib.getDocument({
    data: file.bytes.slice(),
    password: settings.unlockPassword,
    useSystemFonts: true,
  });

  let pdf;
  try {
    pdf = await loadingTask.promise;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Incorrect password or unreadable PDF.';
    throw new Error(msg.includes('password') || msg.includes('Password') ? 'Incorrect PDF password.' : msg);
  }

  try {
    const outDoc = await PDFDocument.create();
    const font = await outDoc.embedFont(StandardFonts.Helvetica);

    for (let i = 1; i <= pdf.numPages; i++) {
      onProgress?.(
        15 + Math.round((i / pdf.numPages) * 75),
        `Decrypting & rebuilding page ${i} of ${pdf.numPages}...`
      );
      const page = await pdf.getPage(i);
      const viewport = page.getViewport({ scale: 1 });
      const canvas = await renderPageToCanvas(file.bytes, i - 1, 2, 0, settings.unlockPassword);
      const jpgBytes = await canvasToJpegBytes(canvas, 0.93);
      const embedded = await outDoc.embedJpg(jpgBytes);

      const newPage = outDoc.addPage([viewport.width, viewport.height]);
      newPage.drawImage(embedded, {
        x: 0,
        y: 0,
        width: viewport.width,
        height: viewport.height,
      });

      // Preserve invisible searchable text layer
      const textContent = await page.getTextContent();
      for (const item of textContent.items) {
        if (!('str' in item) || !item.str.trim()) continue;
        const t = item.transform as number[];
        const x = t[4] ?? 0;
        const y = t[5] ?? 0;
        const size = Math.max(4, Math.min(72, Math.abs(t[0] || t[3] || 10)));
        try {
          newPage.drawText(item.str, {
            x,
            y,
            size,
            font,
            color: rgb(0, 0, 0),
            opacity: 0,
          });
        } catch {
          // Skip characters outside WinAnsi font encoding
        }
      }
    }

    onProgress?.(95, 'Saving unlocked PDF...');
    const outBytes = await outDoc.save({ useObjectStreams: true });
    const baseName = stripPdfExt(file.name);

    return {
      id: uid('out'),
      toolId: 'unlock',
      bytes: outBytes,
      filename: `${baseName}-unlocked.pdf`,
      mimeType: 'application/pdf',
      summary: `Decrypted ${pdf.numPages} page${pdf.numPages === 1 ? '' : 's'} into an unlocked searchable PDF.`,
      originalBytesSize: file.size,
      outputBytesSize: outBytes.byteLength,
      isPdf: true,
    };
  } finally {
    await pdf.destroy();
  }
}

export async function runScrubMetadata(
  files: LoadedPdfFile[],
  pages: PageItem[],
  onProgress?: (pct: number, msg: string) => void
): Promise<ProcessedOutput> {
  onProgress?.(25, 'Rebuilding clean document structure...');
  const workingBytes = await assembleWorkingPdf(files, pages);
  const srcDoc = await PDFDocument.load(workingBytes, { updateMetadata: false });
  const cleanDoc = await PDFDocument.create();

  const copied = await cleanDoc.copyPages(srcDoc, srcDoc.getPageIndices());
  for (const page of copied) {
    cleanDoc.addPage(page);
  }

  onProgress?.(70, 'Stripping Info dictionary & XMP metadata tags...');
  cleanDoc.setTitle('');
  cleanDoc.setAuthor('');
  cleanDoc.setSubject('');
  cleanDoc.setKeywords([]);
  cleanDoc.setCreator('');
  cleanDoc.setProducer('');
  cleanDoc.catalog.delete(PDFName.of('Metadata'));

  const outBytes = await cleanDoc.save({ useObjectStreams: true, updateFieldAppearances: false });
  const baseName = files[0] ? stripPdfExt(files[0].name) : 'document';

  return {
    id: uid('out'),
    toolId: 'scrub-metadata',
    bytes: outBytes,
    filename: `${baseName}-scrubbed.pdf`,
    mimeType: 'application/pdf',
    summary: 'Stripped Title, Author, Subject, Keywords, Creator, Producer, dates & XMP streams.',
    originalBytesSize: files[0]?.size,
    outputBytesSize: outBytes.byteLength,
    isPdf: true,
  };
}
