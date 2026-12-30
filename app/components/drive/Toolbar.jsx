'use client';

import {
  FolderPlus, Upload, FolderUp, LayoutGrid, List, ArrowUpDown, Menu, Search,
  RefreshCw, PanelRight, NotebookPen,
} from 'lucide-react';
import { MOD_LABEL } from '@/app/lib/shortcuts';

// A <select> sizes itself to its widest option, so long labels here push the
// whole toolbar onto a second row.
const SORT_OPTIONS = [
  { value: 'modified:desc', label: 'Newest first' },
  { value: 'modified:asc', label: 'Oldest first' },
  { value: 'name:asc', label: 'Name A–Z' },
  { value: 'name:desc', label: 'Name Z–A' },
  { value: 'size:desc', label: 'Largest first' },
  { value: 'size:asc', label: 'Smallest first' },
  { value: 'type:asc', label: 'Type A–Z' },
];

export default function Toolbar({
  view,
  setView,
  sort,
  setSort,
  onNewFolder,
  onNewNote,
  onUploadFiles,
  onUploadFolder,
  onOpenPalette,
  onToggleSidebar,
  onRefresh,
  refreshing,
  onToggleDetails,
  detailsOpen,
  fileInputRef,
  folderInputRef,
  disabled = false,
}) {
  // Labels collapse to icons on phones; the label stays for screen readers.
  const label = (text) => <span className="sr-only sm:not-sr-only">{text}</span>;
  const labelled = 'btn btn-neutral w-(--control) px-0 sm:w-auto sm:px-3';

  return (
    <div role="group" aria-label="File actions" className="flex flex-wrap items-center gap-2">
      <button type="button" onClick={onToggleSidebar} className="btn btn-neutral btn-icon md:hidden" aria-label="Open sidebar">
        <Menu aria-hidden />
      </button>
      <button type="button" onClick={() => fileInputRef?.current?.click()} disabled={disabled} className={labelled.replace('neutral', 'primary')} title="Upload files (U)">
        <Upload aria-hidden /> {label('Upload files')}
      </button>
      <input
        ref={fileInputRef}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files?.length) onUploadFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Hidden on phones: `webkitdirectory` is not implemented by mobile
          Safari or Android Chrome, so the picker would open with no way to
          choose a folder. */}
      <button type="button" onClick={() => folderInputRef?.current?.click()} disabled={disabled} className="btn btn-neutral hidden px-3 sm:inline-flex" title="Upload folder (Shift+U)">
        <FolderUp aria-hidden /> Upload folder
      </button>
      <input
        ref={folderInputRef}
        type="file"
        webkitdirectory=""
        directory=""
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files?.length) onUploadFolder(e.target.files);
          e.target.value = '';
        }}
      />
      <button type="button" onClick={onNewFolder} disabled={disabled} className={labelled} title="New folder (N)">
        <FolderPlus aria-hidden /> {label('New folder')}
      </button>
      <button type="button" onClick={onNewNote} disabled={disabled} className={labelled} title="Quick note (Shift+N)">
        <NotebookPen aria-hidden /> {label('Quick note')}
      </button>

      {/* On phones this group wraps to its own line; stretching it stops the
          row from ending in a dead gap. */}
      <div className="flex w-full items-center justify-end gap-2 sm:ml-auto sm:w-auto">
        {/* The palette is the only search surface, so this button is the sole
            entry point on touch, where there is no ⌘K. */}
        <button type="button" onClick={onOpenPalette} className="btn btn-neutral btn-icon lg:w-auto lg:px-2.5" title="Search files and run actions" aria-label="Search files and run actions">
          <Search aria-hidden />
          <span aria-hidden className="kbd hidden lg:inline-flex">{MOD_LABEL} K</span>
        </button>
        <button type="button" onClick={onRefresh} className="btn btn-neutral btn-icon" title="Refresh (R)" aria-label="Refresh">
          <RefreshCw aria-hidden className={refreshing ? 'animate-spin' : ''} />
        </button>

        <div role="group" aria-label="View" className="segmented max-sm:hidden">
          {[['grid', 'Grid view', LayoutGrid], ['list', 'List view', List]].map(([mode, name, Icon]) => (
            <button key={mode} type="button" onClick={() => setView(mode)} className="segmented-item" title={name} aria-label={name} aria-pressed={view === mode}>
              <Icon aria-hidden />
            </button>
          ))}
        </div>

        <button type="button" onClick={onToggleDetails} className="btn btn-neutral btn-icon hidden lg:inline-flex" title="Details panel (I)" aria-label="Details panel" aria-pressed={detailsOpen}>
          <PanelRight aria-hidden />
        </button>

        <div className="relative min-w-0 flex-1 sm:flex-none">
          <select
            value={`${sort.by}:${sort.dir}`}
            onChange={(e) => {
              const [by, dir] = e.target.value.split(':');
              setSort({ by, dir });
            }}
            className="custom-input appearance-none pr-9 sm:w-auto"
            aria-label="Sort order"
          >
            {SORT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
          <ArrowUpDown size={14} aria-hidden className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-faint" />
        </div>
      </div>
    </div>
  );
}
