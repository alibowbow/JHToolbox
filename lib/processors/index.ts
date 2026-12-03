import { ProcessContext, ProcessedFile } from '@/types/processor';

// Processor modules are imported dynamically (below) rather than statically so
// that webpack splits each category into its own async chunk. Without this, a
// single static graph drags every category's heavy static deps (pdf-lib, xlsx,
// html2canvas, pica, browser-image-compression, qrcode …) into the shared
// bundle of *every* tool page. With dynamic import(), opening an image tool no
// longer downloads pdf-lib/xlsx, and the per-category code loads on first run.

const PDF_TOOLS = new Set([
  'pdf-merge',
  'pdf-split',
  'pdf-rearrange',
  'pdf-rotate',
  'pdf-delete-page',
  'pdf-add-page-numbers',
  'pdf-watermark',
  'pdf-redact',
  'pdf-extract-images',
  'pdf-compress',
  'pdf-reduce-size',
  'pdf-to-png',
  'pdf-to-jpg',
  'pdf-to-webp',
  'pdf-to-image',
  'pdf-to-word',
  'pdf-to-excel',
  'word-to-pdf',
  'powerpoint-to-pdf',
  'excel-to-pdf',
  'html-to-pdf',
  'edit-pdf',
  'pdf-sign',
  'pdf-repair',
  'pdf-compare',
  'pdf-to-pdfa',
  'image-to-pdf',
]);

const IMAGE_TOOLS = new Set([
  'image-resize',
  'image-compress',
  'image-crop',
  'image-flip',
  'image-rotate',
  'image-pixelate',
  'image-add-text',
  'image-add-border',
  'image-split',
  'image-combine',
  'image-collage',
  'image-background-transparent',
  'image-blur-background',
  'image-upscale',
  'image-watermark',
  'image-color-palette-extract',
  'image-auto-enhance',
  'image-convert',
  'png-jpg',
  'jpg-png',
  'png-webp',
  'webp-png',
  'webp-jpg',
  'jpg-webp',
  'gif-jpg',
  'gif-png',
  'tiff-jpg',
  'tiff-png',
  'svg-png',
]);

const HANGUL_TOOLS = new Set(['pdf-to-hwpx', 'hwpx-to-pdf', 'hwp-hwpx', 'hwp-to-pdf']);

const OCR_TOOLS = new Set(['ocr-image-to-text', 'ocr-pdf-to-text']);
const MEDIA_TOOLS = new Set([
  'video-to-gif',
  'video-to-webp',
  'mute-video',
  'extract-audio',
  'video-compress',
  'video-convert',
  'video-trim',
  'video-speed-change',
  'video-crop',
  'video-resize',
  'video-watermark',
  'video-add-audio',
  'video-reverse',
  'video-thumbnail-generator',
  'images-to-gif',
  'gif-to-video',
  'gif-speed-change',
  'gif-reverse',
  'gif-frame-extract',
  'mp4-webm',
  'mp4-mov',
  'mov-mp4',
  'avi-mp4',
  'm4a-mp3',
  'm4a-wav',
  'aac-mp3',
  'webm-mp3',
  'mp4-wav',
  'audio-convert',
  'audio-cut',
  'audio-merge',
  'audio-fade',
  'audio-speed-change',
  'audio-pitch-change',
]);

const DATA_TOOLS = new Set([
  'csv-json',
  'json-csv',
  'excel-csv',
  'csv-excel',
  'xml-json',
  'json-xml',
  'xml-csv',
  'split-csv',
  'create-zip',
  'extract-zip',
]);

const WEB_TOOLS = new Set(['qr-generator', 'url-image', 'url-pdf', 'detect-cms', 'image-metadata']);

const ROUTED_TOOL_SETS = [PDF_TOOLS, HANGUL_TOOLS, IMAGE_TOOLS, OCR_TOOLS, MEDIA_TOOLS, DATA_TOOLS, WEB_TOOLS];

/**
 * Tools that work on one input at a time. Given several files, they run once
 * per file and the results are listed together, so any of them can batch.
 */
