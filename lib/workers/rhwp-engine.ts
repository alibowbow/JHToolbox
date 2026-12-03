import type { HwpDocument } from '@rhwp/core';

/**
 * Loads the rhwp HWP/HWPX engine inside a dedicated worker. The engine files
 * are copied to /rhwp/ by scripts/copy-rhwp-assets.mjs, and the WASM binary is
 * served gzipped to stay within static-host file size limits.
 */

export const ENGINE_LOAD_ERROR = 'Could not load the Hangul conversion engine. Please try again.';
export const UNSUPPORTED_BROWSER_ERROR = 'This browser cannot run the Hangul conversion engine. Try an updated browser.';

export function canRunEngine(): boolean {
  return typeof OffscreenCanvas !== 'undefined' && typeof DecompressionStream !== 'undefined';
}

export async function loadEngine(scope: DedicatedWorkerGlobalScope): Promise<typeof HwpDocument> {
  const assetUrl = new URL('/rhwp/', scope.location.origin);
  const moduleUrl = new URL('rhwp.js', assetUrl).href;
  const [engine, response] = await Promise.all([
    import(/* webpackIgnore: true */ moduleUrl) as Promise<typeof import('@rhwp/core')>,
    fetch(new URL('rhwp_bg.wasm.gz', assetUrl)),
  ]);
  if (!response.ok || !response.body) throw new Error(ENGINE_LOAD_ERROR);

  // rhwp lays out text with widths measured by the host, so it must use the
  // same fonts the page is later drawn with.
  const canvas = new OffscreenCanvas(1, 1).getContext('2d');
  if (!canvas) throw new Error('Canvas unavailable.');
  let currentFont = '';
  Object.assign(globalThis, {
    measureTextWidth(font: string, text: string) {
      if (font !== currentFont) {
        canvas.font = font;
        currentFont = font;
      }
      return canvas.measureText(text).width;
    },
  });

  const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
  await engine.default({ module_or_path: await new Response(stream).arrayBuffer() });
  return engine.HwpDocument;
}

/** User-facing message for a document the engine refused to open. */
export function openError(cause: unknown): string {
  if (/password|encrypted|암호/i.test(String(cause))) {
    return 'Password-protected Hangul documents need to be unlocked before conversion.';
  }
  return 'Could not open this HWP or HWPX document. It may be damaged or unsupported.';
}
