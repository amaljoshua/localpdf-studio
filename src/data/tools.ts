import type { ToolCategory, ToolId, ToolMeta } from '../types/pdf';

export interface CategoryMeta {
  id: ToolCategory;
  label: string;
  shortLabel: string;
  accentText: string;
  accentBg: string;
  accentBorder: string;
  dotColor: string;
}

export const CATEGORIES: CategoryMeta[] = [
  {
    id: 'organize',
    label: 'Organize & Pages',
    shortLabel: 'Organize',
    accentText: 'text-sky-400',
    accentBg: 'bg-sky-500/12',
    accentBorder: 'border-sky-500/30',
    dotColor: 'bg-sky-400',
  },
  {
    id: 'optimize',
    label: 'Optimize & Prep',
    shortLabel: 'Optimize',
    accentText: 'text-emerald-400',
    accentBg: 'bg-emerald-500/12',
    accentBorder: 'border-emerald-500/30',
    dotColor: 'bg-emerald-400',
  },
  {
    id: 'edit',
    label: 'Edit & Markup',
    shortLabel: 'Edit & Sign',
    accentText: 'text-violet-400',
    accentBg: 'bg-violet-500/12',
    accentBorder: 'border-violet-500/30',
    dotColor: 'bg-violet-400',
  },
  {
    id: 'security',
    label: 'Security & Privacy',
    shortLabel: 'Security',
    accentText: 'text-amber-400',
    accentBg: 'bg-amber-500/12',
    accentBorder: 'border-amber-500/30',
    dotColor: 'bg-amber-400',
  },
  {
    id: 'convert',
    label: 'Convert & Extract',
    shortLabel: 'Convert',
    accentText: 'text-rose-400',
    accentBg: 'bg-rose-500/12',
    accentBorder: 'border-rose-500/30',
    dotColor: 'bg-rose-400',
  },
];

export const CATEGORY_MAP: Record<ToolCategory, CategoryMeta> = Object.fromEntries(
  CATEGORIES.map((c) => [c.id, c])
) as Record<ToolCategory, CategoryMeta>;

