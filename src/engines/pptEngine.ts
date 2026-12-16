import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';
import type {
  LoadedPdfFile,
  PageItem,
  ProcessedOutput,
  RenderedPptSlide,
  ToolSettings,
} from '../types/pdf';
import { stripPdfExt, uid } from '../utils/format';
import {
  extractEditableTextBlocks,
  renderPageToCanvas,
  sampleBlockColorsFromCanvas,
} from '../utils/pdfjs';
import { assembleWorkingPdf } from './organizeEngine';

const EMU_PER_PT = 12700;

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

/**
 * Converts loaded PDF pages into a downloadable .pptx presentation completely in browser.
 * Supports Visual Slide Mode (high-DPI exact layout) and Editable Text Mode (native text boxes + background visuals).
 */
export async function runPdfToPpt(
  files: LoadedPdfFile[],
  pages: PageItem[],
  settings: ToolSettings,
  onProgress?: (pct: number, msg: string) => void
): Promise<ProcessedOutput> {
  const activePages = pages.filter((p) => !p.deleted);
  if (activePages.length === 0) {
    throw new Error('Load a PDF first before converting to PowerPoint.');
  }

  onProgress?.(10, 'Preparing PDF pages...');
  const workingBytes = await assembleWorkingPdf(files, pages);

  const { default: PptxGenJS } = await import('pptxgenjs');
  const pptx = new PptxGenJS();

  const firstW = (activePages[0].width || 720) / 72;
  const firstH = (activePages[0].height || 540) / 72;
  pptx.defineLayout({ name: 'PDF_MATCH', width: firstW, height: firstH });
  pptx.layout = 'PDF_MATCH';
  pptx.author = 'PDF Tools Grid';

  const dpiScale = settings.pdfToPptDpiScale || 2;
  const mode = settings.pdfToPptMode || 'visual';

  for (let i = 0; i < activePages.length; i++) {
    onProgress?.(
      15 + Math.round(((i + 1) / activePages.length) * 75),
      mode === 'editable'
        ? `Extracting slide ${i + 1} of ${activePages.length} (editable text)...`
        : `Rendering slide ${i + 1} of ${activePages.length} (${dpiScale}x DPI)...`
    );

    const canvas = await renderPageToCanvas(workingBytes, i, dpiScale);
    const slide = pptx.addSlide();

    // Aspect-fit inside presentation layout if mixed-size pages exist
    const pageAspect = canvas.width / Math.max(1, canvas.height);
    const layoutAspect = firstW / Math.max(0.01, firstH);
    let drawW = firstW;
    let drawH = firstH;
    let offsetX = 0;
    let offsetY = 0;

    if (Math.abs(pageAspect - layoutAspect) > 0.02) {
      if (pageAspect > layoutAspect) {
        drawH = firstW / pageAspect;
        offsetY = (firstH - drawH) / 2;
      } else {
        drawW = firstH * pageAspect;
        offsetX = (firstW - drawW) / 2;
      }
    }

    if (mode === 'editable') {
      const blocks = await extractEditableTextBlocks(workingBytes, i, 0);
      const sampledBlocks = blocks.map((b) => {
        const { bgColor, color } = sampleBlockColorsFromCanvas(canvas, b);
        return { ...b, bgColor, color };
      });

      // Mask original raster text on the background image so text is editable without double ghosting
      const ctx = canvas.getContext('2d');
      if (ctx) {
        for (const b of sampledBlocks) {
          ctx.fillStyle = b.bgColor || '#ffffff';
          const pad = 2;
          ctx.fillRect(
            Math.max(0, Math.floor(b.origX * canvas.width) - pad),
            Math.max(0, Math.floor(b.origY * canvas.height) - pad),
            Math.ceil(b.origW * canvas.width) + pad * 2,
            Math.ceil(b.origH * canvas.height) + pad * 2
          );
        }
      }

      const bgDataUrl = canvas.toDataURL('image/png');
      slide.addImage({ data: bgDataUrl, x: offsetX, y: offsetY, w: drawW, h: drawH });

      for (const b of sampledBlocks) {
        const fontFace =
          b.fontFamily === 'serif'
            ? 'Times New Roman'
            : b.fontFamily === 'mono'
            ? 'Courier New'
            : 'Arial';
        slide.addText(b.text, {
          x: offsetX + b.x * drawW,
          y: offsetY + b.y * drawH,
          w: Math.max(0.45, b.w * drawW + 0.15),
          h: Math.max(0.2, b.h * drawH + 0.06),
          fontSize: Math.max(6, Math.min(72, Math.round(b.fontSize))),
          fontFace,
          bold: b.bold,
          italic: b.italic,
          color: (b.color || '#111827').replace('#', ''),
          margin: 0,
          valign: 'top',
        });
      }
    } else {
      const dataUrl = canvas.toDataURL('image/png');
      slide.addImage({ data: dataUrl, x: offsetX, y: offsetY, w: drawW, h: drawH });
    }
  }

  onProgress?.(94, 'Packaging .pptx presentation...');
  const blob = (await pptx.write({ outputType: 'blob' })) as Blob;
  const baseName = files[0] ? stripPdfExt(files[0].name) : 'presentation';

  return {
    id: uid('out'),
    toolId: 'pdf-to-ppt',
    blob,
    filename: `${baseName}.pptx`,
    mimeType:
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    summary: `Converted ${activePages.length} PDF page${activePages.length === 1 ? '' : 's'} into ${mode === 'editable' ? 'editable ' : ''}.pptx deck.`,
    originalBytesSize: files.reduce((a, f) => a + f.size, 0),
    outputBytesSize: blob.size,
    isPdf: false,
  };
}

