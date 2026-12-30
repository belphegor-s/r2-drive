'use client';

import { useCallback, useEffect, useState } from 'react';
import Modal from '@/app/components/Modal';
import { driveApi } from '@/app/lib/driveClient';
import { ChevronRight, HardDrive } from 'lucide-react';
import { FolderIcon } from './fileIcons';

function PickerNode({ scope, node, depth, selected, onSelect, disabledPrefixes }) {
  const [open, setOpen] = useState(false);
  const [children, setChildren] = useState(null);
  const isSelected = selected === node.prefix;
  const disabled = disabledPrefixes?.some((p) => node.prefix === p || node.prefix.startsWith(`${p}/`));

  const load = useCallback(async () => {
    try {
      const res = await driveApi.tree(scope, node.prefix);
      setChildren(res.folders || []);
    } catch { setChildren([]); }
  }, [scope, node.prefix]);

  useEffect(() => { if (open && children === null) load(); }, [open, children, load]);

  return (
    <li>
      <div className="flex items-center" style={{ paddingLeft: depth * 16 }}>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="btn btn-ghost btn-icon btn-sm"
          aria-label={`Subfolders of ${node.name}`}
          aria-expanded={open}
        >
          <ChevronRight aria-hidden className={`transition-transform ${open ? 'rotate-90' : ''}`} />
        </button>
        <button type="button" disabled={disabled} onClick={() => onSelect(node.prefix)} aria-pressed={isSelected} className={`row ${isSelected ? 'row-active' : ''}`}>
          <FolderIcon size={16} />
          <span className="truncate">{node.name}</span>
        </button>
      </div>
      {open && children?.length === 0 && (
        <p className="py-1 text-xs text-ink-faint" style={{ paddingLeft: depth * 16 + 36 }}>No subfolders</p>
      )}
      {open && children?.length > 0 && (
        <ul>
          {children.map((c) => (
            <PickerNode key={c.prefix} scope={scope} node={c} depth={depth + 1} selected={selected} onSelect={onSelect} disabledPrefixes={disabledPrefixes} />
          ))}
        </ul>
      )}
    </li>
  );
}

export default function MoveCopyDialog({ open, scope, mode = 'move', sourcePrefixes = [], onClose, onSubmit, busy }) {
  const [roots, setRoots] = useState([]);
  const [selected, setSelected] = useState('');
  const verb = mode === 'copy' ? 'Copy' : 'Move';

  useEffect(() => {
    if (!open) return;
    setSelected('');
    driveApi.tree(scope, '').then((res) => setRoots(res.folders || [])).catch(() => setRoots([]));
  }, [open, scope]);

  return (
    <Modal open={open} onClose={busy ? undefined : onClose} label={`${verb} to a folder`} maxWidth="max-w-lg">
      <div className="p-6">
        <h2 className="text-lg font-semibold">{verb} to…</h2>
        <p className="mt-1 text-sm text-ink-muted">Pick a destination folder.</p>

        <div className="custom-scrollbar mt-4 max-h-[50vh] overflow-y-auto rounded-lg border border-line bg-sunken p-1">
          <button type="button" onClick={() => setSelected('')} aria-pressed={selected === ''} className={`row ${selected === '' ? 'row-active' : ''}`}>
            <HardDrive size={16} aria-hidden className="text-accent-ink" />
            Drive root
          </button>
          <ul>
            {roots.map((r) => (
              <PickerNode
                key={r.prefix}
                scope={scope}
                node={r}
                depth={0}
                selected={selected}
                onSelect={setSelected}
                disabledPrefixes={mode === 'move' ? sourcePrefixes : []}
              />
            ))}
          </ul>
        </div>

        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn btn-neutral" disabled={busy}>Cancel</button>
          <button type="button" onClick={() => onSubmit(selected)} disabled={busy} className="btn btn-primary">{busy ? 'Working…' : verb}</button>
        </div>
      </div>
    </Modal>
  );
}
