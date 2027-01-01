'use client';

import { Menu, PanelRight, RefreshCw, Search } from 'lucide-react';
import { MOD_LABEL } from '@/app/lib/shortcuts';
import NewMenu from './NewMenu';

/** The top row: create, search, and what the page shows around the files. */
export default function Toolbar({
  scope,
  onNewFolder,
  onNewNote,
  onUploadFiles,
  onUploadFolder,
  canUploadFolder,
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
  const fileInput = (ref, onPick, extra) => (
    <input
      ref={ref}
      type="file"
      multiple
      hidden
      {...extra}
      onChange={(e) => {
        if (e.target.files?.length) onPick(e.target.files);
        e.target.value = '';
      }}
    />
  );

  return (
    <div role="group" aria-label="File actions" className="flex items-center gap-2">
      {fileInput(fileInputRef, onUploadFiles)}
      {fileInput(folderInputRef, onUploadFolder, { webkitdirectory: '', directory: '' })}

      <button type="button" onClick={onToggleSidebar} className="btn btn-ghost btn-icon md:hidden" aria-label="Open sidebar">
        <Menu aria-hidden />
      </button>

      {/* Last on a phone, under the thumb; first on desktop. */}
      <div className="max-sm:order-last">
        <NewMenu
          disabled={disabled}
          canUploadFolder={canUploadFolder}
          onNewFolder={onNewFolder}
          onNewNote={onNewNote}
          onUploadFiles={() => fileInputRef.current?.click()}
          onUploadFolder={() => folderInputRef.current?.click()}
        />
      </div>

      {/* Looks like a search field, opens the palette: the only search surface,
          and its only entry point on touch, where there is no ⌘K. */}
      <button type="button" onClick={onOpenPalette} className="search-trigger" aria-haspopup="dialog">
        <Search aria-hidden />
        <span className="min-w-0 flex-1 truncate text-left">Search {scope} drive</span>
        <kbd aria-hidden className="kbd hidden sm:inline-flex">{MOD_LABEL} K</kbd>
      </button>

      <div className="ml-auto flex items-center gap-1">
        <button type="button" onClick={onRefresh} className="btn btn-ghost btn-icon" title="Refresh (R)" aria-label="Refresh">
          <RefreshCw aria-hidden className={refreshing ? 'animate-spin' : ''} />
        </button>
        <button type="button" onClick={onToggleDetails} className="btn btn-ghost btn-icon hidden lg:inline-flex" title="Details panel (I)" aria-label="Details panel" aria-pressed={detailsOpen}>
          <PanelRight aria-hidden />
        </button>
      </div>
    </div>
  );
}
