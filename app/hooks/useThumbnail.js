'use client';

import { useEffect, useRef, useState } from 'react';
import { driveApi } from '@/app/lib/driveClient';
import { categoryOf } from '@/app/lib/fileTypes';
import { isRenderableImage } from '@/app/lib/imageThumb';
import { enqueueRender, MAX_PDF_BYTES, MAX_IMAGE_BYTES, DIRECT_IMAGE_BYTES } from '@/app/lib/thumbs';
import { getThumb, putThumb, pruneThumbs } from '@/app/lib/thumbStore';

// Failures are remembered for the session so a broken, encrypted or undecodable
// file is not re-downloaded every time its tile scrolls back into view.
const failed = new Map(); // key -> 'locked' | 'error'

/** How a file gets its thumbnail: rendered here, straight from its URL, or not at all. */
function planFor(file) {
  const cat = file ? categoryOf(file.mime || '', file.name) : null;
  if (cat === 'pdf') return { render: file.size > MAX_PDF_BYTES ? null : 'pdf', direct: null };
  if (cat !== 'image') return { render: null, direct: null };

  const url = file.url || null;
  // Small enough already, or a format only an <img> can show.
  if (url && (file.size <= DIRECT_IMAGE_BYTES || !isRenderableImage(file.name))) return { render: null, direct: url };
  if (file.size > MAX_IMAGE_BYTES || !isRenderableImage(file.name)) return { render: null, direct: null };
  return { render: 'image', direct: url };
}

/**
 * Lazily produce a thumbnail for a file. Put `ref` on the element that shows it.
 *
 * Work only starts once that element is near the viewport, and only after the
 * IndexedDB cache misses. Renderers are imported on demand so a folder with no
 * PDFs never pays for pdf.js.
 *
 * @param {{key: string, size: number, name: string, mime?: string, url: string|null}|null} file
 *   null turns the hook off
 * @param {string} scope
 * @returns {{ ref, thumb: string|null, loading: boolean, locked: boolean }}
 */
export default function useThumbnail(file, scope) {
  const ref = useRef(null);
  const [thumb, setThumb] = useState(null);
  const [loading, setLoading] = useState(false);
  const [locked, setLocked] = useState(false);

  const { render: kind, direct } = planFor(file);
  const key = file?.key;
  const size = file?.size;
  const publicUrl = file?.url || null;

  useEffect(() => {
    setThumb(null);
    setLoading(false);
    setLocked(false);

    if (!key) return undefined;
    if (!kind) {
      setThumb(direct);
      return undefined;
    }

    // A public image that could not be rendered (CORS, odd encoding) can still
    // be shown by the browser itself.
    const giveUp = () => {
      if (failed.get(key) === 'locked') setLocked(true);
      else setThumb(direct);
    };
    if (failed.has(key)) {
      giveUp();
      return undefined;
    }

    const el = ref.current;
    if (!el) return undefined;

    const controller = new AbortController();
    let cancelled = false;
    let objectUrl = null;

    const show = (image) => {
      if (typeof image !== 'string') objectUrl = URL.createObjectURL(image);
      setThumb(objectUrl || image);
    };

    const start = async () => {
      const cached = await getThumb(key, size);
      if (cancelled) return;
      if (cached) {
        show(cached);
        return;
      }

      setLoading(true);
      try {
        const blob = await enqueueRender(async () => {
          // Private objects have no public URL; sign one on demand. Signing is
          // local to the server — it costs no R2 operation.
          const url = publicUrl || (await driveApi.previewUrl(scope, key)).url;
          if (cancelled) throw new DOMException('Aborted', 'AbortError');

          const render =
            kind === 'pdf'
              ? (await import('@/app/lib/pdfThumb')).renderPdfThumbnail
              : (await import('@/app/lib/imageThumb')).renderImageThumbnail;

          // A presigned URL never repeats, so caching the original is waste.
          return render(url, { signal: controller.signal, cache: publicUrl ? 'default' : 'no-store' });
        }, controller.signal);

        // Worth keeping even if the tile has gone: the download is paid for.
        putThumb(key, size, blob).then(pruneThumbs);
        if (!cancelled) show(blob);
      } catch (err) {
        if (err?.name === 'AbortError') return;
        // An encrypted PDF is expected, not a fault — the tile shows a lock.
        const isLocked = err?.name === 'PasswordException';
        failed.set(key, isLocked ? 'locked' : 'error');
        if (!isLocked) console.warn('[thumb] failed for', key, err);
        if (!cancelled) giveUp();
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    // Render a little before the tile is on screen so scrolling feels seamless.
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          observer.disconnect();
          start();
        }
      },
      { rootMargin: '300px' },
    );
    observer.observe(el);

    return () => {
      cancelled = true;
      observer.disconnect();
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [kind, direct, key, size, publicUrl, scope]);

  return { ref, thumb, loading, locked };
}
