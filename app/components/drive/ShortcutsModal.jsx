'use client';

import { useEffect } from 'react';
import { X } from 'lucide-react';
import Modal from '@/app/components/Modal';
import { SHORTCUT_GROUPS, visibleShortcuts, formatCombo } from '@/app/lib/shortcuts';

const GROUPS = SHORTCUT_GROUPS.map((group) => ({
  group,
  items: visibleShortcuts().filter((s) => s.group === group),
})).filter((g) => g.items.length > 0);

export default function ShortcutsModal({ open, onClose }) {
  // "?" opened it, so "?" closes it too.
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key !== '?') return;
      e.preventDefault();
      onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <Modal open={open} onClose={onClose} label="Keyboard shortcuts" maxWidth="max-w-2xl" layer="z-[70]" className="flex flex-col">
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line py-2.5 pl-5 pr-3">
        <h2 className="font-semibold">Keyboard shortcuts</h2>
        <button type="button" onClick={onClose} className="btn btn-ghost btn-icon" aria-label="Close">
          <X aria-hidden />
        </button>
      </div>

      <div className="custom-scrollbar grid min-h-0 gap-x-10 gap-y-6 overflow-y-auto p-5 sm:grid-cols-2" tabIndex={0} role="group" aria-label="Shortcut list">
        {GROUPS.map(({ group, items }) => (
          <section key={group}>
            <h3 className="mb-1.5 text-sm font-semibold">{group}</h3>
            <dl>
              {items.map((s) => (
                <div key={s.id} className="flex items-center justify-between gap-3 py-1.5 text-sm">
                  <dt className="min-w-0 truncate text-ink-muted">{s.label}</dt>
                  <dd><kbd className="kbd">{formatCombo(s.combo, s.keyLabel)}</kbd></dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>

      <p className="shrink-0 border-t border-line px-5 py-3 text-xs text-ink-muted">
        Single-key shortcuts are ignored while you type in a field.
      </p>
    </Modal>
  );
}