// ============================================================================
// Client-Side PPTX Parser & High-DPI Canvas Renderer -> PDF
// ============================================================================

function childByLocalName(parent: Element | null | undefined, name: string): Element | null {
  if (!parent) return null;
  for (let i = 0; i < parent.children.length; i++) {
    if (parent.children[i].localName === name) return parent.children[i];
  }
  return null;
}

function childrenByLocalName(parent: Element | null | undefined, name: string): Element[] {
  if (!parent) return [];
  const res: Element[] = [];
  for (let i = 0; i < parent.children.length; i++) {
    if (parent.children[i].localName === name) res.push(parent.children[i]);
  }
  return res;
}

function firstDescendantByLocalName(root: Element | Document, name: string): Element | null {
  const all = root.getElementsByTagName('*');
  for (let i = 0; i < all.length; i++) {
    if (all[i].localName === name) return all[i];
  }
  return null;
}

function normalizeZipPath(baseDir: string, target: string): string {
  if (target.startsWith('/')) return target.slice(1);
  const parts = (baseDir ? `${baseDir}/${target}` : target).split('/');
  const resolved: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') resolved.pop();
    else resolved.push(part);
  }
  return resolved.join('/');
}

async function parseRelsMap(zip: JSZip, relsPath: string): Promise<Record<string, string>> {
  const file = zip.file(relsPath);
  if (!file) return {};
  const xml = await file.async('string');
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const map: Record<string, string> = {};
  const all = doc.getElementsByTagName('*');
  for (let i = 0; i < all.length; i++) {
    const el = all[i];
    if (el.localName === 'Relationship') {
      const id = el.getAttribute('Id');
      const target = el.getAttribute('Target');
      if (id && target) map[id] = target;
    }
  }
  return map;
}

function applyLumAdjust(hex: string, lumMod?: number, lumOff?: number): string {
  if (lumMod === undefined && lumOff === undefined) return hex;
  const clean = hex.replace('#', '');
  let r = parseInt(clean.slice(0, 2), 16) / 255;
  let g = parseInt(clean.slice(2, 4), 16) / 255;
  let b = parseInt(clean.slice(4, 6), 16) / 255;
  const mod = lumMod !== undefined ? lumMod / 100000 : 1;
  const off = lumOff !== undefined ? lumOff / 100000 : 0;
  r = Math.max(0, Math.min(1, r * mod + off));
  g = Math.max(0, Math.min(1, g * mod + off));
  b = Math.max(0, Math.min(1, b * mod + off));
  const toH = (v: number) => Math.round(v * 255).toString(16).padStart(2, '0');
  return `#${toH(r)}${toH(g)}${toH(b)}`;
}

const PRESET_COLORS: Record<string, string> = {
  black: '#000000',
  white: '#ffffff',
  red: '#ff0000',
  green: '#008000',
  blue: '#0000ff',
  yellow: '#ffff00',
  gray: '#808080',
  dkGray: '#404040',
  ltGray: '#c0c0c0',
};

