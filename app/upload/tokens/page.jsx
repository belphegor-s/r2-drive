'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import { formatDistanceToNow, format } from 'date-fns';
import { BookOpen, KeyRound, Plus, TriangleAlert } from 'lucide-react';
import Navbar from '@/app/components/Navbar';
import Modal from '@/app/components/Modal';
import ConfirmDialog from '@/app/components/drive/ConfirmDialog';
import CopyButton from '@/app/components/docs/CopyButton';
import { tokenApi } from '@/app/lib/driveClient';

const SCOPES = [
  { id: 'upload', label: 'Upload', hint: 'Add new files. Never overwrites.' },
  { id: 'list', label: 'List', hint: 'See file names, sizes and dates.' },
  { id: 'download', label: 'Download', hint: 'Read file contents.' },
  { id: 'delete', label: 'Delete', hint: 'Move files to Trash.' },
];

const EXPIRY = [
  { value: '', label: 'Never' },
  { value: '30', label: '30 days' },
  { value: '90', label: '90 days' },
  { value: '365', label: '1 year' },
];

const STATUS_STYLE = {
  active: 'text-positive',
  expired: 'text-warn',
  revoked: 'text-ink-faint',
};

const ago = (iso) => formatDistanceToNow(new Date(iso), { addSuffix: true });
const day = (iso) => format(new Date(iso), 'd MMM yyyy');

