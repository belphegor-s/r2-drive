'use client';

import { useEffect, useRef, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import * as m from 'framer-motion/m';
import {
  Trash2, Move, Copy, CopyPlus, Download, X, CheckSquare, Square, Scissors, Star, MoreHorizontal,
} from 'lucide-react';
import useMenu from '@/app/hooks/useMenu';
import { formatCompactBytes } from '@/utils/formatFileSize';

// Labels only once there is room for all of them; below that the bar is
// icon-only. Measured on the file area, not the window, because the sidebar and
// details panel take their share of it. It must never scroll, which is what the overflow menu is for.
function Action({ icon: Icon, label, onClick, disabled, danger }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} title={label} className={`btn ${danger ? 'btn-danger' : 'btn-neutral'} w-(--control) px-0 @min-[60rem]:w-auto @min-[60rem]:px-3`}>
      <Icon aria-hidden />
      <span className="sr-only @min-[60rem]:not-sr-only">{label}</span>
    </button>
  );
}

function MenuItem({ icon: Icon, label, onClick, disabled }) {
  return (
    <button type="button" role="menuitem" tabIndex={-1} onClick={onClick} disabled={disabled} className="row">
      <Icon size={16} aria-hidden /> {label}
    </button>
  );
}

export default function SelectionBar({
  count,
  totalCount = 0,
  bytes = 0,
  onClear,
  onSelectAll,
  onDelete,
  onMove,
  onCopy,
  onCut,
  onClipboardCopy,
  onStar,
  onDownloadZip,
  busy,
}) {
  const allSelected = totalCount > 0 && count >= totalCount;
  const [menuOpen, setMenuOpen] = useState(false);
  const wrapRef = useRef(null);
  const menuProps = useMenu(menuOpen, () => setMenuOpen(false));

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onDown = (e) => {
      if (!wrapRef.current?.contains(e.target)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [menuOpen]);

  useEffect(() => {
    if (count === 0) setMenuOpen(false);
  }, [count]);

  // Same order as the context menu: close, let focus return, then act.
  const run = (fn) => () => {
    setMenuOpen(false);
    setTimeout(fn, 0);
  };

  const SelectIcon = allSelected ? CheckSquare : Square;
  const selectLabel = allSelected ? 'Deselect all' : 'Select all';
  const toggleAll = allSelected ? onClear : onSelectAll;

  return (
    <>
      <p role="status" className="sr-only">{count > 0 ? `${count} selected` : ''}</p>
      <AnimatePresence>
        {count > 0 && (
          <m.div
            initial={{ y: 24, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 24, opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="@container pointer-events-none absolute inset-x-0 bottom-4 z-40 px-2"
          >
            <div role="region" aria-label="Selection actions" className="overlay pointer-events-auto mx-auto flex max-w-[1000px] items-center gap-1 rounded-xl p-1.5 xs:gap-1.5">
              <button type="button" onClick={onClear} className="btn btn-ghost btn-icon" aria-label="Clear selection" title="Clear selection (Esc)">
                <X aria-hidden />
              </button>

              <div className="min-w-0 leading-tight sm:shrink-0">
                <div className="truncate text-sm font-medium">
                  {count} <span className="hidden sm:inline">selected</span>
                </div>
                {bytes > 0 && <div className="truncate text-xs text-ink-muted">{formatCompactBytes(bytes)}</div>}
              </div>

              {totalCount > 1 && (
                <button type="button" onClick={toggleAll} className="btn btn-ghost hidden px-2.5 @min-[44rem]:inline-flex">
                  <SelectIcon aria-hidden /> {selectLabel}
                </button>
              )}

              <div className="flex-1" />

              {/* Primary actions, always reachable in one tap. */}
              <Action icon={Star} label="Star" onClick={onStar} disabled={busy} />
              <Action icon={Download} label="Download" onClick={onDownloadZip} disabled={busy} />
              <Action icon={Move} label="Move to…" onClick={onMove} disabled={busy} />

              {/* Secondary actions: inline once wide, folded into a menu before
                  the row would ever need to scroll. */}
              <div className="hidden @min-[60rem]:contents">
                <Action icon={Scissors} label="Cut" onClick={onCut} disabled={busy} />
                <Action icon={Copy} label="Copy" onClick={onClipboardCopy} disabled={busy} />
                <Action icon={CopyPlus} label="Copy to…" onClick={onCopy} disabled={busy} />
              </div>

              <div ref={wrapRef} className="relative shrink-0 @min-[60rem]:hidden">
                <button
                  type="button"
                  onClick={() => setMenuOpen((v) => !v)}
                  disabled={busy}
                  className="btn btn-neutral btn-icon"
                  aria-label="More actions"
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  title="More actions"
                >
                  <MoreHorizontal aria-hidden />
                </button>

                <AnimatePresence>
                  {menuOpen && (
                    <m.div
                      {...menuProps}
                      aria-label="More actions"
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.12 }}
                      className="menu overlay absolute bottom-full right-0 mb-3 min-w-44 rounded-xl"
                    >
                      {totalCount > 1 && <MenuItem icon={SelectIcon} label={selectLabel} onClick={run(toggleAll)} />}
                      <MenuItem icon={Scissors} label="Cut" onClick={run(onCut)} disabled={busy} />
                      <MenuItem icon={Copy} label="Copy" onClick={run(onClipboardCopy)} disabled={busy} />
                      <MenuItem icon={CopyPlus} label="Copy to…" onClick={run(onCopy)} disabled={busy} />
                    </m.div>
                  )}
                </AnimatePresence>
              </div>

              <Action icon={Trash2} label="Trash" onClick={onDelete} disabled={busy} danger />
            </div>
          </m.div>
        )}
      </AnimatePresence>
    </>
  );
}
