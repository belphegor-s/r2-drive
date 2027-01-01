// Downscaled image thumbnails.
//
// The private bucket serves images through presigned URLs, whose query string
// changes on every request — so the browser HTTP cache never hits and the full
// original would be re-downloaded on every visit to a folder. Public images have
// a stable URL, but decoding dozens of full-size photos for 200px tiles is what
// makes a grid stutter. Both are rendered once and kept in IndexedDB.
import { drawToThumbnail, canvasToBlob } from './thumbs';

// Vector and exotic formats: createImageBitmap either refuses them or the
// browser cannot decode them at all. Callers fall back to the plain icon.
const UNRENDERABLE = new Set(['svg', 'heic', 'heif', 'avif']);

export function isRenderableImage(name = '') {
  const dot = name.lastIndexOf('.');
  const ext = dot >= 0 ? name.slice(dot + 1).toLowerCase() : '';
  return !UNRENDERABLE.has(ext);
}

/**
 * Fetch an image and re-encode it as a small JPEG.
 * @param {string} url
 * @param {{ signal?: AbortSignal, cache?: RequestCache }} options
 * @returns {Promise<Blob>}
 */
export async function renderImageThumbnail(url, { signal, cache } = {}) {
  const res = await fetch(url, { signal, cache });
  if (!res.ok) throw new Error(`Image fetch failed (${res.status})`);

  const blob = await res.blob();
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

  let bitmap;
  try {
    bitmap = await createImageBitmap(blob);
  } catch {
    throw new Error('Image could not be decoded');
  }

  try {
    const { canvas, ctx } = drawToThumbnail(bitmap.width, bitmap.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await canvasToBlob(canvas);
  } finally {
    bitmap.close?.();
  }
}
