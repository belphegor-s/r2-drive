'use client';

import { useEffect, useState } from 'react';
import { format } from 'date-fns';
import { AnimatePresence } from 'framer-motion';
import * as m from 'framer-motion/m';
import { X, Download, Pencil, Star, Link as LinkIcon, Eye } from 'lucide-react';
import useDialog from '@/app/hooks/useDialog';
import useMediaQuery from '@/app/hooks/useMediaQuery';
import { driveApi } from '@/app/lib/driveClient';
import { categoryOf } from '@/app/lib/fileTypes';
import { formatFileSize } from '@/utils/formatFileSize';
import { FolderIcon, FileTypeIcon } from './fileIcons';

function Field({ label, value, mono = false }) {
  if (value === null || value === undefined || value === '') return null;
  return (
    <div className="flex gap-3 py-2 text-xs">
      <dt className="w-20 shrink-0 text-ink-faint">{label}</dt>
      <dd className={`min-w-0 flex-1 select-text break-words text-ink ${mono ? 'font-mono' : ''}`}>{value}</dd>
    </div>
  );
}

function Header({ onClose }) {
  return (
    <div className="flex h-12 shrink-0 items-center justify-between border-b border-line pl-4 pr-1.5">
      <h2 className="text-sm font-semibold">Details</h2>
      <button type="button" onClick={onClose} className="btn btn-ghost btn-icon" aria-label="Close details">
        <X aria-hidden />
      </button>
    </div>
  );
}

function Body({
  target, isFile, file, category, thumb, meta, selectionCount, selectionBytes,
  onPreview, onDownload, onRename, onCopyLink, onToggleStar, isStarred,
}) {
  if (!target) {
    return selectionCount > 1 ? (
      <div className="space-y-1 text-sm">
        <p className="font-medium text-ink">{selectionCount} items selected</p>
        <p className="text-sm text-ink-muted">{formatFileSize(selectionBytes)} total</p>
      </div>
    ) : (
      <p className="pt-8 text-center text-sm text-ink-muted">Select an item to see its details.</p>
    );
  }

  return (
    <>
      <div className="mb-4 flex aspect-video items-center justify-center overflow-hidden rounded-xl border border-line bg-sunken">
        {thumb ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumb} alt="" className="h-full w-full object-contain" />
        ) : target.kind === 'folder' ? (
          <FolderIcon size={44} />
        ) : (
          <FileTypeIcon name={target.item.name} mime={target.item.mime} size={40} />
        )}
      </div>

      <h3 className="break-words text-sm font-semibold text-ink">{target.item.name}</h3>
      <p className="mt-0.5 text-xs capitalize text-ink-muted">
        {target.kind === 'folder' ? 'Folder' : category}
      </p>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {isFile && (
          <>
            <button type="button" onClick={() => onPreview?.(target.item)} className="btn btn-neutral btn-sm">
              <Eye aria-hidden /> Preview
            </button>
            <button type="button" onClick={() => onDownload?.(target.item)} className="btn btn-neutral btn-sm">
              <Download aria-hidden /> Download
            </button>
          </>
        )}
        <button type="button" onClick={() => onRename?.(target)} className="btn btn-neutral btn-sm">
          <Pencil aria-hidden /> Rename
        </button>
        <button type="button" onClick={() => onToggleStar?.(target)} className="btn btn-neutral btn-sm">
          <Star aria-hidden className={isStarred ? 'fill-warn text-warn' : ''} />
          {isStarred ? 'Remove star' : 'Star'}
        </button>
        {isFile && (meta?.url || target.item.url) && (
          <button type="button" onClick={() => onCopyLink?.(meta?.url || target.item.url)} className="btn btn-neutral btn-sm">
            <LinkIcon aria-hidden /> Copy link
          </button>
        )}
      </div>

      <dl className="mt-4 divide-y divide-line border-t border-line">
        <Field
          label="Location"
          value={
            target.kind === 'folder'
              // A folder's own prefix includes its name — show where it sits.
              ? target.item.prefix.split('/').slice(0, -1).join('/') || 'Drive root'
              : meta?.folder || file?.folder || 'Drive root'
          }
        />
        {isFile && <Field label="Size" value={formatFileSize(meta?.size ?? file.size)} />}
        {isFile && (
          <Field
            label="Modified"
            value={
              (meta?.lastModified || file.lastModified)
                ? format(new Date(meta?.lastModified || file.lastModified), 'PPpp')
                : null
            }
          />
        )}
        {isFile && <Field label="Type" value={meta?.mime || file.mime} mono />}
        {isFile && <Field label="ETag" value={meta?.etag} mono />}
        {isFile && <Field label="Storage" value={meta?.storageClass} />}
        {isFile && <Field label="Key" value={meta?.key || file.key} mono />}
      </dl>
    </>
  );
}

