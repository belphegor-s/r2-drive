'use client';

import { memo, useMemo } from 'react';
import { Check, Star, Lock } from 'lucide-react';
import { FolderIcon, FileTypeIcon } from './fileIcons';
import { formatFileSize } from '@/utils/formatFileSize';
import { categoryOf } from '@/app/lib/fileTypes';
import { isRenderableImage } from '@/app/lib/imageThumb';
import useFileItem, { toEntries } from '@/app/hooks/useFileItem';
import useLatest from '@/app/hooks/useLatest';
import useThumbnail from '@/app/hooks/useThumbnail';

const BADGE = 'absolute bottom-1.5 right-1.5 flex items-center gap-1 rounded bg-black/75 px-1.5 py-0.5 text-xs font-medium';

const Tile = memo(function Tile({ api, entry, index, scope, isSelected, isCursor, isTabStop, isCut, isStarred }) {
  const { item } = entry;
  const isFolder = entry.kind === 'folder';
  const { over, itemProps, starProps } = useFileItem({ api, entry, index, isSelected, isTabStop });

  const cat = isFolder ? null : categoryOf(item.mime || '', item.name);
  const isPdf = cat === 'pdf';

  // Public images have a stable CDN URL, so they render straight from it. Private
  // images do not: their presigned URL changes every request, which defeats the
  // browser cache, so those go through the render-and-store path instead.
  const publicThumb = cat === 'image' ? item.url : null;
  const needsImageRender = cat === 'image' && !publicThumb && isRenderableImage(item.name);
  const kind = isPdf ? 'pdf' : needsImageRender ? 'image' : null;
  const rendered = useThumbnail(kind ? item : null, scope, kind);
  const thumb = publicThumb || rendered.thumb;

  return (
    <div
      {...itemProps}
      className={`group relative cursor-pointer select-none overflow-hidden rounded-xl border outline-none transition-colors ${
        over
          ? 'border-accent bg-accent/15 ring-2 ring-accent'
          : isSelected
            ? 'border-accent bg-accent/10'
            : 'border-line bg-surface hover:border-line-strong hover:bg-raised'
      } ${isCursor ? 'item-cursor' : ''} ${isCut ? 'opacity-50' : ''}`}
    >
      <div role="gridcell">
        {/* Square thumbs are too tall on a phone: two columns of them fit barely
            two rows on screen. Shorter below sm. */}
        <div ref={rendered.ref} className="relative flex aspect-[4/3] items-center justify-center overflow-hidden bg-sunken sm:aspect-square">
          {thumb ? (
            // PDFs are anchored to the top, where the first page's masthead is.
            // The name is right below, so the image itself is decorative.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={thumb} alt="" className={`size-full object-cover ${isPdf ? 'object-top' : ''}`} loading="lazy" decoding="async" draggable={false} />
          ) : isFolder ? (
            <FolderIcon size={56} />
          ) : (
            <FileTypeIcon name={item.name} mime={item.mime} size={48} />
          )}
          {isPdf && thumb && <span className={BADGE}>PDF</span>}
          {rendered.locked && <span className={`${BADGE} text-warn`}><Lock size={12} aria-hidden /> Locked</span>}
          {rendered.loading && (
            <span className="absolute inset-x-0 bottom-0 h-0.5 overflow-hidden bg-raised">
              <span className="progress-indeterminate block h-full w-1/3 bg-accent" />
            </span>
          )}
        </div>

        <div className="px-3 py-2">
          <div className="truncate text-sm font-medium" title={item.name}>{item.name}</div>
          <div className="truncate text-xs text-ink-muted">{isFolder ? 'Folder' : formatFileSize(item.size)}</div>
        </div>

        {isSelected && (
          <span aria-hidden className="absolute left-2 top-2 flex size-5 items-center justify-center rounded-full bg-accent-fill text-white">
            <Check size={12} strokeWidth={3} />
          </span>
        )}

        <button
          {...starProps}
          className={`btn btn-icon btn-sm absolute right-1.5 top-1.5 bg-black/60 hover:bg-black/80 focus-visible:opacity-100 group-hover:opacity-100 ${
            isStarred ? 'text-warn' : 'text-white opacity-0 pointer-coarse:opacity-100'
          }`}
          title={isStarred ? 'Remove star' : 'Star'}
          aria-label={`${isStarred ? 'Remove star from' : 'Star'} ${item.name}`}
        >
          <Star aria-hidden className={isStarred ? 'fill-current' : ''} />
        </button>
      </div>
    </div>
  );
});

export default function FileGrid({ folders, files, selection, scope, tabStop, cursorIndex = -1, isStarred, isCut, ...handlers }) {
  const entries = useMemo(() => toEntries(folders, files), [folders, files]);
  const ids = useMemo(() => entries.map((e) => e.id), [entries]);
  const api = useLatest({ ...handlers, ids });

  return (
    // `data-grid` lets the keyboard cursor read the live column count so
    // ArrowUp/ArrowDown move by a visual row rather than by one item.
    <div
      data-grid
      role="grid"
      aria-label="Files"
      aria-multiselectable="true"
      className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6"
    >
      {entries.map((entry, i) => (
        <Tile
          key={entry.id}
          api={api}
          entry={entry}
          index={i}
          scope={scope}
          isSelected={selection.isSelected(entry.id)}
          isCursor={cursorIndex === i}
          isTabStop={tabStop === i}
          isCut={isCut(entry.id)}
          isStarred={isStarred(entry.id)}
        />
      ))}
    </div>
  );
}
