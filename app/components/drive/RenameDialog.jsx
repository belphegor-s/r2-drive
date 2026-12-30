'use client';

import { useEffect, useState } from 'react';
import Modal from '@/app/components/Modal';

export default function RenameDialog({ open, initialName = '', onClose, onSubmit, busy, title = 'Rename' }) {
  const [name, setName] = useState(initialName);
  useEffect(() => { setName(initialName); }, [initialName, open]);

  return (
    <Modal open={open} onClose={busy ? undefined : onClose} label={title}>
      <form
        onSubmit={(e) => { e.preventDefault(); if (name.trim()) onSubmit(name.trim()); }}
        className="space-y-4 p-6"
      >
        <h2 className="text-lg font-semibold">{title}</h2>
        <label className="block">
          <span className="field-label">Name</span>
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="custom-input"
            autoComplete="off"
            disabled={busy}
            onFocus={(e) => {
              const dot = e.target.value.lastIndexOf('.');
              if (dot > 0) e.target.setSelectionRange(0, dot);
            }}
          />
        </label>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn btn-neutral" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={busy || !name.trim() || name === initialName}>{busy ? 'Saving…' : 'Save'}</button>
        </div>
      </form>
    </Modal>
  );
}