function resolveColorElement(
  parent: Element | null | undefined,
  theme: Record<string, string>
): string | null {
  if (!parent) return null;
  const srgb = childByLocalName(parent, 'srgbClr');
  if (srgb) {
    const val = srgb.getAttribute('val');
    if (val) {
      const lumModEl = childByLocalName(srgb, 'lumMod');
      const lumOffEl = childByLocalName(srgb, 'lumOff');
      return applyLumAdjust(
        `#${val}`,
        lumModEl ? Number(lumModEl.getAttribute('val')) : undefined,
        lumOffEl ? Number(lumOffEl.getAttribute('val')) : undefined
      );
    }
  }
  const scheme = childByLocalName(parent, 'schemeClr');
  if (scheme) {
    const val = scheme.getAttribute('val') || '';
    const base = theme[val] || '#111827';
    const lumModEl = childByLocalName(scheme, 'lumMod');
    const lumOffEl = childByLocalName(scheme, 'lumOff');
    return applyLumAdjust(
      base,
      lumModEl ? Number(lumModEl.getAttribute('val')) : undefined,
      lumOffEl ? Number(lumOffEl.getAttribute('val')) : undefined
    );
  }
  const prst = childByLocalName(parent, 'prstClr');
  if (prst) {
    const val = prst.getAttribute('val') || '';
    return PRESET_COLORS[val] || '#111827';
  }
  const sys = childByLocalName(parent, 'sysClr');
  if (sys) {
    const lastClr = sys.getAttribute('lastClr');
    if (lastClr) return `#${lastClr}`;
  }
  return null;
}

async function parseThemeColors(zip: JSZip): Promise<Record<string, string>> {
  const defaults: Record<string, string> = {
    dk1: '#111827',
    lt1: '#ffffff',
    dk2: '#1e293b',
    lt2: '#f1f5f9',
    accent1: '#3b82f6',
    accent2: '#ef4444',
    accent3: '#10b981',
    accent4: '#8b5cf6',
    accent5: '#06b6d4',
    accent6: '#f59e0b',
    tx1: '#111827',
    bg1: '#ffffff',
    tx2: '#1e293b',
    bg2: '#f1f5f9',
  };

  const themeFile = zip.file('ppt/theme/theme1.xml');
  if (!themeFile) return defaults;

  const xml = await themeFile.async('string');
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const clrScheme = firstDescendantByLocalName(doc, 'clrScheme');
  if (!clrScheme) return defaults;

  const keys = ['dk1', 'lt1', 'dk2', 'lt2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6'];
  for (const key of keys) {
    const el = childByLocalName(clrScheme, key);
    const resolved = resolveColorElement(el, defaults);
    if (resolved) defaults[key] = resolved;
  }
  defaults.tx1 = defaults.dk1;
  defaults.bg1 = defaults.lt1;
  defaults.tx2 = defaults.dk2;
  defaults.bg2 = defaults.lt2;
  return defaults;
}

function readTransformBox(xfrm: Element | null, scalePtPerEmu: number) {
  if (!xfrm) return null;
  const off = childByLocalName(xfrm, 'off');
  const ext = childByLocalName(xfrm, 'ext');
  if (!off || !ext) return null;
  const x = (Number(off.getAttribute('x') || 0)) * scalePtPerEmu;
  const y = (Number(off.getAttribute('y') || 0)) * scalePtPerEmu;
  const w = (Number(ext.getAttribute('cx') || 0)) * scalePtPerEmu;
  const h = (Number(ext.getAttribute('cy') || 0)) * scalePtPerEmu;
  const rotRaw = Number(xfrm.getAttribute('rot') || 0);
  const rotDeg = rotRaw ? rotRaw / 60000 : 0;
  return { x, y, w, h, rotDeg };
}

interface TextSpan {
  text: string;
  fontSizePt: number;
  bold: boolean;
  italic: boolean;
  color: string;
  fontFace: string;
}

