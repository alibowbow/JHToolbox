/**
 * Page math for HWP → PDF: rhwp reports page sizes in CSS pixels (96 DPI),
 * PDF pages are sized in points (72 DPI), and the page image is drawn at the
 * chosen DPI. No DOM APIs, so this is unit-testable.
 */

export const PDF_POINTS_PER_CSS_PX = 72 / 96;

/** Stays under the smallest common canvas limit (iOS Safari, 4096 × 4096). */
export const MAX_PAGE_PIXELS = 16_000_000;

export function resolveHwpPdfDpi(value: unknown): number {
  const dpi = Math.round(Number(value));
  return dpi === 144 || dpi === 200 || dpi === 300 ? dpi : 200;
}

/** Canvas size for a page drawn at `dpi`, scaled down when it would exceed the pixel cap. */
export function pageRasterSize(widthPx: number, heightPx: number, dpi: number): { width: number; height: number } {
  const width = Math.max(1, widthPx);
  const height = Math.max(1, heightPx);
  const wanted = dpi / 96;
  const scale = Math.min(wanted, Math.sqrt(MAX_PAGE_PIXELS / (width * height)));
  return {
    width: Math.max(1, Math.floor(width * scale)),
    height: Math.max(1, Math.floor(height * scale)),
  };
}

/**
 * Gives the root <svg> an intrinsic size of `pixelWidth` × `pixelHeight` so the
 * browser rasterizes the vector page at full resolution instead of scaling up
 * a small bitmap. The original size becomes the viewBox when there is none.
 */
export function sizeSvgForRaster(svg: string, widthPx: number, heightPx: number, pixelWidth: number, pixelHeight: number): string {
  const start = svg.search(/<svg[\s>]/);
  const end = start < 0 ? -1 : svg.indexOf('>', start);
  if (end < 0) throw new Error('The page drawing is not an SVG image.');

  let tag = svg.slice(start, end);
  const selfClosing = tag.endsWith('/');
  if (selfClosing) tag = tag.slice(0, -1);
  tag = tag.replace(/\s(?:width|height|preserveAspectRatio)\s*=\s*("[^"]*"|'[^']*')/g, '');
  if (!/\sviewBox\s*=/.test(tag)) tag += ` viewBox="0 0 ${widthPx} ${heightPx}"`;
  tag += ` width="${pixelWidth}" height="${pixelHeight}" preserveAspectRatio="none"`;
  return `${svg.slice(0, start)}${tag}${selfClosing ? '/' : ''}${svg.slice(end)}`;
}
