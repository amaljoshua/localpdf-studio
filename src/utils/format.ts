export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}

export function formatDeltaPercent(before: number, after: number): string {
  if (before <= 0) return '0%';
  const pct = Math.round(((after - before) / before) * 100);
  if (pct > 0) return `+${pct}%`;
  return `${pct}%`;
}

/**
 * Parses 1-based page range strings like "1-3, 5, 7-9" into deduplicated 0-based indices
 * in order of appearance, clamped to [0, totalPages - 1].
 */
export function parsePageRanges(input: string, totalPages: number): number[] {
  if (totalPages <= 0) return [];
  const trimmed = input.trim();
  if (!trimmed) return [];

  const result: number[] = [];
  const seen = new Set<number>();

  for (const part of trimmed.split(',')) {
    const token = part.trim();
    if (!token) continue;

    if (token.includes('-')) {
      const [rawStart, rawEnd] = token.split('-').map((s) => s.trim());
      const start = parseInt(rawStart, 10);
      const end = rawEnd === '' ? totalPages : parseInt(rawEnd, 10);
      if (Number.isNaN(start) || Number.isNaN(end)) continue;

      const step = start <= end ? 1 : -1;
      for (let p = start; step > 0 ? p <= end : p >= end; p += step) {
        const idx = p - 1;
        if (idx >= 0 && idx < totalPages && !seen.has(idx)) {
          seen.add(idx);
          result.push(idx);
        }
      }
    } else {
      const p = parseInt(token, 10);
      if (!Number.isNaN(p)) {
        const idx = p - 1;
        if (idx >= 0 && idx < totalPages && !seen.has(idx)) {
          seen.add(idx);
          result.push(idx);
        }
      }
    }
  }

  return result;
}

/**
 * Parses multiple comma/semicolon separated range groups for Split PDF,
 * e.g. "1-3; 4-6" or "1-3, 4-6" -> [[0,1,2], [3,4,5]]
 */
export function parseSplitGroups(input: string, totalPages: number): number[][] {
  const parts = input
    .split(/[;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (parts.length <= 1 && input.includes(',')) {
    // Allow comma-separated groups like "1-2, 3-5, 6"
    const commaGroups = input
      .split(',')
      .map((s) => parsePageRanges(s, totalPages))
      .filter((g) => g.length > 0);
    return commaGroups;
  }

  return parts.map((p) => parsePageRanges(p, totalPages)).filter((g) => g.length > 0);
}

export function stripPdfExt(filename: string): string {
  return filename.replace(/\.pdf$/i, '');
}

export function uid(prefix = 'id'): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}-${Date.now().toString(36)}`;
}

export function hexToRgbNormalized(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0');
  const num = parseInt(full, 16);
  return {
    r: ((num >> 16) & 255) / 255,
    g: ((num >> 8) & 255) / 255,
    b: (num & 255) / 255,
  };
}
