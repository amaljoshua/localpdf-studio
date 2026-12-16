# LocalPDF Studio

**All-in-One Client-Side PDF Workstation** — 20 PDF tools running **100% locally in your browser** with zero server uploads, zero logins, and offline PWA support.

## Features (All 20 Tools)

1. **Organize & Pages**
   - **Merge PDFs** — Combine multiple PDFs and reorder pages via drag-and-drop
   - **Split PDF** — Split by ranges, every N pages, or single-page ZIP export
   - **Page Organizer** — Reorder, rotate, delete, or insert blank pages
   - **Extract Pages** — Pull selected pages or ranges into a new PDF
   - **Rotate & Crop** — Rotate pages and trim margins with visual preview
2. **Optimize & Prep**
   - **Compress PDF** — Lossless structural optimization + **Exact Target KB** binary search
   - **Images to PDF** — Convert JPG, PNG, WebP to A4, Letter, or Fit PDF
   - **PDF to Images** — Export pages as high-DPI PNG or JPG ZIP archives
   - **Flatten PDF** — Flatten AcroForm fields or bake static layers
3. **Edit & Markup**
   - **Annotate & Draw** — Text boxes, highlights, rectangles, circles, arrows, freehand
   - **Fill & Sign** — Draw, type, or upload transparent signature stamps
   - **Page Numbers & Headers** — Custom position, `Page X of Y`, headers, footers
   - **Watermark** — Text or image overlays with opacity, angle, and tiling
4. **Security & Privacy**
   - **Protect PDF** — RC4 128-bit user/owner passwords & permissions
   - **Unlock PDF** — Decrypt password-protected PDFs locally
   - **Permanent Redact** — Burn-in opaque blackouts on rasterized pages
   - **Scrub Metadata** — Strip Title, Author, Creator, Producer, dates & XMP streams
5. **Convert & Extract**
   - **OCR Text Recognition** — Lazy-loaded Tesseract.js WASM searchable PDF & text
   - **PDF to Markdown / TXT** — Structured text extraction
   - **Office / HTML to PDF** — Client-side `.docx`, Markdown, and HTML to PDF

## Local Development

```bash
npm install
npm run dev
```

## Build & Test

```bash
npm run typecheck
npm test
npm run build
```
