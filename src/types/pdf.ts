export type ToolCategory = 'organize' | 'optimize' | 'edit' | 'security' | 'convert';

export type ToolId =
  | 'merge'
  | 'split'
  | 'organize'
  | 'extract'
  | 'rotate-crop'
  | 'compress'
  | 'images-to-pdf'
  | 'pdf-to-images'
  | 'flatten'
  | 'annotate'
  | 'sign'
  | 'page-numbers'
  | 'watermark'
  | 'protect'
  | 'unlock'
  | 'redact'
  | 'scrub-metadata'
  | 'ocr'
  | 'pdf-to-text'
  | 'office-to-pdf'
  | 'pdf-to-ppt'
  | 'ppt-to-pdf';

export interface ToolMeta {
  id: ToolId;
  name: string;
  shortDesc: string;
  category: ToolCategory;
  accept: string;
  multiple?: boolean;
  workspaceMode: 'grid' | 'canvas' | 'images' | 'office' | 'text-result' | 'ppt-preview';
}

export interface RenderedPptSlide {
  id: string;
  slideNumber: number;
  widthPt: number;
  heightPt: number;
  previewDataUrl: string;
  pngBytes: Uint8Array;
}

export interface CropMargins {
  top: number; // 0..0.45 fraction
  right: number;
  bottom: number;
  left: number;
}

export interface LoadedPdfFile {
  id: string;
  name: string;
  bytes: Uint8Array;
  size: number;
  pageCount: number;
  isEncrypted?: boolean;
  metadata?: PdfMetadataInfo;
}

export interface PdfMetadataInfo {
  title?: string;
  author?: string;
  subject?: string;
  keywords?: string;
  creator?: string;
  producer?: string;
  creationDate?: string;
  modificationDate?: string;
  hasXmpMetadata?: boolean;
}

export interface PageItem {
  id: string;
  sourceFileId: string;
  sourcePageIndex: number; // 0-based; -1 for blank pages
  rotation: number; // 0 | 90 | 180 | 270
  deleted: boolean;
  isBlank?: boolean;
  width: number; // PDF points
  height: number; // PDF points
  crop?: CropMargins;
  thumbnailUrl?: string;
}

export interface LoadedImageFile {
  id: string;
  name: string;
  mimeType: string;
  bytes: Uint8Array;
  dataUrl: string;
  width: number;
  height: number;
  size: number;
}

export type PdfFontFamily = 'sans' | 'serif' | 'mono';

export type AnnotateSubTool =
  | 'edit-text'
  | 'select'
  | 'text'
  | 'whiteout'
  | 'image'
  | 'freehand'
  | 'highlight'
  | 'rect'
  | 'ellipse'
  | 'line'
  | 'arrow';

export interface ExtractedTextBlock {
  id: string;
  originalText: string;
  text: string;
  origX: number; // 0..1 screen-space
  origY: number;
  origW: number;
  origH: number;
  x: number;
  y: number;
  w: number;
  h: number;
  fontSize: number; // PDF pt
  fontFamily: PdfFontFamily;
  bold: boolean;
  italic: boolean;
  color: string; // hex
  bgColor: string; // hex sampled from surrounding page background
  modified: boolean;
  deleted: boolean;
}

export type PageOverlay =
  | {
      id: string;
      kind: 'text';
      x: number; // 0..1
      y: number; // 0..1
      w?: number;
      h?: number;
      text: string;
      fontSize: number;
      fontFamily?: PdfFontFamily;
      bold?: boolean;
      italic?: boolean;
      color: string;
      bgColor?: string; // 'transparent' or hex
      opacity?: number;
    }
  | {
      id: string;
      kind: 'whiteout';
      x: number;
      y: number;
      w: number;
      h: number;
      color: string;
      opacity?: number;
    }
  | {
      id: string;
      kind: 'highlight';
      x: number;
      y: number;
      w: number;
      h: number;
      color: string;
      opacity: number;
    }
  | {
      id: string;
      kind: 'rect' | 'ellipse';
      x: number;
      y: number;
      w: number;
      h: number;
      color: string;
      strokeWidth: number;
      opacity?: number;
    }
  | {
      id: string;
      kind: 'line' | 'arrow';
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      color: string;
      strokeWidth: number;
      opacity?: number;
    }
  | {
      id: string;
      kind: 'freehand';
      points: Array<{ x: number; y: number }>;
      color: string;
      strokeWidth: number;
      opacity?: number;
    }
  | {
      id: string;
      kind: 'image' | 'signature';
      x: number;
      y: number;
      w: number;
      h: number;
      dataUrl: string; // PNG/JPG/WebP data URL
      opacity?: number;
    }
  | {
      id: string;
      kind: 'redaction';
      x: number;
      y: number;
      w: number;
      h: number;
    };

