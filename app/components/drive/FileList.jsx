'use client';

import { memo, useMemo } from 'react';
import { format } from 'date-fns';
import { ArrowDown, ArrowUp, Check, Minus, MoreVertical, Star } from 'lucide-react';
import { FolderIcon, FileTypeIcon } from './fileIcons';
import { formatFileSize } from '@/utils/formatFileSize';
import { formatShortDate } from '@/app/lib/dates';
import useFileItem, { toEntries } from '@/app/hooks/useFileItem';
import useLatest from '@/app/hooks/useLatest';

// Every row is its own grid, so the tracks must be fixed for columns to line up.
// Below `sm` the date and size move under the name, and the star into the menu.
const COLUMNS =
  'grid items-center gap-2 px-1 sm:gap-3 sm:px-2 grid-cols-[var(--control-sm)_minmax(0,1fr)_var(--control-sm)] sm:grid-cols-[var(--control-sm)_minmax(0,1fr)_7rem_5rem_calc(var(--control-sm)*2)]';

const SORTABLE = [
  { by: 'name', label: 'Name', first: 'asc' },
  { by: 'modified', label: 'Modified', first: 'desc' },
  { by: 'size', label: 'Size', first: 'desc', right: true },
];

function Tick({ state }) {
  const Icon = state === 'some' ? Minus : Check;
  return (
    <span aria-hidden className={`flex size-4 items-center justify-center rounded ${state === 'none' ? 'border border-ink-faint' : 'bg-accent-fill text-white'}`}>
      {state !== 'none' && <Icon size={12} strokeWidth={3} />}
    </span>
  );
}

const Row = memo(function Row({ api, entry, index, isSelected, isCursor, isTabStop, isCut, isStarred }) {
  const { item } = entry;
  const isFolder = entry.kind === 'folder';
  const { over, itemProps, selectProps, menuProps, starProps } = useFileItem({ api, entry, index, isSelected, isTabStop, isStarred });
  const size = isFolder ? '' : formatFileSize(item.size);
  const date = formatShortDate(item.lastModified);

  return (
    <div
      {...itemProps}
      className={`${COLUMNS} group min-h-12 cursor-pointer scroll-mb-24 scroll-mt-12 select-none border-b border-line outline-none transition-colors [contain-intrinsic-size:auto_3rem] [content-visibility:auto] ${
        over ? 'bg-accent/20 ring-1 ring-inset ring-accent' : isSelected ? 'bg-accent/15 hover:bg-accent/20' : 'hover:bg-raised'
      } ${isCursor ? 'ring-2 ring-inset ring-accent' : ''} ${isCut ? 'opacity-50' : ''}`}
    >
      <div role="gridcell">
        <button {...selectProps} className="btn btn-ghost btn-icon btn-sm"><Tick state={isSelected ? 'all' : 'none'} /></button>
      </div>
      <div role="gridcell" className="flex min-w-0 items-center gap-3">
        {isFolder ? <FolderIcon size={20} /> : <FileTypeIcon name={item.name} mime={item.mime} size={20} />}
        <div className="min-w-0 py-1">
          <div className="truncate text-sm font-medium" title={item.name}>{item.name}</div>
          <div className="truncate text-xs tabular-nums text-ink-muted sm:hidden">{isFolder ? 'Folder' : [date, size].filter(Boolean).join(' · ')}</div>
        </div>
      </div>
      <div role="gridcell" className="truncate text-xs tabular-nums text-ink-muted max-sm:hidden" title={item.lastModified ? format(new Date(item.lastModified), 'PPpp') : undefined}>
        {date || '—'}
      </div>
      <div role="gridcell" className="whitespace-nowrap text-right text-xs tabular-nums text-ink-muted max-sm:hidden">{size || '—'}</div>
      <div role="gridcell" className="flex justify-end">
        <button
          {...starProps}
          className={`btn btn-ghost btn-icon btn-sm focus-visible:opacity-100 group-hover:opacity-100 max-sm:hidden ${isStarred ? '!text-warn' : 'opacity-0 pointer-coarse:opacity-100'}`}
        >
          <Star aria-hidden className={isStarred ? 'fill-current' : ''} />
        </button>
        <button {...menuProps} className="btn btn-ghost btn-icon btn-sm"><MoreVertical aria-hidden /></button>
      </div>
    </div>
  );
});

function SortHeader({ column, sort, onSort }) {
  const active = sort.by === column.by;
  const Arrow = sort.dir === 'asc' ? ArrowUp : ArrowDown;
  const flipped = sort.dir === 'asc' ? 'desc' : 'asc';
  return (
    <div role="columnheader" aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'} className={column.right ? 'text-right' : ''}>
      <button
        type="button"
        onClick={() => onSort({ by: column.by, dir: active ? flipped : column.first })}
        className={`inline-flex h-(--control-sm) items-center gap-1 rounded hover:text-ink ${column.right ? 'flex-row-reverse' : ''} ${active ? 'text-ink' : ''}`}
      >
        {column.label}
        {active && <Arrow size={14} aria-hidden />}
      </button>
    </div>
  );
}

export default function FileList({ folders, files, selection, scope, tabStop, cursorIndex = -1, isStarred, isCut, sort, onSort, ...handlers }) {
  const entries = useMemo(() => toEntries(folders, files), [folders, files]);
  const ids = useMemo(() => entries.map((e) => e.id), [entries]);
  const api = useLatest({ ...handlers, ids });

  const selectedCount = ids.filter((id) => selection.isSelected(id)).length;
  const state = selectedCount === 0 ? 'none' : selectedCount === ids.length ? 'all' : 'some';

  return (
    <div role="grid" aria-label="Files" aria-multiselectable="true">
      <div role="row" className={`${COLUMNS} sticky top-0 z-10 border-b border-line bg-canvas py-1 text-xs font-medium text-ink-muted max-sm:hidden`}>
        <div role="columnheader">
          <button
            type="button"
            role="checkbox"
            aria-checked={state === 'some' ? 'mixed' : state === 'all'}
            aria-label="Select all"
            onClick={() => (state === 'all' ? selection.clear() : selection.setAll(ids))}
            className="btn btn-ghost btn-icon btn-sm"
          >
            <Tick state={state} />
          </button>
        </div>
        {SORTABLE.map((column) => <SortHeader key={column.by} column={column} sort={sort} onSort={onSort} />)}
        <div role="columnheader"><span className="sr-only">Actions</span></div>
      </div>

      {entries.map((entry, i) => (
        <Row
          key={entry.id}
          api={api}
          entry={entry}
          index={i}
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
