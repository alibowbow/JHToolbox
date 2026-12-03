/**
 * Executable check for lib/hwp-page-raster.ts (HWP → PDF page sizing).
 *   node --experimental-strip-types scripts/checks/hwp-page-raster.check.mjs
 */
import {
  MAX_PAGE_PIXELS,
  PDF_POINTS_PER_CSS_PX,
  pageRasterSize,
  resolveHwpPdfDpi,
  sizeSvgForRaster,
} from '../../lib/hwp-page-raster.ts';

let pass = 0;
let fail = 0;
const check = (name, cond) => {
  if (cond === true) pass += 1;
  else {
    fail += 1;
    console.log('  FAIL', name);
  }
};

// A4 as rhwp reports it (CSS px at 96 DPI).
const A4 = { width: 793.3333333333334, height: 1122.6666666666667 };

check('A4 width is 595pt', Math.abs(A4.width * PDF_POINTS_PER_CSS_PX - 595) < 0.5);
check('A4 height is 842pt', Math.abs(A4.height * PDF_POINTS_PER_CSS_PX - 842) < 0.5);

check('dpi 144 kept', resolveHwpPdfDpi(144) === 144);
check('dpi "300" kept', resolveHwpPdfDpi('300') === 300);
check('unknown dpi falls back to 200', resolveHwpPdfDpi(999) === 200);
check('missing dpi falls back to 200', resolveHwpPdfDpi(undefined) === 200);

const at200 = pageRasterSize(A4.width, A4.height, 200);
check('A4 at 200 DPI is about 1653 × 2338', at200.width === 1652 || at200.width === 1653);
check('A4 at 200 DPI keeps the aspect ratio', Math.abs(at200.width / at200.height - A4.width / A4.height) < 0.002);

const at300 = pageRasterSize(A4.width, A4.height, 300);
check('A4 at 300 DPI fits under the pixel cap', at300.width * at300.height <= MAX_PAGE_PIXELS);
check('A4 at 300 DPI is not reduced', at300.width === Math.floor(A4.width * 300 / 96));

// A2 at 300 DPI would be ~35 MP; it must be scaled down but keep its shape.
const a2 = pageRasterSize(A4.width * 2, A4.height * 2, 300);
check('A2 at 300 DPI is capped', a2.width * a2.height <= MAX_PAGE_PIXELS);
check('capped page keeps the aspect ratio', Math.abs(a2.width / a2.height - A4.width / A4.height) < 0.002);
check('degenerate page still gets a pixel', pageRasterSize(0, 0, 200).width >= 1);

const svg = '<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="793.3" height="1122.7" viewBox="0 0 793.3 1122.7"><rect stroke-width="2" width="10" height="10"/></svg>';
const sized = sizeSvgForRaster(svg, 793.3, 1122.7, 1653, 2339);
const root = sized.slice(sized.indexOf('<svg'), sized.indexOf('>', sized.indexOf('<svg')) + 1);
check('root gets the raster width', root.includes('width="1653"'));
check('root gets the raster height', root.includes('height="2339"'));
check('old root size removed', !root.includes('width="793.3"') && !root.includes('height="1122.7"'));
check('viewBox kept', root.includes('viewBox="0 0 793.3 1122.7"'));
check('children untouched', sized.includes('<rect stroke-width="2" width="10" height="10"/>'));
check('xml prolog kept', sized.startsWith('<?xml version="1.0"?>'));

const noViewBox = sizeSvgForRaster('<svg width="100" height="50"></svg>', 100, 50, 200, 100);
check('missing viewBox is added from the page size', noViewBox.includes('viewBox="0 0 100 50"'));
check('only one width on the root', (noViewBox.match(/\swidth=/g) ?? []).length === 1);

const selfClosing = sizeSvgForRaster('<svg width="10" height="10"/>', 10, 10, 20, 20);
check('self-closing root stays well formed', selfClosing.endsWith('preserveAspectRatio="none"/>'));

let threw = false;
try {
  sizeSvgForRaster('<html></html>', 1, 1, 1, 1);
} catch {
  threw = true;
}
check('non-SVG input is rejected', threw);

console.log(`hwp-page-raster: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