function drawTxBody(
  ctx: CanvasRenderingContext2D,
  txBody: Element | null,
  box: { x: number; y: number; w: number; h: number },
  theme: Record<string, string>,
  scale: number,
  defaultColor = '#111827',
  defaultFontSizePt = 14
) {
  if (!txBody || box.w <= 2 || box.h <= 2) return;

  const bodyPr = childByLocalName(txBody, 'bodyPr');
  const anchor = bodyPr?.getAttribute('anchor') || 't';
  const padL = ((Number(bodyPr?.getAttribute('lIns') ?? 91440)) / EMU_PER_PT) * scale;
  const padR = ((Number(bodyPr?.getAttribute('rIns') ?? 91440)) / EMU_PER_PT) * scale;
  const padT = ((Number(bodyPr?.getAttribute('tIns') ?? 45720)) / EMU_PER_PT) * scale;
  const padB = ((Number(bodyPr?.getAttribute('bIns') ?? 45720)) / EMU_PER_PT) * scale;

  const maxW = Math.max(12, box.w * scale - padL - padR);
  const paragraphs = childrenByLocalName(txBody, 'p');

  interface WrappedLine {
    spans: TextSpan[];
    widthPx: number;
    maxFontPx: number;
    align: string;
  }

  const allLines: WrappedLine[] = [];

  for (let pIdx = 0; pIdx < paragraphs.length; pIdx++) {
    const pEl = paragraphs[pIdx];
    const pPr = childByLocalName(pEl, 'pPr');
    const align = pPr?.getAttribute('algn') || 'l';
    const defRPr = childByLocalName(pPr, 'defRPr');

    const buChar = childByLocalName(pPr, 'buChar')?.getAttribute('char');
    const buAuto = childByLocalName(pPr, 'buAutoNum');
    const bulletPrefix = buChar ? `${buChar} ` : buAuto ? `${pIdx + 1}. ` : '';

    const runs: TextSpan[] = [];
    let isFirstRun = true;

    for (let cIdx = 0; cIdx < pEl.children.length; cIdx++) {
      const child = pEl.children[cIdx];
      if (child.localName === 'r' || child.localName === 'fld') {
        const rPr = childByLocalName(child, 'rPr') ?? defRPr;
        const tEl = childByLocalName(child, 't');
        const rawText = tEl?.textContent ?? '';
        if (!rawText) continue;

        const szAttr = rPr?.getAttribute('sz') || defRPr?.getAttribute('sz');
        const fontSizePt = szAttr ? Math.max(6, Number(szAttr) / 100) : defaultFontSizePt;
        const bold = rPr?.getAttribute('b') === '1' || defRPr?.getAttribute('b') === '1';
        const italic = rPr?.getAttribute('i') === '1' || defRPr?.getAttribute('i') === '1';
        const fillEl = childByLocalName(rPr, 'solidFill') ?? childByLocalName(defRPr, 'solidFill');
        const color = resolveColorElement(fillEl, theme) || defaultColor;
        const latin = childByLocalName(rPr, 'latin')?.getAttribute('typeface');
        const fontFace = latin && !latin.startsWith('+') ? latin : 'Inter, Arial, sans-serif';

        const text = isFirstRun && bulletPrefix ? `${bulletPrefix}${rawText}` : rawText;
        isFirstRun = false;
        runs.push({ text, fontSizePt, bold, italic, color, fontFace });
      } else if (child.localName === 'br') {
        runs.push({
          text: '\n',
          fontSizePt: defaultFontSizePt,
          bold: false,
          italic: false,
          color: defaultColor,
          fontFace: 'Inter, Arial, sans-serif',
        });
      }
    }

    if (runs.length === 0) {
      allLines.push({
        spans: [],
        widthPx: 0,
        maxFontPx: defaultFontSizePt * scale * 0.7,
        align,
      });
      continue;
    }

    // Word-wrap spans across lines
    let currentLine: TextSpan[] = [];
    let currentWidth = 0;
    let currentMaxFont = 0;

    const flushLine = () => {
      allLines.push({
        spans: currentLine,
        widthPx: currentWidth,
        maxFontPx: currentMaxFont || defaultFontSizePt * scale,
        align,
      });
      currentLine = [];
      currentWidth = 0;
      currentMaxFont = 0;
    };

    for (const run of runs) {
      if (run.text === '\n') {
        flushLine();
        continue;
      }
      const fontPx = run.fontSizePt * scale;
      ctx.font = `${run.italic ? 'italic ' : ''}${run.bold ? 'bold ' : ''}${fontPx}px ${run.fontFace}`;
      const tokens = run.text.split(/(\s+)/);

      for (const tok of tokens) {
        if (!tok) continue;
        const w = ctx.measureText(tok).width;
        if (currentWidth + w > maxW && currentLine.length > 0 && tok.trim().length > 0) {
          flushLine();
        }
        if (currentLine.length === 0 && tok.trim() === '') continue;
        currentLine.push({ ...run, text: tok });
        currentWidth += w;
        if (fontPx > currentMaxFont) currentMaxFont = fontPx;
      }
    }
    if (currentLine.length > 0) flushLine();
  }

  const totalTextH = allLines.reduce((acc, l) => acc + l.maxFontPx * 1.25, 0);
  const innerH = Math.max(10, box.h * scale - padT - padB);
  let cursorY = box.y * scale + padT;
  if (anchor === 'ctr') {
    cursorY += Math.max(0, (innerH - totalTextH) / 2);
  } else if (anchor === 'b') {
    cursorY += Math.max(0, innerH - totalTextH);
  }

  for (const line of allLines) {
    const lineH = line.maxFontPx * 1.25;
    let cursorX = box.x * scale + padL;
    if (line.align === 'ctr') {
      cursorX += Math.max(0, (maxW - line.widthPx) / 2);
    } else if (line.align === 'r') {
      cursorX += Math.max(0, maxW - line.widthPx);
    }

    for (const span of line.spans) {
      const fontPx = span.fontSizePt * scale;
      ctx.font = `${span.italic ? 'italic ' : ''}${span.bold ? 'bold ' : ''}${fontPx}px ${span.fontFace}`;
      ctx.fillStyle = span.color;
      ctx.textBaseline = 'top';
      ctx.fillText(span.text, cursorX, cursorY + (line.maxFontPx - fontPx) * 0.7);
      cursorX += ctx.measureText(span.text).width;
    }

    cursorY += lineH;
  }
}

