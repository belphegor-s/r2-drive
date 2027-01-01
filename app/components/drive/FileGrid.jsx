'use client';

import { memo, useId, useMemo } from 'react';
import { Check, Lock, MoreVertical, Star } from 'lucide-react';
import { FolderIcon, FileTypeIcon } from './fileIcons';
import { formatFileSize } from '@/utils/formatFileSize';
import { categoryOf } from '@/app/lib/fileTypes';
import { formatShortDate } from '@/app/lib/dates';
import useFileItem, { toEntries } from '@/app/hooks/useFileItem';
import useLatest from '@/app/hooks/useLatest';
import useThumbnail from '@/app/hooks/useThumbnail';

// Shared with the skeletons, so nothing moves when the listing arrives.
export const ITEM_GRID = 'grid grid-cols-2 gap-2 sm:grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] sm:gap-3';

function itemClass({ over, isSelected, isCursor, isCut }) {
  const tone = over
    ? 'border-accent bg-accent/20'
    : isSelected
      ? 'border-accent/60 bg-accent/15 hover:bg-accent/20'
      : 'border-transparent bg-surface hover:bg-raised';
  return `group relative cursor-pointer scroll-mb-24 scroll-mt-10 select-none rounded-xl border outline-none transition-colors ${tone} ${isCursor ? 'item-cursor' : ''} ${isCut ? 'opacity-50' : ''}`;
}

/** The type icon doubles as the checkbox, so touch can select without a modifier key. */
function SelectToggle({ isSelected, children, ...props }) {
  return (
    <button {...props} className="btn btn-ghost btn-icon btn-sm relative">
      {isSelected ? (
        <span className="flex size-5 items-center justify-center rounded-full bg-accent-fill text-white">
          <Check size={12} strokeWidth={3} aria-hidden />
        </span>
      ) : (
        <>
          <span className="pointer-fine:group-hover:opacity-0">{children}</span>
          <span aria-hidden className="absolute size-5 rounded-full border-2 border-ink-faint opacity-0 pointer-fine:group-hover:opacity-100" />
        </>
      )}
    </button>
  );
}

const FolderCard = memo(function FolderCard({ api, entry, index, isSelected, isCursor, isTabStop, isCut, isStarred }) {
  const { item } = entry;
  const { over, itemProps, selectProps, menuProps } = useFileItem({ api, entry, index, isSelected, isTabStop, isStarred });

  return (
    <div {...itemProps} className={itemClass({ over, isSelected, isCursor, isCut })}>
      <div role="gridcell" className="flex h-12 items-center pr-0.5 sm:gap-1 sm:pl-1.5 sm:pr-1">
        <SelectToggle {...selectProps} isSelected={isSelected}><FolderIcon size={20} /></SelectToggle>
        <span className="min-w-0 flex-1 truncate text-sm font-medium" title={item.name}>{item.name}</span>
        {isStarred && <Star size={14} aria-hidden className="shrink-0 fill-current text-warn" />}
        <button {...menuProps} className="btn btn-ghost btn-icon btn-sm"><MoreVertical aria-hidden /></button>
      </div>
    </div>
  );
});

const FileTile = memo(function FileTile({ api, entry, index, scope, isSelected, isCursor, isTabStop, isCut, isStarred }) {
  const { item } = entry;
  const { over, itemProps, selectProps, menuProps, starProps } = useFileItem({ api, entry, index, isSelected, isTabStop, isStarred });
  const { ref, thumb, loading, locked } = useThumbnail(item, scope);
  const isPdf = categoryOf(item.mime || '', item.name) === 'pdf';

  return (
    // Off-screen tiles skip layout and paint, which keeps huge folders smooth.
    <div {...itemProps} className={`${itemClass({ over, isSelected, isCursor, isCut })} [contain-intrinsic-size:auto_15rem] [content-visibility:auto]`}>
      <div role="gridcell" className="p-1.5 pt-1">
        <div className="-mx-1 flex h-10 items-center sm:mx-0 sm:gap-1">
          <SelectToggle {...selectProps} isSelected={isSelected}><FileTypeIcon name={item.name} mime={item.mime} /></SelectToggle>
          <span className="min-w-0 flex-1 truncate text-sm font-medium" title={item.name}>{item.name}</span>
          <button {...menuProps} className="btn btn-ghost btn-icon btn-sm"><MoreVertical aria-hidden /></button>
        </div>

        <div ref={ref} className="relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-lg bg-sunken">
          {thumb ? (
            // PDFs are anchored to the top, where the first page's masthead is.
            // The name is right above, so the image itself is decorative.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={thumb} alt="" className={`animate-fade-in size-full object-cover ${isPdf ? 'object-top' : ''}`} loading="lazy" decoding="async" draggable={false} />
          ) : loading ? (
            <span className="skeleton absolute inset-0" />
          ) : (
            <FileTypeIcon name={item.name} mime={item.mime} size={44} />
          )}
          {locked && (
            <span className="absolute bottom-1.5 left-1.5 flex items-center gap-1 rounded bg-black/75 px-1.5 py-0.5 text-xs font-medium text-warn">
              <Lock size={12} aria-hidden /> Locked
            </span>
          )}
          <button
            {...starProps}
            className={`btn btn-icon btn-sm absolute right-1.5 top-1.5 bg-black/60 hover:bg-black/80 focus-visible:opacity-100 group-hover:opacity-100 ${
              isStarred ? 'text-warn' : 'text-white opacity-0 pointer-coarse:hidden'
            }`}
          >
            <Star aria-hidden className={isStarred ? 'fill-current' : ''} />
          </button>
        </div>

        <p className="truncate px-1.5 pb-0.5 pt-2 text-xs tabular-nums text-ink-muted">
          {[formatShortDate(item.lastModified), formatFileSize(item.size)].filter(Boolean).join(' · ')}
        </p>
      </div>
    </div>
  );
});

function Section({ title, className, children }) {
  const id = useId();
  return (
    <section className="mb-6 last:mb-0">
      <h2 id={id} className="mb-2 text-sm font-medium text-ink-muted">{title}</h2>
      <div role="grid" aria-labelledby={id} aria-multiselectable="true" className={className}>{children}</div>
    </section>
  );
}

export default function FileGrid({ folders, files, selection, scope, tabStop, cursorIndex = -1, isStarred, isCut, sort, onSort, ...handlers }) {
  const entries = useMemo(() => toEntries(folders, files), [folders, files]);
  const ids = useMemo(() => entries.map((e) => e.id), [entries]);
  const api = useLatest({ ...handlers, ids });

  const render = (Item, from, to) =>
    entries.slice(from, to).map((entry, i) => {
      const index = from + i;
      return (
        <Item
          key={entry.id}
          api={api}
          entry={entry}
          index={index}
          scope={scope}
          isSelected={selection.isSelected(entry.id)}
          isCursor={cursorIndex === index}
          isTabStop={tabStop === index}
          isCut={isCut(entry.id)}
          isStarred={isStarred(entry.id)}
        />
      );
    });

  return (
    <>
      {folders.length > 0 && <Section title="Folders" className={ITEM_GRID}>{render(FolderCard, 0, folders.length)}</Section>}
      {files.length > 0 && <Section title="Files" className={ITEM_GRID}>{render(FileTile, folders.length)}</Section>}
    </>
  );
}
