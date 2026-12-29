'use client';

import { useEffect, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import copyToClipboard from '@/utils/copyToClipboard';

export default function CopyButton({ text, label = 'Copy', className = '' }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(timer);
  }, [copied]);

  return (
    <button
      type="button"
      onClick={async () => setCopied(await copyToClipboard(text))}
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border border-line bg-raised px-2.5 py-1.5 text-xs text-ink-muted transition-colors hover:bg-hover hover:text-ink ${className}`}
    >
      {copied ? <Check size={13} className="text-positive" /> : <Copy size={13} />}
      <span aria-live="polite">{copied ? 'Copied' : label}</span>
    </button>
  );
}
