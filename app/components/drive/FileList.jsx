'use client';

import { memo, useMemo } from 'react';
import { format } from 'date-fns';
import { Check, Minus, Star } from 'lucide-react';
import { FolderIcon, FileTypeIcon } from './fileIcons';
import { formatFileSize } from '@/utils/formatFileSize';
import useFileItem, { toEntries } from '@/app/hooks/useFileItem';
import useLatest from '@/app/hooks/useLatest';

// Every row is its own grid, so the tracks must be fixed for columns to line up.
// The date track only exists from `sm`, where its cell is rendered.
const COLUMNS =
  'grid items-center gap-3 px-3 grid-cols-[1.5rem_minmax(0,1fr)_auto_var(--control-sm)] sm:grid-cols-[1.5rem_minmax(0,1fr)_5rem_11rem_var(--control-sm)]';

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
  const { over, itemProps, starProps } = useFileItem({ api, entry, index, isSelected, isTabStop });

  return (
    <div
      {...itemProps}
      className={`${COLUMNS} group cursor-pointer select-none border-b border-line py-1.5 outline-none transition-colors last:border-0 ${
        over ? 'bg-accent/20 ring-1 ring-inset ring-accent' : isSelected ? 'bg-accent/10' : 'hover:bg-raised'
      } ${isCursor ? 'ring-2 ring-inset ring-accent' : ''} ${isCut ? 'opacity-50' : ''}`}
    >
      <div role="gridcell" className="flex justify-center"><Tick state={isSelected ? 'all' : 'none'} /></div>
      <div role="gridcell" className="flex min-w-0 items-center gap-2">
        {isFolder ? <FolderIcon size={18} /> : <FileTypeIcon name={item.name} mime={item.mime} />}
        <span className="truncate text-sm" title={item.name}>{item.name}</span>
      </div>
      <div role="gridcell" className="whitespace-nowrap text-right text-xs tabular-nums text-ink-muted">
        {isFolder ? '' : formatFileSize(item.size)}
      </div>
      <div role="gridcell" className="hidden truncate text-xs tabular-nums text-ink-muted sm:block">
        {item.lastModified ? format(new Date(item.lastModified), 'PP p') : ''}
      </div>
      <div role="gridcell">
        <button
          {...starProps}
          className={`btn btn-ghost btn-icon btn-sm focus-visible:opacity-100 group-hover:opacity-100 ${isStarred ? '!text-warn' : 'opacity-0 pointer-coarse:opacity-100'}`}
          title={isStarred ? 'Remove star' : 'Star'}
          aria-label={`${isStarred ? 'Remove star from' : 'Star'} ${item.name}`}
        >
          <Star aria-hidden className={isStarred ? 'fill-current' : ''} />
        </button>
      </div>
    </div>
  );
});

export default function FileList({ folders, files, selection, scope, tabStop, cursorIndex = -1, isStarred, isCut, ...handlers }) {
  const entries = useMemo(() => toEntries(folders, files), [folders, files]);
  const ids = useMemo(() => entries.map((e) => e.id), [entries]);
  const api = useLatest({ ...handlers, ids });

  const selectedCount = ids.filter((id) => selection.isSelected(id)).length;
  const state = selectedCount === 0 ? 'none' : selectedCount === ids.length ? 'all' : 'some';

  return (
    <div role="grid" aria-label="Files" aria-multiselectable="true" className="overflow-hidden rounded-xl border border-line bg-surface">
      <div role="row" className={`${COLUMNS} border-b border-line py-1 text-xs font-medium text-ink-muted max-sm:hidden`}>
        <div role="columnheader">
          <button
            type="button"
            role="checkbox"
            aria-checked={state === 'some' ? 'mixed' : state === 'all'}
            aria-label="Select all"
            onClick={() => (state === 'all' ? selection.clear() : selection.setAll(ids))}
            className="flex size-6 items-center justify-center rounded"
          >
            <Tick state={state} />
          </button>
        </div>
        <div role="columnheader">Name</div>
        <div role="columnheader" className="text-right">Size</div>
        <div role="columnheader">Modified</div>
        <div role="columnheader"><span className="sr-only">Star</span></div>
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
