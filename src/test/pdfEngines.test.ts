import { describe, expect, it } from 'vitest';
import { PDFDocument, PDFName } from 'pdf-lib';
import { TOOLS, CATEGORIES } from '../data/tools';
import { parsePageRanges, parseSplitGroups } from '../utils/format';
import { createSamplePdfBytes } from '../utils/samplePdf';
import {
  computeVisualCropBox,
  runExtractPages,
  runMergeOrOrganize,
  runSplitPdf,
} from '../engines/organizeEngine';
import { runApplyOverlays, runPageNumbers, runWatermark } from '../engines/editEngine';
import { parsePptxToSlides, runPptToPdf } from '../engines/pptEngine';
import { runProtectPdf, runScrubMetadata } from '../engines/securityEngine';
import type {
  ExtractedTextBlock,
  LoadedPdfFile,
  PageItem,
  PageOverlay,
  ToolSettings,
} from '../types/pdf';

const BASE_SETTINGS: ToolSettings = {
  splitMode: 'every-n',
  splitRanges: '1-2, 3',
  splitEveryN: 1,
  extractRanges: '1, 3',
  cropScope: 'active',
  cropMargins: { top: 0, right: 0, bottom: 0, left: 0 },
  compressMode: 'lossless',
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
  annotateFontSize: 16,
  annotateFontFamily: 'sans',
  annotateBold: false,
  annotateItalic: false,
  annotateTextDraft: 'Note',
  whiteoutColor: '#ffffff',
  pendingImageDataUrl: null,
  signatureDataUrl: null,
  signaturePlacementSize: 0.28,
  pnPosition: 'bottom-center',
  pnFormat: 'page-x-of-y',
  pnStartNumber: 1,
  pnFontSize: 10,
  pnHeaderText: 'Header',
  pnFooterText: 'Footer',
  wmType: 'text',
  wmText: 'CONFIDENTIAL',
  wmColor: '#6366f1',
  wmFontSize: 40,
  wmOpacity: 0.25,
  wmRotation: -35,
  wmTiled: false,
  wmImageDataUrl: null,
  userPassword: 'secret',
  ownerPassword: 'owner',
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
  officeSourceName: 'doc.md',
  officeHtmlContent: '',
  officeMarkdownContent: '',
  officePageSize: 'a4',
  pdfToPptMode: 'visual',
  pdfToPptDpiScale: 2,
  pptPdfQuality: 'high',
};

async function makeFixture(): Promise<{ file: LoadedPdfFile; pages: PageItem[] }> {
  const bytes = await createSamplePdfBytes();
  const doc = await PDFDocument.load(bytes);
  const file: LoadedPdfFile = {
    id: 'f1',
    name: 'sample.pdf',
    bytes,
    size: bytes.byteLength,
    pageCount: doc.getPageCount(),
  };
  const pages: PageItem[] = doc.getPages().map((p, idx) => ({
    id: `p${idx + 1}`,
    sourceFileId: 'f1',
    sourcePageIndex: idx,
    rotation: 0,
    deleted: false,
    width: p.getWidth(),
    height: p.getHeight(),
  }));
  return { file, pages };
}

describe('Tool catalog & helpers', () => {
  it('registers all 22 unique tools across 5 categories', () => {
    expect(CATEGORIES).toHaveLength(5);
    expect(TOOLS).toHaveLength(22);
    const ids = new Set(TOOLS.map((t) => t.id));
    expect(ids.size).toBe(22);
  });

  it('parses page ranges and split groups accurately', () => {
    expect(parsePageRanges('1-3, 5, 2', 6)).toEqual([0, 1, 2, 4]);
    expect(parsePageRanges('4-2', 6)).toEqual([3, 2, 1]);
    expect(parseSplitGroups('1-2, 3', 3)).toEqual([[0, 1], [2]]);
    expect(parseSplitGroups('1-2; 3-4', 5)).toEqual([[0, 1], [2, 3]]);
  });

  it('maps visual crop margins cleanly across rotations', () => {
    const mb = { x: 0, y: 0, width: 600, height: 800 };
    expect(computeVisualCropBox(mb, 0, { top: 0.1, right: 0, bottom: 0, left: 0 })).toEqual({
      x: 0,
      y: 0,
      width: 600,
      height: 720,
    });
    expect(computeVisualCropBox(mb, 90, { top: 0.1, right: 0, bottom: 0, left: 0 })).toEqual({
      x: 60,
      y: 0,
      width: 540,
      height: 800,
    });
  });
});

