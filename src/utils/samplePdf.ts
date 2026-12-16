import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

/**
 * Creates a clean 3-page sample PDF 100% locally in memory so users can test
 * all 20 tools immediately without uploading personal files.
 */
export async function createSamplePdfBytes(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle('LocalPDF Studio — Sample Document');
  doc.setAuthor('LocalPDF Studio');
  doc.setSubject('Privacy-First Client-Side PDF Testing');
  doc.setKeywords(['local', 'pdf', 'privacy', 'offline']);
  doc.setCreator('LocalPDF Studio');
  doc.setProducer('pdf-lib');

  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);

  const pagesContent = [
    {
      heading: 'LocalPDF Studio — Executive Summary',
      subtitle: 'Page 1 • 100% Client-Side PDF Workstation',
      bullets: [
        'All 20 PDF tools execute strictly inside your browser memory.',
        'Zero files are ever transmitted to external servers.',
        'Try Organize, Compress to Target KB, Sign, Redact, or Export.',
        'Chain outputs directly into the next tool with one click.',
      ],
    },
    {
      heading: 'Confidentiality & Redaction Test Sheet',
      subtitle: 'Page 2 • Try Permanent Redact or Scrub Metadata',
      bullets: [
        'Account Reference: ACCT-9942-PRIVATE-TOKEN',
        'Internal Contact: security-audit@example.local',
        'Use Permanent Redact to burn blackouts into rasterized pages.',
        'Exported redacted text cannot be copied or searched underneath.',
      ],
    },
    {
      heading: 'Formatting, Watermarks & Compression',
      subtitle: 'Page 3 • Page Numbers, Watermarks & Target KB',
      bullets: [
        'Add Page X of Y headers/footers in any corner.',
        'Apply tiled or centered diagonal watermarks with custom opacity.',
        'Compress down to an exact KB ceiling for strict portal uploads.',
        'Convert pages to high-DPI PNG/JPG archives or Markdown notes.',
      ],
    },
  ];

  for (const [idx, section] of pagesContent.entries()) {
    const page = doc.addPage([595.28, 841.89]); // A4
    const { width, height } = page.getSize();

    // Accent header band
    page.drawRectangle({
      x: 48,
      y: height - 110,
      width: width - 96,
      height: 58,
      color: rgb(0.09, 0.13, 0.24),
    });

    page.drawText(section.heading, {
      x: 64,
      y: height - 80,
      size: 17,
      font: fontBold,
      color: rgb(0.95, 0.97, 1),
    });

    page.drawText(section.subtitle, {
      x: 64,
      y: height - 100,
      size: 10,
      font: fontRegular,
      color: rgb(0.62, 0.72, 0.96),
    });

    let cursorY = height - 165;
    for (const bullet of section.bullets) {
      page.drawCircle({
        x: 60,
        y: cursorY + 4,
        size: 3.5,
        color: rgb(0.39, 0.4, 0.95),
      });
      page.drawText(bullet, {
        x: 74,
        y: cursorY,
        size: 12,
        font: fontRegular,
        color: rgb(0.15, 0.19, 0.28),
      });
      cursorY -= 32;
    }

    // Visual chart box to make compression & image export meaningful
    page.drawRectangle({
      x: 56,
      y: 260,
      width: width - 112,
      height: 180,
      color: rgb(0.95, 0.97, 1),
      borderColor: rgb(0.79, 0.84, 0.95),
      borderWidth: 1.5,
    });

    const barHeights = [60, 110, 85, 135, 95];
    barHeights.forEach((h, barIdx) => {
      page.drawRectangle({
        x: 92 + barIdx * 82,
        y: 285,
        width: 44,
        height: h,
        color: rgb(0.31 + barIdx * 0.08, 0.42, 0.92),
      });
    });

    page.drawText(`Sample Chart Block — Section ${idx + 1}`, {
      x: 74,
      y: 416,
      size: 11,
      font: fontBold,
      color: rgb(0.2, 0.25, 0.35),
    });

    page.drawText('Signature Area: ____________________________', {
      x: 56,
      y: 120,
      size: 12,
      font: fontRegular,
      color: rgb(0.3, 0.35, 0.45),
    });
  }

  return doc.save();
}