export interface ProcessedOutput {
  id: string;
  toolId: ToolId;
  bytes?: Uint8Array;
  blob?: Blob;
  textContent?: string;
  filename: string;
  mimeType: string;
  summary: string;
  originalBytesSize?: number;
  outputBytesSize: number;
  isPdf: boolean;
  isZip?: boolean;
  isText?: boolean;
}

export interface ToolSettings {
  // Split & Extract
  splitMode: 'ranges' | 'every-n' | 'all-single';
  splitRanges: string;
  splitEveryN: number;
  extractRanges: string;

  // Rotate & Crop
  cropScope: 'active' | 'all';
  cropMargins: CropMargins;

  // Compress
  compressMode: 'lossless' | 'target-kb';
  compressPreset: 'high' | 'balanced' | 'compact';
  targetKb: number;

  // Images to PDF
  imgPageSize: 'a4' | 'letter' | 'fit';
  imgOrientation: 'auto' | 'portrait' | 'landscape';
  imgMarginPt: number;

  // PDF to Images
  exportImageFormat: 'png' | 'jpeg';
  exportImageDpiScale: number; // 1 | 1.5 | 2

  // Flatten
  flattenForms: boolean;
  flattenRasterizeFallback: boolean;

  // Edit PDF (Annotate, Edit Text, Insert Image, Whiteout)
  annotateSubTool: AnnotateSubTool;
  annotateColor: string;
  annotateBgColor: string;
  annotateStrokeWidth: number;
  annotateOpacity: number;
  annotateFontSize: number;
  annotateFontFamily: PdfFontFamily;
  annotateBold: boolean;
  annotateItalic: boolean;
  annotateTextDraft: string;
  whiteoutColor: string;
  pendingImageDataUrl: string | null;

  // Sign
  signatureDataUrl: string | null;
  signaturePlacementSize: number; // fraction width 0.15..0.5

  // Page Numbers & Headers
  pnPosition:
    | 'bottom-center'
    | 'bottom-right'
    | 'bottom-left'
    | 'top-center'
    | 'top-right'
    | 'top-left';
  pnFormat: 'page-x-of-y' | 'page-x' | 'x-slash-y' | 'x';
  pnStartNumber: number;
  pnFontSize: number;
  pnHeaderText: string;
  pnFooterText: string;

  // Watermark
  wmType: 'text' | 'image';
  wmText: string;
  wmColor: string;
  wmFontSize: number;
  wmOpacity: number; // 0.05..0.9
  wmRotation: number; // -90..90
  wmTiled: boolean;
  wmImageDataUrl: string | null;

  // Protect & Unlock
  userPassword: string;
  ownerPassword: string;
  allowPrinting: boolean;
  allowCopying: boolean;
  allowModifying: boolean;
  unlockPassword: string;

  // Redact
  redactDpiScale: number; // 1.5 | 2

  // OCR
  ocrLanguage: string;
  ocrPagesScope: 'all' | 'active';

  // PDF to Markdown / TXT
  extractTextFormat: 'markdown' | 'txt';
  includePageBreaks: boolean;

  // Office / HTML to PDF
  officeInputMode: 'file' | 'markdown' | 'html';
  officeSourceName: string;
  officeHtmlContent: string;
  officeMarkdownContent: string;
  officePageSize: 'a4' | 'letter';

  // PDF to PPT & PPT to PDF
  pdfToPptMode: 'visual' | 'editable';
  pdfToPptDpiScale: number; // 2 | 2.5 | 3
  pptPdfQuality: 'high' | 'compact';
}
