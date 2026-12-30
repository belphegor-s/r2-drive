'use client';

import { useEffect, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import copyToClipboard from '@/utils/copyToClipboard';

export default function CopyButton({ text, label = 'Copy', className = 'btn-sm' }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(timer);
  }, [copied]);

  return (
    <button type="button" onClick={async () => setCopied(await copyToClipboard(text))} className={`btn btn-neutral ${className}`}>
      {copied ? <Check aria-hidden className="text-positive" /> : <Copy aria-hidden />}
      <span aria-live="polite">{copied ? 'Copied' : label}</span>
    </button>
  );
}
