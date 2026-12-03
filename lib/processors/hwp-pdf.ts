import { PDFDocument } from 'pdf-lib';
import { PDF_POINTS_PER_CSS_PX, pageRasterSize, resolveHwpPdfDpi, sizeSvgForRaster } from '@/lib/hwp-page-raster';
import { baseName } from '@/lib/utils';
import type { HwpRenderReply, HwpRenderRequest } from '@/lib/workers/hwp-render.worker';
import type { ProcessContext, ProcessedFile } from '@/types/processor';

const WORKER_STOPPED = 'The background worker stopped unexpectedly.';
const RASTER_ERROR = 'Could not draw a page of this Hangul document.';
const JPEG_QUALITY = 0.9;

class RenderError extends Error {
  constructor(message: string, readonly fatal: boolean) {
    super(message);
  }
}

type Reply<T extends HwpRenderReply['type']> = Extract<HwpRenderReply, { type: T }>;

/** One request at a time to the render worker; rejects when the worker dies or the run is cancelled. */
function createRenderClient(signal?: AbortSignal) {
  const worker = new Worker(new URL('../workers/hwp-render.worker.ts', import.meta.url), { type: 'module' });
  let pending: { resolve: (reply: HwpRenderReply) => void; reject: (cause: unknown) => void } | undefined;

  const fail = (cause: unknown) => {
    pending?.reject(cause);
    pending = undefined;
  };
  const onAbort = () => fail(signal?.reason ?? new DOMException('The operation was aborted.', 'AbortError'));
  signal?.addEventListener('abort', onAbort, { once: true });
  worker.onerror = () => fail(new RenderError(WORKER_STOPPED, true));
  worker.onmessage = ({ data }: MessageEvent<HwpRenderReply>) => {
    const current = pending;
    pending = undefined;
    if (data.type === 'error') current?.reject(new RenderError(data.error, data.fatal));
    else current?.resolve(data);
  };

  return {
    request<T extends HwpRenderReply['type']>(message: HwpRenderRequest): Promise<Reply<T>> {
      signal?.throwIfAborted();
      return new Promise<Reply<T>>((resolve, reject) => {
        pending = { resolve: resolve as (reply: HwpRenderReply) => void, reject };
        worker.postMessage(message);
      });
    },
    dispose() {
      signal?.removeEventListener('abort', onAbort);
      worker.terminate();
    },
  };
}

async function loadSvgImage(url: string): Promise<HTMLImageElement> {
  const image = new Image();
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new RenderError(RASTER_ERROR, false));
    image.src = url;
  });
  return image;
}

/** Rasterizes one SVG page on a canvas. The SVG is used as an image, so it cannot run scripts or load remote files. */
async function rasterizePage(
  page: Reply<'page'>,
  dpi: number,
  format: 'png' | 'jpeg',
): Promise<Uint8Array> {
  const { width, height } = pageRasterSize(page.widthPx, page.heightPx, dpi);
  const svg = sizeSvgForRaster(page.svg, page.widthPx, page.heightPx, width, height);
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  const canvas = document.createElement('canvas');
  try {
    const image = await loadSvgImage(url);
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new RenderError(RASTER_ERROR, false);
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, format === 'jpeg' ? 'image/jpeg' : 'image/png', format === 'jpeg' ? JPEG_QUALITY : undefined),
    );
    if (!blob || blob.size === 0) throw new RenderError(RASTER_ERROR, false);
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    URL.revokeObjectURL(url);
    canvas.width = 0;
    canvas.height = 0;
  }
}

/**
 * HWP / HWPX → PDF. rhwp lays out each document and draws its pages as SVG in a
 * worker; each page is drawn onto a canvas here at the chosen DPI and placed on
 * a PDF page of the document's paper size. One worker serves the whole batch,
 * so the engine loads once, and a file that cannot be opened is reported
 * without stopping the others.
 */
export async function processHwpToPdf({ files, options, onProgress, onFileError, signal }: ProcessContext): Promise<ProcessedFile[]> {
  if (!files.length) throw new Error('Select an HWP or HWPX document.');
  signal?.throwIfAborted();

  const dpi = resolveHwpPdfDpi(options.dpi);
  const format = options.imageFormat === 'jpeg' ? 'jpeg' : 'png';
  const client = createRenderClient(signal);
  const results: ProcessedFile[] = [];
  const report = (fileIndex: number, fraction: number, stage: string) =>
    onProgress({ percent: 5 + ((fileIndex + fraction) / files.length) * 93, stage });

  try {
    for (const [fileIndex, file] of files.entries()) {
      report(fileIndex, 0, fileIndex === 0 ? 'Loading Hangul conversion engine' : 'Opening Hangul document');
      try {
        const { pageCount } = await client.request<'opened'>({ type: 'open', file });
        const pdf = await PDFDocument.create();
        pdf.setTitle(baseName(file.name));
        pdf.setProducer('JH Toolbox');
        pdf.setCreator('JH Toolbox');

        for (let pageIndex = 0; pageIndex < pageCount; pageIndex += 1) {
          report(fileIndex, pageIndex / pageCount, `Rendering page ${pageIndex + 1} of ${pageCount}`);
          const page = await client.request<'page'>({ type: 'page', page: pageIndex });
          const pageImage = await rasterizePage(page, dpi, format);
          signal?.throwIfAborted();
          const image = format === 'jpeg' ? await pdf.embedJpg(pageImage) : await pdf.embedPng(pageImage);
          const widthPt = page.widthPx * PDF_POINTS_PER_CSS_PX;
          const heightPt = page.heightPx * PDF_POINTS_PER_CSS_PX;
          pdf.addPage([widthPt, heightPt]).drawImage(image, { x: 0, y: 0, width: widthPt, height: heightPt });
        }
        await client.request<'closed'>({ type: 'close' });

        report(fileIndex, 1, 'Saving PDF');
        const bytes = await pdf.save();
        results.push({
          name: `${baseName(file.name)}.pdf`,
          blob: new Blob([Uint8Array.from(bytes).buffer], { type: 'application/pdf' }),
          mimeType: 'application/pdf',
          metadata: {
            pages: pageCount,
            note: 'Each page is saved as an image, so its text cannot be selected or searched. Fonts this device lacks are replaced with similar ones.',
          },
        });
      } catch (cause) {
        if (!(cause instanceof RenderError) || cause.fatal || !onFileError) throw cause;
        onFileError(file, cause);
      }
    }
  } finally {
    client.dispose();
  }

  return results;
}