export default function DetailsPanel({
  open,
  scope,
  target,          // { kind, item, id } | null
  selectionCount,
  selectionBytes,
  onClose,
  onPreview,
  onDownload,
  onRename,
  onCopyLink,
  onToggleStar,
  isStarred,
}) {
  const [meta, setMeta] = useState(null);
  const [thumb, setThumb] = useState(null);

  // A column beside the grid when there is room, otherwise a modal sheet.
  const isWide = useMediaQuery('(min-width: 64rem)');
  const sheetRef = useDialog(open && !isWide, onClose);

  const isFile = target?.kind === 'file';
  const file = isFile ? target.item : null;
  const category = file ? categoryOf(file.mime || '', file.name) : null;

  // Object metadata is one HEAD request, so only fetch it for a single file.
  useEffect(() => {
    setMeta(null);
    if (!open || !isFile || !file?.key) return undefined;

    let cancelled = false;
    driveApi
      .meta(scope, file.key)
      .then((res) => !cancelled && setMeta(res))
      .catch(() => !cancelled && setMeta(null));
    return () => {
      cancelled = true;
    };
  }, [open, isFile, file?.key, scope]);

  // Private buckets have no public URL, so an image thumbnail needs a signed one.
  useEffect(() => {
    setThumb(null);
    if (!open || category !== 'image' || !file?.key) return undefined;
    if (file.url) {
      setThumb(file.url);
      return undefined;
    }

    let cancelled = false;
    driveApi
      .previewUrl(scope, file.key)
      .then((res) => !cancelled && setThumb(res.url))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open, category, file?.key, file?.url, scope]);

  const body = (
    <Body
      target={target}
      isFile={isFile}
      file={file}
      category={category}
      thumb={thumb}
      meta={meta}
      selectionCount={selectionCount}
      selectionBytes={selectionBytes}
      onPreview={onPreview}
      onDownload={onDownload}
      onRename={onRename}
      onCopyLink={onCopyLink}
      onToggleStar={onToggleStar}
      isStarred={isStarred}
    />
  );

  if (isWide) {
    return (
      <AnimatePresence>
        {open && (
          <m.aside
            aria-label="Details"
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: 300, opacity: 1 }}
            exit={{ width: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="shrink-0 overflow-hidden border-l border-line bg-surface"
          >
            <div className="flex h-full w-[300px] flex-col">
              <Header onClose={onClose} />
              <div className="custom-scrollbar flex-1 overflow-y-auto p-4">{body}</div>
            </div>
          </m.aside>
        )}
      </AnimatePresence>
    );
  }

  return (
    <AnimatePresence>
      {open && (
        <m.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="fixed inset-0 z-[60] flex items-end bg-black/65 lg:hidden"
          onMouseDown={(e) => e.target === e.currentTarget && onClose()}
        >
          <m.div
            ref={sheetRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label="Details"
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            className="overlay flex max-h-[82dvh] w-full flex-col rounded-t-2xl outline-none"
          >
            <Header onClose={onClose} />
            <div className="custom-scrollbar flex-1 overflow-y-auto overscroll-contain p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
              {body}
            </div>
          </m.div>
        </m.div>
      )}
    </AnimatePresence>
  );
}
