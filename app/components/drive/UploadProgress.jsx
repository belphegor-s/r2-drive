'use client';

import { AnimatePresence } from 'framer-motion';
import * as m from 'framer-motion/m';
import { CheckCircle2, AlertCircle, X, Ban, Loader2 } from 'lucide-react';

const STATUS = {
  uploading: { icon: Loader2, className: 'animate-spin text-accent-ink' },
  done: { icon: CheckCircle2, className: 'text-positive', say: 'finished' },
  error: { icon: AlertCircle, className: 'text-danger', say: 'failed' },
  cancelled: { icon: Ban, className: 'text-ink-faint', say: 'cancelled' },
};

export default function UploadProgress({ batches, onDismiss, onCancel, lift = false }) {
  return (
    <div className="fixed right-4 z-50 w-[min(360px,calc(100%-2rem))] space-y-2 transition-all" style={{ bottom: lift ? 96 : 16 }}>
      {/* Only outcomes are announced. Reading out every percent would drown
          everything else. */}
      <div role="status" className="sr-only">
        {batches.filter((b) => STATUS[b.status].say).map((b) => <p key={b.id}>{b.label}: {STATUS[b.status].say}</p>)}
      </div>

      <AnimatePresence>
        {batches.map((b) => {
          const inflight = b.status === 'uploading';
          const { icon: Icon, className } = STATUS[b.status];
          const percent = Math.round(b.percent || 0);
          return (
            <m.div
              key={b.id}
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 24 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="overlay overflow-hidden rounded-xl"
            >
              <div className="flex items-center gap-2 py-1.5 pl-3 pr-1.5">
                <Icon size={16} aria-hidden className={`shrink-0 ${className}`} />
                <span className="min-w-0 flex-1 truncate text-sm font-medium" title={b.label}>{b.label}</span>
                {inflight && !b.indeterminate && <span aria-hidden className="text-xs tabular-nums text-ink-muted">{percent}%</span>}
                {inflight ? (
                  <button type="button" onClick={() => onCancel(b.id)} className="btn btn-neutral btn-sm" aria-label={`Cancel: ${b.label}`}>Cancel</button>
                ) : (
                  <button type="button" onClick={() => onDismiss(b.id)} className="btn btn-ghost btn-icon btn-sm" aria-label={`Dismiss: ${b.label}`}>
                    <X aria-hidden />
                  </button>
                )}
              </div>

              {inflight && (
                <div
                  role="progressbar"
                  aria-label={b.label}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={b.indeterminate ? undefined : percent}
                  className="h-1 overflow-hidden bg-raised"
                >
                  <div
                    className={`h-full bg-accent ${b.indeterminate ? 'progress-indeterminate w-1/3' : 'transition-[width]'}`}
                    style={b.indeterminate ? undefined : { width: `${percent}%` }}
                  />
                </div>
              )}

              {b.message && <p className={`px-3 py-2 text-xs ${b.status === 'error' ? 'text-danger' : 'text-ink-muted'}`}>{b.message}</p>}
            </m.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