async function loadImageFromZip(zip: JSZip, path: string): Promise<HTMLImageElement | null> {
  const file = zip.file(path);
  if (!file) return null;
  const ext = path.split('.').pop()?.toLowerCase() || 'png';
  const mime =
    ext === 'jpg' || ext === 'jpeg'
      ? 'image/jpeg'
      : ext === 'webp'
      ? 'image/webp'
      : ext === 'svg'
      ? 'image/svg+xml'
      : 'image/png';
  const base64 = await file.async('base64');
  const dataUrl = `data:${mime};base64,${base64}`;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

function drawSlideBackground(
  ctx: CanvasRenderingContext2D,
  slideDoc: Document,
  layoutDoc: Document | null,
  theme: Record<string, string>,
  wPx: number,
  hPx: number
) {
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, wPx, hPx);

  const bg =
    firstDescendantByLocalName(slideDoc, 'bg') ||
    (layoutDoc ? firstDescendantByLocalName(layoutDoc, 'bg') : null);
  if (!bg) return;

  const bgPr = childByLocalName(bg, 'bgPr');
  if (bgPr) {
    const solid = resolveColorElement(childByLocalName(bgPr, 'solidFill'), theme);
    if (solid) {
      ctx.fillStyle = solid;
      ctx.fillRect(0, 0, wPx, hPx);
      return;
    }
    const grad = childByLocalName(bgPr, 'gradFill');
    if (grad) {
      const gsLst = childByLocalName(grad, 'gsLst');
      const stops = childrenByLocalName(gsLst, 'gs');
      if (stops.length >= 2) {
        const g = ctx.createLinearGradient(0, 0, wPx, hPx);
        for (const st of stops) {
          const pos = Math.max(0, Math.min(1, Number(st.getAttribute('pos') || 0) / 100000));
          const col = resolveColorElement(st, theme) || '#ffffff';
          g.addColorStop(pos, col);
        }
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, wPx, hPx);
        return;
      }
    }
  }

  const bgRef = childByLocalName(bg, 'bgRef');
  const refCol = resolveColorElement(bgRef, theme);
  if (refCol) {
    ctx.fillStyle = refCol;
    ctx.fillRect(0, 0, wPx, hPx);
  }
}

