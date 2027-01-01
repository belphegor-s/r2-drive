'use client';

import { useEffect, useRef, useState } from 'react';
import { FileUp, FolderPlus, FolderUp, NotebookPen, Plus } from 'lucide-react';
import useMenu from '@/app/hooks/useMenu';

/** Everything that adds something to the current folder, behind one button. */
export default function NewMenu({ disabled, canUploadFolder, onNewFolder, onNewNote, onUploadFiles, onUploadFolder }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);
  const menuProps = useMenu(open, () => setOpen(false));

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (!wrapRef.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  // Close, let focus return, then act, so a dialog knows where to send it back.
  const item = (Icon, label, keys, run) => (
    <button
      type="button"
      role="menuitem"
      tabIndex={-1}
      onClick={() => {
        setOpen(false);
        setTimeout(run, 0);
      }}
      className="row"
    >
      <Icon size={16} aria-hidden />
      <span className="flex-1">{label}</span>
      <kbd aria-hidden className="kbd hidden sm:inline-flex">{keys}</kbd>
    </button>
  );

  return (
    <div ref={wrapRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        disabled={disabled}
        className="btn btn-primary w-(--control) px-0 sm:w-auto sm:px-4"
        aria-haspopup="menu"
        aria-expanded={open}
        title="Upload or create"
      >
        <Plus aria-hidden /> <span className="sr-only sm:not-sr-only">New</span>
      </button>
      {open && (
        <div {...menuProps} aria-label="New" className="menu overlay animate-fade-in absolute left-0 top-full z-20 mt-2 min-w-60 rounded-xl max-sm:left-auto max-sm:right-0">
          {item(FileUp, 'Upload files', 'U', onUploadFiles)}
          {canUploadFolder && item(FolderUp, 'Upload folder', '⇧ U', onUploadFolder)}
          <div role="separator" className="my-1 border-t border-line" />
          {item(FolderPlus, 'New folder', 'N', onNewFolder)}
          {item(NotebookPen, 'Quick note', '⇧ N', onNewNote)}
        </div>
      )}
    </div>
  );
}
