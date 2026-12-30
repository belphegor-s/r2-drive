'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Search, Loader2 } from 'lucide-react';
import Modal from '@/app/components/Modal';
import { driveApi } from '@/app/lib/driveClient';
import { FolderIcon, FileTypeIcon } from './fileIcons';
import { formatCompactBytes } from '@/utils/formatFileSize';
import { MOD_LABEL } from '@/app/lib/shortcuts';

/**
 * Subsequence match with a contiguity bonus — enough to make "dwn" find
 * "Download" without pulling in a fuzzy-search dependency.
 * Returns null when the query does not match at all.
 */
function score(text, query) {
  if (!query) return 0;
  const hay = text.toLowerCase();
  const needle = query.toLowerCase();

  const direct = hay.indexOf(needle);
  if (direct === 0) return 1000;
  if (direct > 0) return 800 - direct;

  let ti = 0;
  let total = 0;
  let streak = 0;
  for (const ch of needle) {
    const found = hay.indexOf(ch, ti);
    if (found === -1) return null;
    streak = found === ti ? streak + 1 : 0;
    total += 10 + streak * 5 - Math.min(found - ti, 10);
    ti = found + 1;
  }
  return total;
}

function useDebounced(value, ms) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return debounced;
}

export default function CommandPalette({ open, onClose, scope, commands = [], folders = [], onNavigate, onOpenFile }) {
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const [remote, setRemote] = useState({ loading: false, files: [] });
  const listRef = useRef(null);
  const debouncedQuery = useDebounced(query.trim(), 220);

  useEffect(() => {
    if (open) {
      setQuery('');
      setCursor(0);
      setRemote({ loading: false, files: [] });
    }
  }, [open]);

  // Remote file search. Anything shorter than two characters would match most
  // of the bucket, which costs a full LIST for no useful result.
  useEffect(() => {
    if (!open || debouncedQuery.length < 2) {
      setRemote({ loading: false, files: [] });
      return undefined;
    }
    let cancelled = false;
    setRemote((r) => ({ ...r, loading: true }));
    driveApi
      .search(scope, debouncedQuery)
      .then((res) => {
        if (cancelled) return;
        setRemote({ loading: false, files: (res?.results || []).slice(0, 8) });
      })
      .catch(() => {
        if (!cancelled) setRemote({ loading: false, files: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [open, debouncedQuery, scope]);

  const groups = useMemo(() => {
    const q = query.trim();

    const rank = (items, textOf) =>
      items
        .map((item) => ({ item, s: q ? score(textOf(item), q) : 0 }))
        .filter((r) => r.s !== null)
        .sort((a, b) => b.s - a.s)
        .map((r) => r.item);

    const matchedCommands = rank(
      commands.filter((c) => !c.hidden),
      (c) => `${c.label} ${c.keywords || ''}`,
    ).slice(0, q ? 8 : 20);

    const matchedFolders = q
      ? rank(folders, (f) => f.prefix || f.name)
          .slice(0, 6)
          .map((f) => ({
            id: `folder:${f.prefix}`,
            label: f.name,
            sub: f.prefix || 'Drive root',
            icon: <FolderIcon size={15} />,
            run: () => onNavigate(f.prefix),
          }))
      : [];

    const matchedFiles = remote.files.map((f) => ({
      id: `file:${f.key}`,
      label: f.name,
      sub: `${f.folder || 'Drive root'} · ${formatCompactBytes(f.size)}`,
      icon: <FileTypeIcon name={f.name} mime={f.mime} size={15} />,
      run: () => onOpenFile(f),
    }));

    return [
      { title: 'Actions', items: matchedCommands },
      { title: 'Folders', items: matchedFolders },
      { title: 'Files', items: matchedFiles },
    ].filter((g) => g.items.length > 0);
  }, [query, commands, folders, remote.files, onNavigate, onOpenFile]);

  const flat = useMemo(() => groups.flatMap((g) => g.items), [groups]);

  useEffect(() => {
    setCursor((c) => Math.min(c, Math.max(0, flat.length - 1)));
  }, [flat.length]);

  // Keep the highlighted row inside the scroll viewport.
  useEffect(() => {
    const el = listRef.current?.querySelector(`[data-index="${cursor}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [cursor]);

  const run = useCallback(
    (item) => {
      if (!item) return;
      onClose();
      // Let the palette unmount before the action moves focus or opens a modal.
      setTimeout(() => item.run(), 0);
    },
    [onClose],
  );

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setCursor((c) => (flat.length ? (c + 1) % flat.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setCursor((c) => (flat.length ? (c - 1 + flat.length) % flat.length : 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      run(flat[cursor]);
    }
  };

  const optionId = (i) => `palette-option-${i}`;
  let flatIndex = -1;

  return (
    // Pinned near the top on phones so the list survives the on-screen keyboard.
    <Modal open={open} onClose={onClose} label="Command palette" maxWidth="max-w-xl" layer="z-[70]" className="mb-auto mt-[2vh] flex flex-col sm:mt-[10vh]">
      <div className="flex h-12 shrink-0 items-center gap-3 border-b border-line px-4">
        <Search size={16} aria-hidden className="shrink-0 text-ink-faint" />
        <input
          autoFocus
          role="combobox"
          aria-label="Search files, folders and actions"
          aria-expanded={flat.length > 0}
          aria-controls="palette-list"
          aria-activedescendant={flat.length ? optionId(cursor) : undefined}
          aria-autocomplete="list"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setCursor(0);
          }}
          onKeyDown={onKeyDown}
          placeholder="Search files, folders and actions…"
          className="h-full w-full bg-transparent text-sm !outline-none placeholder:text-ink-faint"
          autoComplete="off"
          spellCheck={false}
        />
        {remote.loading && <Loader2 size={16} aria-label="Searching" className="shrink-0 animate-spin text-ink-faint" />}
        <kbd aria-hidden className="kbd hidden shrink-0 sm:inline-flex">Esc</kbd>
      </div>

      <div ref={listRef} id="palette-list" role="listbox" aria-label="Results" className="custom-scrollbar max-h-[52vh] min-h-0 overflow-y-auto p-1.5">
        {groups.map((group) => (
          <div key={group.title} role="group" aria-label={group.title}>
            <div aria-hidden className="px-2.5 pb-1 pt-2 text-xs font-medium text-ink-faint">{group.title}</div>
            {group.items.map((item) => {
              flatIndex += 1;
              const idx = flatIndex;
              return (
                // Focus stays in the input; it points here with aria-activedescendant.
                <div
                  key={item.id}
                  id={optionId(idx)}
                  role="option"
                  aria-selected={idx === cursor}
                  data-index={idx}
                  onMouseMove={() => setCursor(idx)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => run(item)}
                  className={`row gap-3 px-2.5 py-1.5 ${idx === cursor ? 'row-active' : ''}`}
                >
                  {item.icon}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-ink">{item.label}</span>
                    {item.sub && <span className="block truncate text-xs text-ink-muted">{item.sub}</span>}
                  </span>
                  {item.shortcut && <kbd aria-hidden className="kbd hidden shrink-0 sm:inline-flex">{item.shortcut}</kbd>}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <p role="status" className={flat.length === 0 ? 'px-4 pb-10 pt-6 text-center text-sm text-ink-muted' : 'sr-only'}>
        {flat.length === 0 ? (remote.loading ? 'Searching…' : `No matches for “${query}”`) : `${flat.length} results`}
      </p>
    </Modal>
  );
}
