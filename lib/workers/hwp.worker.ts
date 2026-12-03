import type { HwpDocument } from '@rhwp/core';
import { canRunEngine, ENGINE_LOAD_ERROR, loadEngine, openError, UNSUPPORTED_BROWSER_ERROR } from '@/lib/workers/rhwp-engine';

export type HwpWorkerMessage =
  | { kind: 'ready' }
  | { kind: 'converted'; index: number; format: 'hwp' | 'hwpx'; bytes: ArrayBuffer; lossCount: number }
  | { kind: 'failed'; index: number; error: string }
  | { kind: 'fatal'; error: string }
  | { kind: 'done' };

const worker = self as unknown as DedicatedWorkerGlobalScope;

function post(message: HwpWorkerMessage, transfer: Transferable[] = []) {
  worker.postMessage(message, transfer);
}

async function convert(files: File[], Document: typeof HwpDocument) {
  for (const [index, file] of files.entries()) {
    let document: HwpDocument;
    try {
      document = new Document(new Uint8Array(await file.arrayBuffer()));
    } catch (cause) {
      post({ kind: 'failed', index, error: openError(cause) });
      continue;
    }

    try {
      const source = document.getSourceFormat();
      if (source !== 'hwp' && source !== 'hwpx') {
        post({ kind: 'failed', index, error: 'Select an HWP or HWPX document.' });
        continue;
      }

      const format = source === 'hwp' ? 'hwpx' : 'hwp';
      const result = format === 'hwp' ? document.exportHwpWithReport() : document.exportHwpxWithReport();
      try {
        const { losses } = JSON.parse(result.contentLoss()) as { losses: unknown[] };
        const bytes = result.takeBytes();
        // wasm-bindgen returns a standalone Uint8Array from takeBytes().
        const buffer = bytes.buffer as ArrayBuffer;
        post({ kind: 'converted', index, format, bytes: buffer, lossCount: losses.length }, [buffer]);
      } finally {
        result.free();
      }
    } catch {
      post({ kind: 'failed', index, error: 'Could not save the converted Hangul document.' });
    } finally {
      document.free();
    }
  }
  post({ kind: 'done' });
}

worker.onmessage = async ({ data }: MessageEvent<File[]>) => {
  if (!canRunEngine()) {
    post({ kind: 'fatal', error: UNSUPPORTED_BROWSER_ERROR });
    return;
  }

  let Document: typeof HwpDocument;
  try {
    Document = await loadEngine(worker);
  } catch {
    post({ kind: 'fatal', error: ENGINE_LOAD_ERROR });
    return;
  }

  post({ kind: 'ready' });
  await convert(data, Document).catch(() => post({ kind: 'fatal', error: 'The background worker stopped unexpectedly.' }));
};
