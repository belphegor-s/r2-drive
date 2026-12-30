'use client';

import { useEffect, useState } from 'react';
import Modal from '@/app/components/Modal';

export default function NewFolderModal({ open, onClose, onSubmit, busy }) {
  const [name, setName] = useState('');
  useEffect(() => { if (!open) setName(''); }, [open]);

  return (
    <Modal open={open} onClose={busy ? undefined : onClose} label="New folder">
      <form
        onSubmit={(e) => { e.preventDefault(); if (name.trim()) onSubmit(name.trim()); }}
        className="space-y-4 p-6"
      >
        <h2 className="text-lg font-semibold">New folder</h2>
        <label className="block">
          <span className="field-label">Name</span>
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} className="custom-input" autoComplete="off" disabled={busy} />
        </label>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn btn-neutral" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={busy || !name.trim()}>{busy ? 'Creating…' : 'Create'}</button>
        </div>
      </form>
    </Modal>
  );
}