describe('PDF processing engines', () => {
  it('organizes, rotates, inserts blank, and crops pages', async () => {
    const { file, pages } = await makeFixture();
    const edited: PageItem[] = [
      pages[2],
      {
        id: 'blank-1',
        sourceFileId: '',
        sourcePageIndex: -1,
        rotation: 0,
        deleted: false,
        isBlank: true,
        width: 595,
        height: 842,
      },
      { ...pages[0], rotation: 90, crop: { top: 0.1, right: 0.1, bottom: 0, left: 0 } },
    ];

    const res = await runMergeOrOrganize('organize', [file], edited);
    expect(res.isPdf).toBe(true);
    const outDoc = await PDFDocument.load(res.bytes!);
    expect(outDoc.getPageCount()).toBe(3);
    expect(outDoc.getPage(2).getRotation().angle).toBe(90);
    expect(outDoc.getPage(2).getCropBox().width).toBeLessThan(pages[0].width);
  });

  it('extracts pages and splits PDF into ZIP parts', async () => {
    const { file, pages } = await makeFixture();
    const extracted = await runExtractPages([file], pages, [], BASE_SETTINGS);
    const extractedDoc = await PDFDocument.load(extracted.bytes!);
    expect(extractedDoc.getPageCount()).toBe(2);

    const split = await runSplitPdf([file], pages, { ...BASE_SETTINGS, splitMode: 'all-single' });
    expect(split.isZip).toBe(true);
    expect(split.outputBytesSize).toBeGreaterThan(0);
  });

  it('applies annotations, page numbers, and watermarks', async () => {
    const { file, pages } = await makeFixture();
    const overlays: Record<string, PageOverlay[]> = {
      [pages[0].id]: [
        {
          id: 'o1',
          kind: 'text',
          x: 0.1,
          y: 0.2,
          text: 'Approved',
          fontSize: 14,
          fontFamily: 'serif',
          bold: true,
          italic: true,
          bgColor: '#fef9c3',
          color: '#ef4444',
        },
        { id: 'o2', kind: 'highlight', x: 0.1, y: 0.3, w: 0.4, h: 0.05, color: '#facc15', opacity: 0.35 },
        { id: 'o3', kind: 'rect', x: 0.2, y: 0.4, w: 0.2, h: 0.1, color: '#3b82f6', strokeWidth: 2 },
        { id: 'o4', kind: 'whiteout', x: 0.5, y: 0.5, w: 0.2, h: 0.06, color: '#ffffff' },
        { id: 'o5', kind: 'line', x1: 0.1, y1: 0.6, x2: 0.4, y2: 0.6, color: '#10b981', strokeWidth: 2 },
      ],
    };

    const editedBlocks: Record<string, ExtractedTextBlock[]> = {
      [pages[0].id]: [
        {
          id: 'tb1',
          originalText: 'Old Headline',
          text: 'Updated Headline',
          origX: 0.1,
          origY: 0.1,
          origW: 0.4,
          origH: 0.04,
          x: 0.1,
          y: 0.1,
          w: 0.45,
          h: 0.04,
          fontSize: 16,
          fontFamily: 'sans',
          bold: true,
          italic: false,
          color: '#111827',
          bgColor: '#ffffff',
          modified: true,
          deleted: false,
        },
        {
          id: 'tb2',
          originalText: 'Removed Line',
          text: 'Removed Line',
          origX: 0.1,
          origY: 0.16,
          origW: 0.3,
          origH: 0.03,
          x: 0.1,
          y: 0.16,
          w: 0.3,
          h: 0.03,
          fontSize: 12,
          fontFamily: 'mono',
          bold: false,
          italic: false,
          color: '#111827',
          bgColor: '#ffffff',
          modified: true,
          deleted: true,
        },
      ],
    };

    const annotated = await runApplyOverlays(
      'annotate',
      [file],
      pages,
      overlays,
      undefined,
      editedBlocks
    );
    expect(annotated.isPdf).toBe(true);
    expect(annotated.bytes!.byteLength).toBeGreaterThan(0);
    expect(annotated.summary).toContain('7 edit elements');

    const numbered = await runPageNumbers([file], pages, BASE_SETTINGS);
    expect((await PDFDocument.load(numbered.bytes!)).getPageCount()).toBe(3);

    const watermarked = await runWatermark([file], pages, { ...BASE_SETTINGS, wmTiled: true });
    expect((await PDFDocument.load(watermarked.bytes!)).getPageCount()).toBe(3);
  });

  it('encrypts PDF with password and scrubs metadata tags', async () => {
    const { file, pages } = await makeFixture();

    const scrubbed = await runScrubMetadata([file], pages);
    const scrubbedDoc = await PDFDocument.load(scrubbed.bytes!, { updateMetadata: false });
    expect(scrubbedDoc.getTitle() || '').toBe('');
    expect(scrubbedDoc.getAuthor() || '').toBe('');
    expect(scrubbedDoc.catalog.has(PDFName.of('Metadata'))).toBe(false);

    const protectedOut = await runProtectPdf([file], pages, BASE_SETTINGS);
    await expect(PDFDocument.load(protectedOut.bytes!)).rejects.toThrow();
  });

  it('rejects legacy .ppt cleanly and builds multi-page PDF from rendered slides', async () => {
    await expect(parsePptxToSlides('deck.ppt', new Uint8Array([1, 2, 3]))).rejects.toThrow(
      /Legacy binary \.ppt/
    );

    // 1x1 valid PNG bytes
    const pngBase64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const bin = atob(pngBase64);
    const pngBytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) pngBytes[i] = bin.charCodeAt(i);

    const out = await runPptToPdf(
      [
        {
          id: 's1',
          slideNumber: 1,
          widthPt: 960,
          heightPt: 540,
          previewDataUrl: `data:image/png;base64,${pngBase64}`,
          pngBytes,
        },
        {
          id: 's2',
          slideNumber: 2,
          widthPt: 960,
          heightPt: 540,
          previewDataUrl: `data:image/png;base64,${pngBase64}`,
          pngBytes,
        },
      ],
      'deck.pptx',
      BASE_SETTINGS
    );
    expect(out.isPdf).toBe(true);
    expect(out.filename).toBe('deck.pdf');
    const outDoc = await PDFDocument.load(out.bytes!);
    expect(outDoc.getPageCount()).toBe(2);
  });
});