async function renderTreeElement(
  el: Element,
  ctx: CanvasRenderingContext2D,
  zip: JSZip,
  slideDir: string,
  rels: Record<string, string>,
  theme: Record<string, string>,
  scale: number,
  imgCache: Map<string, HTMLImageElement | null>
): Promise<void> {
  const tag = el.localName;
  const scalePt = 1 / EMU_PER_PT;

  if (tag === 'grpSp') {
    for (let i = 0; i < el.children.length; i++) {
      await renderTreeElement(el.children[i], ctx, zip, slideDir, rels, theme, scale, imgCache);
    }
    return;
  }

  if (tag === 'pic') {
    const spPr = childByLocalName(el, 'spPr');
    const box = readTransformBox(childByLocalName(spPr, 'xfrm'), scalePt);
    const blipFill = childByLocalName(el, 'blipFill');
    const blip = childByLocalName(blipFill, 'blip');
    const rId =
      blip?.getAttribute('r:embed') ||
      blip?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed');
    if (!box || !rId || !rels[rId]) return;

    const mediaPath = normalizeZipPath(slideDir, rels[rId]);
    let img = imgCache.get(mediaPath);
    if (img === undefined) {
      img = await loadImageFromZip(zip, mediaPath);
      imgCache.set(mediaPath, img);
    }
    if (!img) return;

    ctx.save();
    if (box.rotDeg) {
      const cx = (box.x + box.w / 2) * scale;
      const cy = (box.y + box.h / 2) * scale;
      ctx.translate(cx, cy);
      ctx.rotate((box.rotDeg * Math.PI) / 180);
      ctx.drawImage(img, (-box.w * scale) / 2, (-box.h * scale) / 2, box.w * scale, box.h * scale);
    } else {
      ctx.drawImage(img, box.x * scale, box.y * scale, box.w * scale, box.h * scale);
    }
    ctx.restore();
    return;
  }

  if (tag === 'sp') {
    const spPr = childByLocalName(el, 'spPr');
    const box = readTransformBox(childByLocalName(spPr, 'xfrm'), scalePt);
    if (!box) return;

    const geom = childByLocalName(spPr, 'prstGeom')?.getAttribute('prst') || 'rect';
    const hasNoFill = Boolean(childByLocalName(spPr, 'noFill'));
    const solidFill = hasNoFill ? null : resolveColorElement(childByLocalName(spPr, 'solidFill'), theme);

    const styleEl = childByLocalName(el, 'style');
    const styleFillRef = !hasNoFill && !solidFill ? resolveColorElement(childByLocalName(styleEl, 'fillRef'), theme) : null;
    const fill = solidFill || styleFillRef;

    const ln = childByLocalName(spPr, 'ln');
    const lnNoFill = Boolean(childByLocalName(ln, 'noFill'));
    const stroke = lnNoFill ? null : resolveColorElement(childByLocalName(ln, 'solidFill'), theme);
    const strokeWidthPx = ln?.getAttribute('w')
      ? Math.max(1, (Number(ln.getAttribute('w')) / EMU_PER_PT) * scale)
      : 1 * scale;

    ctx.save();
    if (box.rotDeg) {
      ctx.translate((box.x + box.w / 2) * scale, (box.y + box.h / 2) * scale);
      ctx.rotate((box.rotDeg * Math.PI) / 180);
      ctx.translate(-(box.x + box.w / 2) * scale, -(box.y + box.h / 2) * scale);
    }

    const bx = box.x * scale;
    const by = box.y * scale;
    const bw = box.w * scale;
    const bh = box.h * scale;

    if (fill || stroke) {
      ctx.beginPath();
      if (geom === 'ellipse') {
        ctx.ellipse(bx + bw / 2, by + bh / 2, Math.max(1, bw / 2), Math.max(1, bh / 2), 0, 0, Math.PI * 2);
      } else if (geom === 'roundRect') {
        const r = Math.min(bw, bh) * 0.12;
        ctx.roundRect(bx, by, bw, bh, r);
      } else if (geom === 'line' || geom === 'straightConnector1') {
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + bw, by + bh);
      } else {
        ctx.rect(bx, by, bw, bh);
      }
      if (fill && geom !== 'line' && geom !== 'straightConnector1') {
        ctx.fillStyle = fill;
        ctx.fill();
      }
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = strokeWidthPx;
        ctx.stroke();
      }
    }

    const txBody = childByLocalName(el, 'txBody');
    const fontCol =
      fill && fill.toLowerCase() !== '#ffffff' && !fill.toLowerCase().startsWith('#f')
        ? '#ffffff'
        : '#111827';
    drawTxBody(ctx, txBody, box, theme, scale, fontCol, 14);
    ctx.restore();
    return;
  }

  if (tag === 'graphicFrame') {
    const box = readTransformBox(childByLocalName(el, 'xfrm'), scalePt);
    const tbl = firstDescendantByLocalName(el, 'tbl');
    if (!box || !tbl) return;

    const tblGrid = childByLocalName(tbl, 'tblGrid');
    const cols = childrenByLocalName(tblGrid, 'gridCol').map((c) => Number(c.getAttribute('w') || 0) * scalePt);
    const totalColW = cols.reduce((a, b) => a + b, 0) || box.w;
    const colWidths = cols.length > 0 ? cols.map((c) => (c / totalColW) * box.w) : [box.w];

    const rows = childrenByLocalName(tbl, 'tr');
    const rawRowHeights = rows.map((r) => Math.max(18, Number(r.getAttribute('h') || 0) * scalePt));
    const totalRowH = rawRowHeights.reduce((a, b) => a + b, 0) || box.h;
    const rowHeights = rawRowHeights.map((h) => (h / totalRowH) * box.h);

    let cy = box.y;
    for (let rIdx = 0; rIdx < rows.length; rIdx++) {
      const tr = rows[rIdx];
      const rh = rowHeights[rIdx];
      const cells = childrenByLocalName(tr, 'tc');
      let cx = box.x;

      for (let cIdx = 0; cIdx < cells.length; cIdx++) {
        const tc = cells[cIdx];
        const cw = colWidths[cIdx] ?? (box.w / Math.max(1, cells.length));
        const tcPr = childByLocalName(tc, 'tcPr');
        const cellFill = resolveColorElement(childByLocalName(tcPr, 'solidFill'), theme);

        ctx.fillStyle = cellFill || (rIdx === 0 ? '#e2e8f0' : '#ffffff');
        ctx.fillRect(cx * scale, cy * scale, cw * scale, rh * scale);
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 1;
        ctx.strokeRect(cx * scale, cy * scale, cw * scale, rh * scale);

        const txBody = childByLocalName(tc, 'txBody');
        drawTxBody(ctx, txBody, { x: cx, y: cy, w: cw, h: rh }, theme, scale, '#111827', 11);
        cx += cw;
      }
      cy += rh;
    }
  }
}