const PER_FILE_TOOLS = new Set([
  'pdf-split',
  'pdf-rotate',
  'pdf-delete-page',
  'pdf-add-page-numbers',
  'pdf-extract-images',
  'pdf-compress',
  'pdf-reduce-size',
  'pdf-to-png',
  'pdf-to-jpg',
  'pdf-to-webp',
  'pdf-to-image',
  'pdf-to-word',
  'pdf-to-excel',
  'word-to-pdf',
  'powerpoint-to-pdf',
  'excel-to-pdf',
  'html-to-pdf',
  'pdf-repair',
  'pdf-to-pdfa',
  'pdf-to-hwpx',
  'hwpx-to-pdf',
  'mute-video',
  'extract-audio',
  'video-compress',
  'video-speed-change',
  'video-resize',
  'video-reverse',
  'gif-speed-change',
  'gif-reverse',
  'gif-frame-extract',
  'extract-zip',
]);

export function isRoutedTool(toolId: string): boolean {
  return ROUTED_TOOL_SETS.some((set) => set.has(toolId));
}

async function dispatchTool(ctx: ProcessContext): Promise<ProcessedFile[]> {
  if (PDF_TOOLS.has(ctx.toolId)) {
    const { processPdfTool } = await import('@/lib/processors/pdf');
    return await processPdfTool(ctx);
  }

  if (ctx.toolId === 'hwp-hwpx') {
    const { processHwpConversion } = await import('@/lib/processors/hwp-converter');
    return await processHwpConversion(ctx);
  }

  if (ctx.toolId === 'hwp-to-pdf') {
    const { processHwpToPdf } = await import('@/lib/processors/hwp-pdf');
    return await processHwpToPdf(ctx);
  }

  if (HANGUL_TOOLS.has(ctx.toolId)) {
    const { processHwpxTool } = await import('@/lib/processors/hwpx');
    return await processHwpxTool(ctx);
  }

  if (IMAGE_TOOLS.has(ctx.toolId)) {
    const { processImageTool } = await import('@/lib/processors/image');
    return await processImageTool(ctx);
  }

  if (OCR_TOOLS.has(ctx.toolId)) {
    const { processOcrTool } = await import('@/lib/processors/ocr');
    return await processOcrTool(ctx);
  }

  if (MEDIA_TOOLS.has(ctx.toolId)) {
    const { processMediaTool } = await import('@/lib/processors/media');
    return await processMediaTool(ctx);
  }

  if (DATA_TOOLS.has(ctx.toolId)) {
    const { processDataTool } = await import('@/lib/processors/data');
    return await processDataTool(ctx);
  }

  if (WEB_TOOLS.has(ctx.toolId)) {
    const { processWebTool } = await import('@/lib/processors/web');
    return await processWebTool(ctx);
  }

  throw new Error('Unsupported tool.');
}

async function runEachFile(ctx: ProcessContext): Promise<ProcessedFile[]> {
  const results: ProcessedFile[] = [];
  const count = ctx.files.length;
  for (let index = 0; index < count; index += 1) {
    ctx.signal?.throwIfAborted();
    results.push(
      ...(await dispatchTool({
        ...ctx,
        files: [ctx.files[index]],
        onProgress: (progress) =>
          ctx.onProgress({ percent: ((index + Math.min(100, progress.percent) / 100) / count) * 100, stage: progress.stage }),
      })),
    );
  }
  return results;
}

function abortError() {
  return new DOMException('The operation was aborted.', 'AbortError');
}

/**
 * Runs a tool. When `ctx.signal` aborts, the returned promise rejects right
 * away with an AbortError; ffmpeg jobs are terminated, and other processors
 * finish in the background with their output discarded.
 */
export async function runTool(ctx: ProcessContext): Promise<ProcessedFile[]> {
  const { signal } = ctx;
  if (signal?.aborted) {
    throw abortError();
  }

  const work = PER_FILE_TOOLS.has(ctx.toolId) && ctx.files.length > 1 ? runEachFile(ctx) : dispatchTool(ctx);
  if (!signal) {
    return await work;
  }

  return await new Promise<ProcessedFile[]>((resolve, reject) => {
    const onAbort = () => {
      if (MEDIA_TOOLS.has(ctx.toolId)) {
        void import('@/lib/processors/ffmpeg-client').then(({ terminateFfmpeg }) => terminateFfmpeg());
      }
      reject(abortError());
    };
    signal.addEventListener('abort', onAbort, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
  });
}
