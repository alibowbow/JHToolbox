import type { HwpDocument } from '@rhwp/core';
import { canRunEngine, ENGINE_LOAD_ERROR, loadEngine, openError, UNSUPPORTED_BROWSER_ERROR } from '@/lib/workers/rhwp-engine';

/**
 * Lays out HWP/HWPX documents and draws their pages as SVG, one request at a
 * time, so the page the main thread is rasterizing is the only one in memory.
 */

export type HwpRenderRequest = { type: 'open'; file: File } | { type: 'page'; page: number } | { type: 'close' };

export type HwpRenderReply =
  | { type: 'opened'; pageCount: number }
  | { type: 'page'; svg: string; widthPx: number; heightPx: number }
  | { type: 'closed' }
  | { type: 'error'; error: string; fatal: boolean };

const PAGE_RENDER_ERROR = 'Could not draw a page of this Hangul document.';

const worker = self as unknown as DedicatedWorkerGlobalScope;
let engine: Promise<typeof HwpDocument> | undefined;
let openDocument: HwpDocument | undefined;

function reply(message: HwpRenderReply) {
  worker.postMessage(message);
}

function closeOpenDocument() {
  openDocument?.free();
  openDocument = undefined;
}

async function open(file: File) {
  closeOpenDocument();
  if (!canRunEngine()) {
    reply({ type: 'error', error: UNSUPPORTED_BROWSER_ERROR, fatal: true });
    return;
  }

  let Document: typeof HwpDocument;
  try {
    engine ??= loadEngine(worker);
    Document = await engine;
  } catch {
    engine = undefined;
    reply({ type: 'error', error: ENGINE_LOAD_ERROR, fatal: true });
    return;
  }

  try {
    openDocument = new Document(new Uint8Array(await file.arrayBuffer()));
  } catch (cause) {
    reply({ type: 'error', error: openError(cause), fatal: false });
    return;
  }

  const pageCount = openDocument.pageCount();
  if (pageCount < 1) {
    closeOpenDocument();
    reply({ type: 'error', error: openError('empty document'), fatal: false });
    return;
  }
  reply({ type: 'opened', pageCount });
}

function renderPage(page: number) {
  if (!openDocument) {
    reply({ type: 'error', error: PAGE_RENDER_ERROR, fatal: false });
    return;
  }
  try {
    // Page sizes are CSS pixels at 96 DPI.
    const { width, height } = JSON.parse(openDocument.getPageInfo(page)) as { width: number; height: number };
    reply({ type: 'page', svg: openDocument.renderPageSvg(page), widthPx: width, heightPx: height });
  } catch {
    reply({ type: 'error', error: PAGE_RENDER_ERROR, fatal: false });
  }
}

worker.onmessage = async ({ data }: MessageEvent<HwpRenderRequest>) => {
  if (data.type === 'open') {
    await open(data.file);
  } else if (data.type === 'page') {
    renderPage(data.page);
  } else {
    closeOpenDocument();
    reply({ type: 'closed' });
  }
};