/**
 * Parses a .pptx archive locally using JSZip and renders each slide onto a high-DPI HTML5 canvas.
 */
export async function parsePptxToSlides(
  fileName: string,
  bytes: Uint8Array,
  onProgress?: (pct: number, msg: string) => void
): Promise<RenderedPptSlide[]> {
  if (fileName.toLowerCase().endsWith('.ppt')) {
    throw new Error(
      'Legacy binary .ppt files cannot be parsed directly in the browser. Please open the presentation in PowerPoint, Keynote, or LibreOffice and save it as .pptx first.'
    );
  }

  onProgress?.(10, 'Unzipping .pptx presentation...');
  const zip = await JSZip.loadAsync(bytes);
  const presFile = zip.file('ppt/presentation.xml');
  if (!presFile) {
    throw new Error('Invalid .pptx file: missing ppt/presentation.xml.');
  }

  const presXml = await presFile.async('string');
  const presDoc = new DOMParser().parseFromString(presXml, 'application/xml');
  const presRels = await parseRelsMap(zip, 'ppt/_rels/presentation.xml.rels');
  const theme = await parseThemeColors(zip);

  const sldSz = firstDescendantByLocalName(presDoc, 'sldSz');
  const widthPt = sldSz?.getAttribute('cx')
    ? Number(sldSz.getAttribute('cx')) / EMU_PER_PT
    : 960;
  const heightPt = sldSz?.getAttribute('cy')
    ? Number(sldSz.getAttribute('cy')) / EMU_PER_PT
    : 540;

  // Resolve slide paths in presentation order
  const orderedPaths: string[] = [];
  const sldIdLst = firstDescendantByLocalName(presDoc, 'sldIdLst');
  if (sldIdLst) {
    const sldIds = childrenByLocalName(sldIdLst, 'sldId');
    for (const s of sldIds) {
      const rId =
        s.getAttribute('r:id') ||
        s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
      if (rId && presRels[rId]) {
        orderedPaths.push(normalizeZipPath('ppt', presRels[rId]));
      }
    }
  }

  if (orderedPaths.length === 0) {
    zip.forEach((relPath) => {
      if (/^ppt\/slides\/slide\d+\.xml$/i.test(relPath)) {
        orderedPaths.push(relPath);
      }
    });
    orderedPaths.sort((a, b) => {
      const na = parseInt(a.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
      const nb = parseInt(b.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
      return na - nb;
    });
  }

  if (orderedPaths.length === 0) {
    throw new Error('No slides were found inside this .pptx archive.');
  }

  const renderScale = 2;
  const imgCache = new Map<string, HTMLImageElement | null>();
  const renderedSlides: RenderedPptSlide[] = [];

  for (let i = 0; i < orderedPaths.length; i++) {
    const slidePath = orderedPaths[i];
    const slideFile = zip.file(slidePath);
    if (!slideFile) continue;

    onProgress?.(
      15 + Math.round(((i + 1) / orderedPaths.length) * 80),
      `Rendering slide ${i + 1} of ${orderedPaths.length}...`
    );

    const slideXml = await slideFile.async('string');
    const slideDoc = new DOMParser().parseFromString(slideXml, 'application/xml');
    const slideFileName = slidePath.split('/').pop()!;
    const slideDir = slidePath.split('/').slice(0, -1).join('/');
    const slideRels = await parseRelsMap(zip, `${slideDir}/_rels/${slideFileName}.rels`);

    // Check layout background fallback
    let layoutDoc: Document | null = null;
    for (const target of Object.values(slideRels)) {
      if (target.includes('slideLayout')) {
        const layoutPath = normalizeZipPath(slideDir, target);
        const lf = zip.file(layoutPath);
        if (lf) {
          layoutDoc = new DOMParser().parseFromString(await lf.async('string'), 'application/xml');
        }
        break;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(widthPt * renderScale));
    canvas.height = Math.max(1, Math.round(heightPt * renderScale));
    const ctx = canvas.getContext('2d')!;

    drawSlideBackground(ctx, slideDoc, layoutDoc, theme, canvas.width, canvas.height);

    const spTree = firstDescendantByLocalName(slideDoc, 'spTree');
    if (spTree) {
      for (let k = 0; k < spTree.children.length; k++) {
        await renderTreeElement(
          spTree.children[k],
          ctx,
          zip,
          slideDir,
          slideRels,
          theme,
          renderScale,
          imgCache
        );
      }
    }

    const previewDataUrl = canvas.toDataURL('image/png');
    const pngBytes = await canvasToBytes(canvas, 'image/png', 1);

    renderedSlides.push({
      id: uid('slide'),
      slideNumber: i + 1,
      widthPt,
      heightPt,
      previewDataUrl,
      pngBytes,
    });
  }

  return renderedSlides;
}

export async function runPptToPdf(
  slides: RenderedPptSlide[],
  sourceName: string,
  settings: ToolSettings,
  onProgress?: (pct: number, msg: string) => void
): Promise<ProcessedOutput> {
  if (slides.length === 0) {
    throw new Error('Upload a .pptx presentation first.');
  }

  const doc = await PDFDocument.create();

  for (let i = 0; i < slides.length; i++) {
    const s = slides[i];
    onProgress?.(
      Math.round(((i + 1) / slides.length) * 90),
      `Adding slide ${i + 1} of ${slides.length} to PDF...`
    );

    let embedded;
    if (settings.pptPdfQuality === 'compact') {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Failed to encode slide'));
        el.src = s.previewDataUrl;
      });
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      c.getContext('2d')!.drawImage(img, 0, 0);
      const jpgBytes = await canvasToBytes(c, 'image/jpeg', 0.86);
      embedded = await doc.embedJpg(jpgBytes);
    } else {
      embedded = await doc.embedPng(s.pngBytes);
    }

    const page = doc.addPage([s.widthPt, s.heightPt]);
    page.drawImage(embedded, {
      x: 0,
      y: 0,
      width: s.widthPt,
      height: s.heightPt,
    });
  }

  onProgress?.(96, 'Saving PDF...');
  const outBytes = await doc.save({ useObjectStreams: true });
  const cleanName = (sourceName || 'presentation').replace(/\.pptx?$/i, '');

  return {
    id: uid('out'),
    toolId: 'ppt-to-pdf',
    bytes: outBytes,
    filename: `${cleanName}.pdf`,
    mimeType: 'application/pdf',
    summary: `Converted ${slides.length} presentation slide${slides.length === 1 ? '' : 's'} into PDF.`,
    outputBytesSize: outBytes.byteLength,
    isPdf: true,
  };
}
