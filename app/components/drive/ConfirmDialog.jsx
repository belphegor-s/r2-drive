'use client';

import Modal from '@/app/components/Modal';

export default function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  busy,
  title = 'Confirm',
  message,
  confirmLabel = 'Confirm',
  danger = false,
}) {
  return (
    <Modal open={open} onClose={busy ? undefined : onClose} label={title}>
      <div className="p-6">
        <h2 className="text-lg font-semibold">{title}</h2>
        {message && <div className="mt-3 whitespace-pre-line text-sm text-ink-muted">{message}</div>}
        <div className="mt-6 flex justify-end gap-2">
          {/* Focus starts on the safe choice when the other one is destructive. */}
          <button type="button" onClick={onClose} data-autofocus={danger || undefined} className="btn btn-neutral" disabled={busy}>Cancel</button>
          <button type="button" onClick={onConfirm} data-autofocus={!danger || undefined} disabled={busy} className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`}>
            {busy ? 'Working…' : confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}
