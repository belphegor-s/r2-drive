'use client';

import { useCallback, useEffect, useState } from 'react';
import { formatDistanceToNow } from 'date-fns';
import toast from 'react-hot-toast';
import { X, Trash2, RotateCcw, Loader2 } from 'lucide-react';
import Modal from '@/app/components/Modal';
import { driveApi } from '@/app/lib/driveClient';
import { formatCompactBytes } from '@/utils/formatFileSize';
import { FolderIcon, FileTypeIcon } from './fileIcons';

export default function TrashDialog({ open, scope, onClose, onChanged }) {
  const [state, setState] = useState({ loading: true, entries: [], bytes: 0, retentionDays: null });
  const [busyToken, setBusyToken] = useState(null);
  // 'all' or an entry token: whatever is one click from permanent deletion.
  const [confirming, setConfirming] = useState(null);

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true }));
    try {
      const res = await driveApi.trash.list(scope);
      setState({ loading: false, entries: res.entries || [], bytes: res.bytes || 0, retentionDays: res.retentionDays });
    } catch (err) {
      setState({ loading: false, entries: [], bytes: 0, retentionDays: null });
      toast.error(err.message || 'Failed to load trash');
    }
  }, [scope]);

  useEffect(() => {
    if (open) {
      setConfirming(null);
      load();
    }
  }, [open, load]);

  const restore = async (entry) => {
    setBusyToken(entry.token);
    try {
      await driveApi.trash.restore(scope, entry.token);
      toast.success(`Restored “${entry.name}”`);
      await load();
      onChanged?.();
    } catch (err) {
      toast.error(err.message || 'Restore failed');
    } finally {
      setBusyToken(null);
    }
  };

  const purge = async (entry) => {
    setBusyToken(entry.token);
    try {
      await driveApi.trash.purge(scope, entry.token);
      toast.success(`Deleted “${entry.name}” permanently`);
      await load();
      onChanged?.();
    } catch (err) {
      toast.error(err.message || 'Delete failed');
    } finally {
      setBusyToken(null);
    }
  };

  const emptyAll = async () => {
    setBusyToken('__all__');
    try {
      await driveApi.trash.empty(scope);
      toast.success('Trash emptied');
      setConfirming(null);
      await load();
      onChanged?.();
    } catch (err) {
      toast.error(err.message || 'Failed to empty trash');
    } finally {
      setBusyToken(null);
    }
  };

  return (
    <Modal open={open} onClose={onClose} label="Trash" maxWidth="max-w-2xl" layer="z-[65]" className="flex flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line py-2.5 pl-5 pr-3">
        <h2 className="font-semibold">Trash</h2>
        {state.bytes > 0 && <span className="text-sm text-ink-muted">{formatCompactBytes(state.bytes)}</span>}
        <div className="ml-auto flex items-center gap-2">
          {state.entries.length > 0 && (
            confirming === 'all' ? (
              <>
                <button type="button" onClick={() => setConfirming(null)} className="btn btn-neutral btn-sm">Cancel</button>
                <button type="button" onClick={emptyAll} disabled={Boolean(busyToken)} className="btn btn-danger btn-sm">Delete everything</button>
              </>
            ) : (
              <button type="button" onClick={() => setConfirming('all')} className="btn btn-neutral btn-sm">Empty trash</button>
            )
          )}
          <button type="button" onClick={onClose} className="btn btn-ghost btn-icon" aria-label="Close">
            <X aria-hidden />
          </button>
        </div>
      </div>

      <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto">
        {state.loading ? (
          <div role="status" className="space-y-2 p-4">
            <span className="sr-only">Loading trash</span>
            {[0, 1, 2].map((i) => (
              <div key={i} className="skeleton h-12 rounded-lg" />
            ))}
          </div>
        ) : state.entries.length === 0 ? (
          <div className="px-6 py-16 text-center text-sm">
            <p className="font-medium">Trash is empty</p>
            <p className="mt-1 text-ink-muted">Files you delete are kept here until you empty it.</p>
          </div>
        ) : (
          <ul className="divide-y divide-line">
            {state.entries.map((entry) => {
              const busy = busyToken === entry.token;
              return (
                <li key={entry.token} className="flex flex-wrap items-center gap-3 py-3 pl-5 pr-3">
                  {entry.kind === 'folder' ? <FolderIcon size={18} /> : <FileTypeIcon name={entry.name} size={18} />}
                  <div className="min-w-40 flex-1">
                    <p className="truncate text-sm" title={entry.name}>{entry.name}</p>
                    <p className="truncate text-xs text-ink-muted">
                      {entry.originalFolder ? `from ${entry.originalFolder}` : 'from drive root'}
                      {' · '}
                      {entry.deletedAt ? `${formatDistanceToNow(new Date(entry.deletedAt))} ago` : 'unknown'}
                      {' · '}
                      {formatCompactBytes(entry.size)}
                      {entry.objects > 1 ? ` · ${entry.objects} files` : ''}
                    </p>
                  </div>
                  <div className="ml-auto flex gap-2">
                    {confirming === entry.token ? (
                      <>
                        <button type="button" onClick={() => setConfirming(null)} disabled={busy} className="btn btn-neutral btn-sm">Cancel</button>
                        <button type="button" onClick={() => purge(entry)} disabled={busy} className="btn btn-danger btn-sm">Delete forever</button>
                      </>
                    ) : (
                      <>
                        <button type="button" onClick={() => restore(entry)} disabled={busy} className="btn btn-neutral btn-sm" aria-label={`Restore ${entry.name}`}>
                          {busy ? <Loader2 aria-hidden className="animate-spin" /> : <RotateCcw aria-hidden />}
                          Restore
                        </button>
                        <button type="button" onClick={() => setConfirming(entry.token)} disabled={busy} className="btn btn-ghost btn-icon btn-sm" title="Delete permanently" aria-label={`Delete ${entry.name} permanently`}>
                          <Trash2 aria-hidden />
                        </button>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <p className="shrink-0 border-t border-line px-5 py-3 text-xs text-ink-muted">
        Items in the trash still use R2 storage
        {state.retentionDays ? ` and are deleted for good after ${state.retentionDays} days.` : '. Empty it to free up space.'}
      </p>
    </Modal>
  );
}
