// Shared plumbing for file thumbnails (PDF first pages and images).

export const TARGET_WIDTH = 400; // rendered px; tiles are ~200 CSS px, crisp at 2x
const TARGET_HEIGHT = 300; // tiles are 4:3, so a wide panorama is bounded by height
export const JPEG_QUALITY = 0.72;

// Rendering means downloading the whole object. Above these we keep the icon.
export const MAX_PDF_BYTES = 30 * 1024 * 1024;
export const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
// A public image this small is cheaper to show as it is than to re-encode.
export const DIRECT_IMAGE_BYTES = 64 * 1024;

// Each job downloads a file and decodes it; three at a time fills a screen of
// photos quickly while the grid stays responsive.
const MAX_CONCURRENT = 3;
let active = 0;
const queue = [];

function pump() {
  while (active < MAX_CONCURRENT && queue.length) {
    const job = queue.shift();
    if (job.signal?.aborted) {
      // Must settle: skipping it would leave the caller's promise pending
      // forever, and with it the tile's loading state.
      job.reject(new DOMException('Aborted', 'AbortError'));
      continue;
    }
    active += 1;
    job
      .run()
      .then(job.resolve, job.reject)
      .finally(() => {
        active -= 1;
        pump();
      });
  }
}

/** Queue a thumbnail render behind the global concurrency limit. */
export function enqueueRender(run, signal) {
  return new Promise((resolve, reject) => {
    queue.push({ run, resolve, reject, signal });
    pump();
  });
}

/** Canvas just large enough to cover a tile, preserving aspect, on opaque white. */
export function drawToThumbnail(width, height) {
  const scale = Math.min(1, Math.max(TARGET_WIDTH / width, TARGET_HEIGHT / height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));

  const ctx = canvas.getContext('2d', { alpha: false });
  ctx.imageSmoothingQuality = 'high';
  // Transparent sources (PNG, PDF pages) would otherwise composite onto black.
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  return { canvas, ctx };
}

/** Encode as JPEG. A Blob is a quarter smaller than a base64 data URL. */
export async function canvasToBlob(canvas) {
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY));
  // Free the backing store immediately; grids can hold a lot of these.
  canvas.width = 0;
  canvas.height = 0;
  if (!blob) throw new Error('Thumbnail could not be encoded');
  return blob;
}