function CreateForm({ onCreated, onCancel }) {
  const [name, setName] = useState('');
  const [prefix, setPrefix] = useState('');
  const [scopes, setScopes] = useState(['upload']);
  const [expiry, setExpiry] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      onCreated(await tokenApi.create({ name, prefix, scopes, expiresInDays: expiry ? Number(expiry) : null }));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const toggle = (id) => setScopes((prev) => (prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id]));

  return (
    <form onSubmit={submit} className="space-y-5 p-5 sm:p-6">
      <h2 className="text-lg font-semibold">Create token</h2>

      <label className="block text-sm">
        <span className="field-label">Name</span>
        <input className="custom-input" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required autoFocus placeholder="picloud backup" autoComplete="off" />
      </label>

      <label className="block text-sm">
        <span className="field-label">Folder</span>
        <input className="custom-input font-mono" value={prefix} onChange={(e) => setPrefix(e.target.value)} required placeholder="backups/picloud/" autoComplete="off" autoCapitalize="none" spellCheck={false} />
        <span className="mt-1.5 block text-xs text-ink-muted">The token only works inside this folder of your private drive.</span>
      </label>

      <fieldset className="text-sm">
        <legend className="field-label">Scopes</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {SCOPES.map((s) => (
            <label key={s.id} className={`flex cursor-pointer gap-2.5 rounded-lg border p-3 transition-colors ${scopes.includes(s.id) ? 'border-accent bg-accent/10' : 'border-line bg-raised hover:bg-hover'}`}>
              <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-accent-fill" checked={scopes.includes(s.id)} onChange={() => toggle(s.id)} />
              <span>
                <span className="block font-medium">{s.label}</span>
                <span className="block text-xs text-ink-muted">{s.hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <label className="block text-sm">
        <span className="field-label">Expires</span>
        <select className="custom-input" value={expiry} onChange={(e) => setExpiry(e.target.value)}>
          {EXPIRY.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </label>

      {error && <p role="alert" className="text-sm text-danger">{error}</p>}

      <div className="flex justify-end gap-2">
        <button type="button" className="btn btn-neutral" onClick={onCancel} disabled={busy}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={busy || scopes.length === 0}>{busy ? 'Creating…' : 'Create token'}</button>
      </div>
    </form>
  );
}

function NewToken({ secret, token, onDone }) {
  return (
    <div className="space-y-4 p-5 sm:p-6">
      <h2 className="text-lg font-semibold">Copy your token</h2>
      <p className="flex items-start gap-2 text-sm text-ink-muted">
        <TriangleAlert size={16} aria-hidden className="mt-0.5 shrink-0 text-warn" />
        This is the only time “{token.name}” is shown. If you lose it, revoke it and create another.
      </p>
      <code className="block break-all rounded-lg border border-line bg-sunken p-3 text-sm">{secret}</code>
      <div className="flex justify-end gap-2">
        <CopyButton text={secret} label="Copy token" className="" />
        <button type="button" className="btn btn-primary" onClick={onDone}>Done</button>
      </div>
    </div>
  );
}

function TokenRow({ token, onRevoke }) {
  return (
    <li className={`flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between ${token.status === 'active' ? '' : 'bg-canvas/40'}`}>
      <div className="min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-baseline gap-x-2.5">
          <span className="break-words font-medium">{token.name}</span>
          <span className={`text-xs capitalize ${STATUS_STYLE[token.status]}`}>{token.status}</span>
        </div>
        <code className="block break-all text-xs text-ink-muted">{token.prefix}</code>
        <p className="text-xs text-ink-muted">
          Can {token.scopes.join(', ')}
          {' · '}
          {token.lastUsedAt ? `Used ${ago(token.lastUsedAt)}` : 'Never used'}
          {' · '}
          {token.revokedAt ? `Revoked ${day(token.revokedAt)}` : token.expiresAt ? `${token.status === 'expired' ? 'Expired' : 'Expires'} ${day(token.expiresAt)}` : 'No expiry'}
        </p>
      </div>
      {token.status === 'active' && (
        <button type="button" className="btn btn-neutral self-start sm:self-auto" aria-label={`Revoke ${token.name}`} onClick={() => onRevoke(token)}>Revoke</button>
      )}
    </li>
  );
}

export default function TokensPage() {
  const [tokens, setTokens] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState(null);
  const [revoking, setRevoking] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoadError('');
    try {
      setTokens((await tokenApi.list()).tokens);
    } catch (err) {
      setLoadError(err.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const revoke = async () => {
    setBusy(true);
    try {
      await tokenApi.revoke(revoking.id);
      toast.success('Token revoked');
      setRevoking(null);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-dvh bg-canvas">
      <Navbar />
      <main id="main" tabIndex={-1} className="mx-auto outline-none max-w-3xl px-4 py-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold">API tokens</h1>
            <p className="mt-1 text-sm text-ink-muted">Let scripts reach one folder of your private drive.</p>
          </div>
          <div className="flex gap-2">
            <Link href="/docs/api" className="btn btn-neutral"><BookOpen aria-hidden /> Docs</Link>
            <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}><Plus aria-hidden /> Create token</button>
          </div>
        </div>

        {loadError ? (
          <div role="alert" className="panel p-6 text-sm">
            <p>Tokens could not be loaded: {loadError}</p>
            <button type="button" className="btn btn-neutral mt-3" onClick={load}>Try again</button>
          </div>
        ) : tokens === null ? (
          <div role="status" className="panel space-y-3 p-4">
            <span className="sr-only">Loading tokens</span>
            <div className="skeleton h-5 w-40 rounded" />
            <div className="skeleton h-4 w-64 max-w-full rounded" />
          </div>
        ) : tokens.length === 0 ? (
          <div className="panel flex flex-col items-center gap-2 px-6 py-12 text-center">
            <KeyRound size={24} aria-hidden className="text-ink-faint" />
            <p className="font-medium">No tokens yet</p>
            <p className="max-w-sm text-sm text-ink-muted">Create one for each device, so you can revoke it without affecting the others.</p>
          </div>
        ) : (
          <ul className="panel divide-y divide-line">
            {tokens.map((t) => <TokenRow key={t.id} token={t} onRevoke={setRevoking} />)}
          </ul>
        )}
      </main>

      <Modal open={creating} onClose={() => setCreating(false)} label="Create token" maxWidth="max-w-lg" closeOnBackdrop={false}>
        <CreateForm
          onCancel={() => setCreating(false)}
          onCreated={(result) => {
            setCreating(false);
            setCreated(result);
            load();
          }}
        />
      </Modal>

      {/* No onClose: the token is unrecoverable, so only "Done" dismisses it. */}
      <Modal open={Boolean(created)} label="Copy your token" maxWidth="max-w-lg" closeOnBackdrop={false}>
        {created && <NewToken secret={created.secret} token={created.token} onDone={() => setCreated(null)} />}
      </Modal>

      <ConfirmDialog
        open={Boolean(revoking)}
        onClose={() => setRevoking(null)}
        onConfirm={revoke}
        busy={busy}
        danger
        title="Revoke token?"
        message={`“${revoking?.name}” stops working at once and cannot be turned back on. Upload and download URLs it already requested work until they expire, at most 15 minutes.`}
        confirmLabel="Revoke"
      />
    </div>
  );
}
