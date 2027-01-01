'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  X, ChevronLeft, ChevronRight, Download, ExternalLink, ZoomIn, ZoomOut,
  RotateCw, Maximize2, Link as LinkIcon, Globe, Star, Loader2,
} from 'lucide-react';
import { driveApi } from '@/app/lib/driveClient';
import { categoryOf } from '@/app/lib/fileTypes';
import { formatFileSize } from '@/utils/formatFileSize';
import { FileTypeIcon } from './fileIcons';
import TextPreview from './preview/TextPreview';
import useDialog from '@/app/hooks/useDialog';
import useThumbnail from '@/app/hooks/useThumbnail';

const ZOOM_MIN = 0.2;
const ZOOM_MAX = 8;

function IconButton({ title, onClick, disabled, children }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} title={title} aria-label={title} className="btn btn-neutral btn-icon">
      {children}
    </button>
  );
}

function FilmThumb({ file, scope }) {
  const { ref, thumb } = useThumbnail(file, scope);
  return (
    <span ref={ref} className="flex size-full items-center justify-center">
      {thumb ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={thumb} alt="" className="size-full object-cover" decoding="async" />
      ) : (
        <FileTypeIcon name={file.name} mime={file.mime} size={18} />
      )}
    </span>
  );
}

// `index` is owned by the caller: the open file lives in the URL, so flipping
// through the filmstrip has to travel back up rather than be held here.
export default function PreviewModal({
  scope,
  files,
  index,
  onIndexChange,
  onClose,
  onDownload,
  onCopyLink,
  onCopyDriveLink,
  onToggleStar,
  isStarred,
}) {
  const [url, setUrl] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Image viewport transform
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragState = useRef(null);
  const stageRef = useRef(null);
  const dialogRef = useDialog(true, onClose);

  // Presigned URLs are short-lived but stable within a session; caching avoids
  // re-signing every time the user flips back and forth.
  const urlCache = useRef(new Map());

  const file = files[index];
  const cat = file ? categoryOf(file.mime || '', file.name) : null;
  const isImage = cat === 'image';

  const resetView = useCallback(() => {
    setZoom(1);
    setRotation(0);
    setPan({ x: 0, y: 0 });
  }, []);

  useEffect(() => {
    resetView();
  }, [index, resetView]);

  const resolveUrl = useCallback(
    async (target) => {
      if (!target) return null;
      const cached = urlCache.current.get(target.key);
      if (cached) return cached;
      const res = await driveApi.previewUrl(scope, target.key);
      urlCache.current.set(target.key, res.url);
      return res.url;
    },
    [scope],
  );

  useEffect(() => {
    if (!file) return undefined;
    let cancelled = false;
    setLoading(true);
    setError(null);

    resolveUrl(file)
      .then((resolved) => {
        if (cancelled) return;
        setUrl(resolved);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err);
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [file, resolveUrl]);

  // Warm the neighbours so arrow-key browsing feels instant.
  useEffect(() => {
    for (const neighbour of [files[index + 1], files[index - 1]]) {
      if (neighbour) resolveUrl(neighbour).catch(() => {});
    }
  }, [index, files, resolveUrl]);

  const next = useCallback(
    () => onIndexChange(Math.min(index + 1, files.length - 1)),
    [onIndexChange, index, files.length],
  );
  const prev = useCallback(() => onIndexChange(Math.max(index - 1, 0)), [onIndexChange, index]);

  const zoomBy = useCallback((factor) => {
    setZoom((z) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z * factor)));
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      // The player uses the arrow keys to seek.
      if (['INPUT', 'TEXTAREA', 'VIDEO', 'AUDIO'].includes(e.target?.tagName)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      switch (e.key) {
        case 'ArrowRight': next(); break;
        case 'ArrowLeft': prev(); break;
        case '+': case '=': if (isImage) { e.preventDefault(); zoomBy(1.25); } break;
        case '-': case '_': if (isImage) { e.preventDefault(); zoomBy(0.8); } break;
        case '0': if (isImage) { e.preventDefault(); resetView(); } break;
        case 'r': case 'R': if (isImage) { e.preventDefault(); setRotation((d) => (d + 90) % 360); } break;
        case 'd': case 'D': if (file) { e.preventDefault(); onDownload?.(file); } break;
        default: break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [next, prev, isImage, zoomBy, resetView, file, onDownload]);

  // React attaches wheel listeners as passive, where preventDefault is ignored.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || !isImage) return undefined;
    const onWheel = (e) => {
      e.preventDefault();
      zoomBy(e.deltaY < 0 ? 1.12 : 1 / 1.12);
    };
    stage.addEventListener('wheel', onWheel, { passive: false });
    return () => stage.removeEventListener('wheel', onWheel);
  }, [isImage, zoomBy]);

  // Keep the open file in view in the filmstrip.
  useEffect(() => {
    dialogRef.current?.querySelector('[data-film-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [index, dialogRef]);

  const onPointerDown = (e) => {
    if (!isImage || zoom <= 1) return;
    dragState.current = { startX: e.clientX, startY: e.clientY, originX: pan.x, originY: pan.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e) => {
    const state = dragState.current;
    if (!state) return;
    setPan({ x: state.originX + (e.clientX - state.startX), y: state.originY + (e.clientY - state.startY) });
  };

  const endDrag = (e) => {
    if (!dragState.current) return;
    dragState.current = null;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
  };

  const filmstrip = useMemo(() => (files.length > 1 ? files : []), [files]);

  if (!file) return null;

  const publicUrl = file.url || null;
  // `isStarred` is a predicate, not a boolean, so the icon tracks the file the
  // viewer is currently on rather than the one it opened with.
  const starActive = typeof isStarred === 'function' ? isStarred(file) : Boolean(isStarred);

  return (
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={file.name}
        className="animate-fade-in fixed inset-0 z-[60] flex flex-col bg-black/95 outline-none"
      >
        {/* Header */}
        <div className="grid shrink-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-b border-line px-3 py-2 md:flex md:gap-3 md:px-4">
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-sm font-semibold" title={file.name}>{file.name}</h2>
            <div className="truncate text-xs text-ink-muted">
              {formatFileSize(file.size)} · {cat}
              {files.length > 1 && ` · ${index + 1} of ${files.length}`}
            </div>
          </div>

          {isImage && (
            <div role="group" aria-label="Image view" className="hidden items-center gap-1 lg:flex">
              <IconButton title="Zoom out (−)" onClick={() => zoomBy(0.8)} disabled={zoom <= ZOOM_MIN}>
                <ZoomOut aria-hidden />
              </IconButton>
              <span className="w-12 text-center text-xs tabular-nums text-ink-muted">
                {Math.round(zoom * 100)}%
              </span>
              <IconButton title="Zoom in (+)" onClick={() => zoomBy(1.25)} disabled={zoom >= ZOOM_MAX}>
                <ZoomIn aria-hidden />
              </IconButton>
              <IconButton title="Rotate (R)" onClick={() => setRotation((d) => (d + 90) % 360)}>
                <RotateCw aria-hidden />
              </IconButton>
              <IconButton title="Reset view (0)" onClick={resetView}>
                <Maximize2 aria-hidden />
              </IconButton>
            </div>
          )}

          <div className="col-span-2 row-start-2 flex items-center gap-1">
            <IconButton title="Previous (←)" onClick={prev} disabled={index === 0}>
              <ChevronLeft aria-hidden />
            </IconButton>
            <IconButton title="Next (→)" onClick={next} disabled={index === files.length - 1}>
              <ChevronRight aria-hidden />
            </IconButton>

            {onToggleStar && (
              <IconButton title={starActive ? 'Remove star' : 'Star'} onClick={() => onToggleStar(file)}>
                <Star aria-hidden className={starActive ? 'fill-warn text-warn' : ''} />
              </IconButton>
            )}
            {onCopyDriveLink && (
              <IconButton title="Copy link to this file" onClick={() => onCopyDriveLink(file)}>
                <LinkIcon aria-hidden />
              </IconButton>
            )}
            {publicUrl && onCopyLink && (
              <IconButton title="Copy public CDN link" onClick={() => onCopyLink(publicUrl)}>
                <Globe aria-hidden />
              </IconButton>
            )}
            <IconButton title="Download (D)" onClick={() => onDownload?.(file)}>
              <Download aria-hidden />
            </IconButton>
            {url && (
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                title="Open in new tab"
                aria-label="Open in new tab"
                className="btn btn-neutral btn-icon hidden sm:inline-flex"
              >
                <ExternalLink aria-hidden />
              </a>
            )}
          </div>
          <div className="col-start-2 row-start-1">
            <IconButton title="Close (Esc)" onClick={onClose}>
              <X aria-hidden />
            </IconButton>
          </div>
        </div>

        {/* Stage */}
        <div
          ref={stageRef}
          className="relative min-h-0 flex-1 overflow-hidden"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          style={{ cursor: isImage && zoom > 1 ? (dragState.current ? 'grabbing' : 'grab') : 'default' }}
        >
          {loading && (
            <div role="status" className="flex h-full items-center justify-center gap-2 text-sm text-ink-muted">
              <Loader2 size={16} aria-hidden className="animate-spin" /> Loading preview…
            </div>
          )}
          {error && (
            <div role="alert" className="flex h-full items-center justify-center text-sm text-danger">
              The preview could not be loaded.
            </div>
          )}
          {!loading && !error && url && (
            <PreviewContent
              cat={cat}
              file={file}
              url={url}
              zoom={zoom}
              rotation={rotation}
              pan={pan}
              onResetView={resetView}
              onZoomToggle={() => (zoom === 1 ? setZoom(2) : resetView())}
              onDownload={onDownload}
            />
          )}
        </div>

        {/* Filmstrip */}
        {filmstrip.length > 1 && (
          <div role="group" aria-label="Files in this folder" className="custom-scrollbar flex shrink-0 gap-2 overflow-x-auto border-t border-line px-3 py-2">
            {filmstrip.map((f, i) => (
              <button
                key={f.key}
                type="button"
                onClick={() => onIndexChange(i)}
                title={f.name}
                aria-label={f.name}
                aria-current={i === index || undefined}
                data-film-current={i === index || undefined}
                className={`flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border transition-opacity ${
                  i === index ? 'border-accent ring-1 ring-accent' : 'border-line opacity-60 hover:opacity-100 focus-visible:opacity-100'
                }`}
              >
                <FilmThumb file={f} scope={scope} />
              </button>
            ))}
          </div>
        )}
      </div>
  );
}

function PreviewContent({ cat, file, url, zoom, rotation, pan, onZoomToggle, onDownload }) {
  if (cat === 'image') {
    return (
      <div className="flex h-full w-full items-center justify-center overflow-hidden p-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={url}
          alt={file.name}
          draggable={false}
          onDoubleClick={onZoomToggle}
          className="max-h-full max-w-full select-none object-contain"
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom}) rotate(${rotation}deg)`,
            transition: 'transform 120ms ease-out',
          }}
        />
      </div>
    );
  }

  if (cat === 'video') {
    return (
      <div className="flex h-full w-full items-center justify-center bg-black p-4">
        {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
        <video src={url} aria-label={file.name} controls autoPlay className="max-h-full max-w-full" />
      </div>
    );
  }

  if (cat === 'audio') {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-4 p-6">
        <div className="flex h-28 w-28 items-center justify-center rounded-2xl border border-line bg-surface">
          <FileTypeIcon name={file.name} mime={file.mime} size={48} />
        </div>
        <p className="max-w-md truncate text-sm text-ink-muted">{file.name}</p>
        {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
        <audio src={url} aria-label={file.name} controls autoPlay className="w-full max-w-md" />
      </div>
    );
  }

  if (cat === 'pdf') {
    return <iframe src={url} title={file.name} className="h-full w-full bg-white" />;
  }

  if (cat === 'doc') {
    return <DocPreview url={url} name={file.name} onDownload={() => onDownload?.(file)} />;
  }

  if (cat === 'text') {
    return <TextPreview url={url} name={file.name} />;
  }

  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-4 p-6 text-sm text-ink-muted">
      <FileTypeIcon name={file.name} mime={file.mime} size={44} />
      <p>No inline preview for this file type.</p>
      <button type="button" onClick={() => onDownload?.(file)} className="btn btn-primary">
        <Download aria-hidden /> Download
      </button>
    </div>
  );
}

// Office documents render through Google's viewer, which needs a publicly
// fetchable URL — private-bucket presigned URLs work because they carry auth in
// the query string.
function DocPreview({ url, name, onDownload }) {
  const [failed, setFailed] = useState(false);
  if (!url) return null;

  if (failed) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-3 text-sm text-ink-muted">
        <p>This document could not be rendered inline.</p>
        <button type="button" onClick={onDownload} className="btn btn-neutral">
          <Download aria-hidden /> Download instead
        </button>
      </div>
    );
  }

  return (
    <iframe
      src={`https://docs.google.com/viewer?url=${encodeURIComponent(url)}&embedded=true`}
      title={name}
      className="h-full w-full bg-white"
      sandbox="allow-scripts allow-same-origin allow-popups allow-forms"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}