export const TOOLS: ToolMeta[] = [
  // 1. Organize & Pages
  {
    id: 'merge',
    name: 'Merge PDFs',
    shortDesc: 'Combine multiple PDFs & reorder pages',
    category: 'organize',
    accept: '.pdf,application/pdf',
    multiple: true,
    workspaceMode: 'grid',
  },
  {
    id: 'split',
    name: 'Split PDF',
    shortDesc: 'Split by ranges, intervals, or single pages',
    category: 'organize',
    accept: '.pdf,application/pdf',
    multiple: false,
    workspaceMode: 'grid',
  },
  {
    id: 'organize',
    name: 'Page Organizer',
    shortDesc: 'Reorder, delete, or insert blank pages',
    category: 'organize',
    accept: '.pdf,application/pdf',
    multiple: true,
    workspaceMode: 'grid',
  },
  {
    id: 'extract',
    name: 'Extract Pages',
    shortDesc: 'Pull selected pages into a new PDF',
    category: 'organize',
    accept: '.pdf,application/pdf',
    multiple: false,
    workspaceMode: 'grid',
  },
  {
    id: 'rotate-crop',
    name: 'Rotate & Crop',
    shortDesc: 'Rotate 90° steps and trim page margins',
    category: 'organize',
    accept: '.pdf,application/pdf',
    multiple: false,
    workspaceMode: 'canvas',
  },

  // 2. Optimize & Prep
  {
    id: 'compress',
    name: 'Compress PDF',
    shortDesc: 'Lossless or exact target KB compression',
    category: 'optimize',
    accept: '.pdf,application/pdf',
    multiple: false,
    workspaceMode: 'grid',
  },
  {
    id: 'images-to-pdf',
    name: 'Images to PDF',
    shortDesc: 'JPG, PNG, WebP to A4/Letter PDF',
    category: 'optimize',
    accept: 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp',
    multiple: true,
    workspaceMode: 'images',
  },
  {
    id: 'pdf-to-images',
    name: 'PDF to Images',
    shortDesc: 'Export pages as high-DPI PNG/JPG ZIP',
    category: 'optimize',
    accept: '.pdf,application/pdf',
    multiple: false,
    workspaceMode: 'grid',
  },
  {
    id: 'flatten',
    name: 'Flatten PDF',
    shortDesc: 'Bake forms & annotations into static layers',
    category: 'optimize',
    accept: '.pdf,application/pdf',
    multiple: false,
    workspaceMode: 'grid',
  },

  // 3. Edit & Markup
  {
    id: 'annotate',
    name: 'Edit PDF',
    shortDesc: 'Edit existing text, add text, insert images & draw',
    category: 'edit',
    accept: '.pdf,application/pdf',
    multiple: false,
    workspaceMode: 'canvas',
  },
  {
    id: 'sign',
    name: 'Fill & Sign',
    shortDesc: 'Draw, type, or upload signature onto PDF',
    category: 'edit',
    accept: '.pdf,application/pdf',
    multiple: false,
    workspaceMode: 'canvas',
  },
  {
    id: 'page-numbers',
    name: 'Page Numbers & Headers',
    shortDesc: 'Add Page X of Y, headers, and footers',
    category: 'edit',
    accept: '.pdf,application/pdf',
    multiple: false,
    workspaceMode: 'canvas',
  },
  {
    id: 'watermark',
    name: 'Watermark',
    shortDesc: 'Text or image stamp with rotation & tiling',
    category: 'edit',
    accept: '.pdf,application/pdf',
    multiple: false,
    workspaceMode: 'canvas',
  },

  // 4. Security & Privacy
  {
    id: 'protect',
    name: 'Protect PDF',
    shortDesc: 'Set open & owner passwords + permissions',
    category: 'security',
    accept: '.pdf,application/pdf',
    multiple: false,
    workspaceMode: 'grid',
  },
  {
    id: 'unlock',
    name: 'Unlock PDF',
    shortDesc: 'Decrypt PDF using your supplied password',
    category: 'security',
    accept: '.pdf,application/pdf',
    multiple: false,
    workspaceMode: 'grid',
  },
  {
    id: 'redact',
    name: 'Permanent Redact',
    shortDesc: 'Burn-in blackouts so text is unrecoverable',
    category: 'security',
    accept: '.pdf,application/pdf',
    multiple: false,
    workspaceMode: 'canvas',
  },
  {
    id: 'scrub-metadata',
    name: 'Scrub Metadata',
    shortDesc: 'Strip author, producer, dates & XMP tags',
    category: 'security',
    accept: '.pdf,application/pdf',
    multiple: false,
    workspaceMode: 'grid',
  },

  // 5. Convert & Extract
  {
    id: 'ocr',
    name: 'OCR Text Recognition',
    shortDesc: 'Make scanned PDFs searchable (Tesseract)',
    category: 'convert',
    accept: '.pdf,application/pdf',
    multiple: false,
    workspaceMode: 'text-result',
  },
  {
    id: 'pdf-to-text',
    name: 'PDF to Markdown / TXT',
    shortDesc: 'Clean structured text extraction for notes',
    category: 'convert',
    accept: '.pdf,application/pdf',
    multiple: false,
    workspaceMode: 'text-result',
  },
  {
    id: 'office-to-pdf',
    name: 'Office / HTML to PDF',
    shortDesc: 'DOCX, Markdown, or HTML to crisp PDF',
    category: 'convert',
    accept: '.docx,.md,.markdown,.html,.htm,.txt',
    multiple: false,
    workspaceMode: 'office',
  },
  {
    id: 'pdf-to-ppt',
    name: 'PDF to PPT',
    shortDesc: 'Convert PDF pages into an editable .pptx deck',
    category: 'convert',
    accept: '.pdf,application/pdf',
    multiple: false,
    workspaceMode: 'grid',
  },
  {
    id: 'ppt-to-pdf',
    name: 'PPT to PDF',
    shortDesc: 'Turn .pptx presentations into crisp, shareable PDFs',
    category: 'convert',
    accept: '.pptx,.ppt,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/vnd.ms-powerpoint',
    multiple: false,
    workspaceMode: 'ppt-preview',
  },
];

export const TOOL_MAP: Record<ToolId, ToolMeta> = Object.fromEntries(
  TOOLS.map((t) => [t.id, t])
) as Record<ToolId, ToolMeta>;
