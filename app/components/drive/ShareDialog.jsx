'use client';

import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Plus, X } from 'lucide-react';
import Modal from '@/app/components/Modal';
import CopyButton from '@/app/components/docs/CopyButton';
import copyToClipboard from '@/utils/copyToClipboard';

const MULTIPLIERS = { seconds: 1, minutes: 60, hours: 3600, days: 86400 };
const MAX_EXPIRY = 604800; // 7 days

export default function ShareDialog({ open, fileKey, onClose }) {
  const [expiry, setExpiry] = useState(30);
  const [customExpiry, setCustomExpiry] = useState('');
  const [customExpiryUnit, setCustomExpiryUnit] = useState('minutes');
  const [sendEmail, setSendEmail] = useState(false);
  const [emails, setEmails] = useState(['']);
  const [generating, setGenerating] = useState(false);
  const [generatedLink, setGeneratedLink] = useState('');

  useEffect(() => {
    if (!open) {
      setExpiry(30); setCustomExpiry(''); setCustomExpiryUnit('minutes');
      setSendEmail(false); setEmails(['']); setGenerating(false);
      setGeneratedLink('');
    }
  }, [open]);

  const calcExpirySeconds = (cap = true) => {
    if (expiry !== 'custom') return Number(expiry);
    const v = parseInt(customExpiry);
    if (!v || v <= 0) return 30;
    const total = v * MULTIPLIERS[customExpiryUnit];
    return cap ? Math.min(total, MAX_EXPIRY) : total;
  };

  const generate = async () => {
    if (generating || !fileKey) return;
    if (expiry === 'custom') {
      const v = parseInt(customExpiry);
      if (!v || v <= 0) { toast.error('Enter a valid duration'); return; }
      if (calcExpirySeconds(false) > MAX_EXPIRY) {
        toast.error('Max expiry is 7 days');
        return;
      }
    }
    setGenerating(true);
    try {
      const res = await fetch('/api/upload/private/presign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          key: fileKey,
          expiry: calcExpirySeconds(true),
          emails: sendEmail ? emails.filter((e) => e.trim()) : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed');
      setGeneratedLink(data.url);
      await copyToClipboard(data.url);
      toast.success(data?.message || 'Pre-signed URL generated', { duration: 5000 });
    } catch (err) {
      toast.error(err.message || 'Failed to generate');
    } finally {
      setGenerating(false);
    }
  };

  const updateEmail = (idx, value) => {
    setEmails((prev) => prev.map((v, i) => (i === idx ? value : v)));
  };
  const addEmail = () => {
    if (emails.length >= 10) { toast.error('Up to 10 recipients'); return; }
    setEmails((prev) => [...prev, '']);
  };
  const removeEmail = (idx) => setEmails((prev) => prev.filter((_, i) => i !== idx));

  const expiryDisplay = (() => {
    if (expiry !== 'custom' || !customExpiry) return null;
    const total = calcExpirySeconds(false);
    if (total > MAX_EXPIRY) return <span className="text-danger">The longest a link can last is 7 days.</span>;
    const days = Math.floor(total / 86400);
    const hours = Math.floor((total % 86400) / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const seconds = total % 60;
    const parts = [];
    if (days) parts.push(`${days}d`);
    if (hours) parts.push(`${hours}h`);
    if (minutes) parts.push(`${minutes}m`);
    if (seconds) parts.push(`${seconds}s`);
    return `Duration: ${parts.join(' ')}`;
  })();

  return (
    <Modal open={open} onClose={generating ? undefined : onClose} label="Share with a signed link">
      <form onSubmit={(e) => { e.preventDefault(); generate(); }} className="space-y-5 p-6">
        <div>
          <h2 className="text-lg font-semibold">Share with a signed link</h2>
          <p className="mt-1 text-sm text-ink-muted">Anyone with the link can open the file until it expires.</p>
        </div>

        <div>
          <label htmlFor="share-expiry" className="field-label">Expires after</label>
          <select
            id="share-expiry"
            data-autofocus
            value={expiry}
            onChange={(e) => setExpiry(e.target.value === 'custom' ? 'custom' : Number(e.target.value))}
            className="custom-input"
            disabled={generating}
          >
            <option value={30}>30 seconds</option>
            <option value={60}>1 minute</option>
            <option value={120}>2 minutes</option>
            <option value={300}>5 minutes</option>
            <option value={600}>10 minutes</option>
            <option value={900}>15 minutes</option>
            <option value={1800}>30 minutes</option>
            <option value={2700}>45 minutes</option>
            <option value={3600}>1 hour</option>
            <option value="custom">Custom</option>
          </select>
          {expiry === 'custom' && (
            <div className="mt-2 grid grid-cols-2 gap-2">
              <input
                type="number"
                min="1"
                inputMode="numeric"
                value={customExpiry}
                onChange={(e) => setCustomExpiry(e.target.value)}
                aria-label="Duration"
                placeholder="Duration"
                className="custom-input"
                disabled={generating}
              />
              <select value={customExpiryUnit} onChange={(e) => setCustomExpiryUnit(e.target.value)} aria-label="Unit" className="custom-input" disabled={generating}>
                <option value="seconds">Seconds</option>
                <option value="minutes">Minutes</option>
                <option value="hours">Hours</option>
                <option value="days">Days</option>
              </select>
            </div>
          )}
          {expiryDisplay && <p role="status" className="mt-2 text-xs text-ink-muted">{expiryDisplay}</p>}
        </div>

        <label className="flex min-h-6 cursor-pointer items-center gap-2 text-sm">
          <input type="checkbox" checked={sendEmail} onChange={() => setSendEmail((p) => !p)} className="size-4 accent-accent-fill" disabled={generating} />
          Send the link by email
        </label>

        {sendEmail && (
          <fieldset>
            <legend className="field-label">Recipients</legend>
            <div className="custom-scrollbar -m-1 max-h-44 space-y-2 overflow-y-auto p-1">
              {emails.map((v, i) => (
                <div key={i} className="flex gap-2">
                  <input
                    type="email"
                    placeholder="name@example.com"
                    aria-label={`Recipient ${i + 1}`}
                    value={v}
                    onChange={(e) => updateEmail(i, e.target.value)}
                    className="custom-input min-w-0 flex-1"
                    required
                    disabled={generating}
                  />
                  {emails.length > 1 && (
                    <button type="button" onClick={() => removeEmail(i)} className="btn btn-ghost btn-icon" aria-label={`Remove recipient ${i + 1}`} disabled={generating}>
                      <X aria-hidden />
                    </button>
                  )}
                </div>
              ))}
            </div>
            <button type="button" onClick={addEmail} className="btn btn-ghost btn-sm mt-2" disabled={generating}>
              <Plus aria-hidden /> Add recipient
            </button>
          </fieldset>
        )}

        {generatedLink && (
          <div className="space-y-3 rounded-lg border border-line bg-sunken p-3">
            <a href={generatedLink} target="_blank" rel="noopener noreferrer" className="block max-h-24 overflow-y-auto break-all text-xs text-accent-ink hover:underline">{generatedLink}</a>
            <CopyButton text={generatedLink} label="Copy link" />
          </div>
        )}

        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn btn-neutral" disabled={generating}>{generatedLink ? 'Done' : 'Cancel'}</button>
          <button type="submit" className="btn btn-primary" disabled={generating}>{generating ? 'Creating…' : 'Create link'}</button>
        </div>
      </form>
    </Modal>
  );
}
