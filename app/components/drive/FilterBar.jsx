'use client';

const LABELS = {
  folder: 'Folders',
  image: 'Images',
  video: 'Video',
  audio: 'Audio',
  pdf: 'PDF',
  doc: 'Docs',
  text: 'Text & code',
  archive: 'Archives',
  other: 'Other',
};

/**
 * Type filters. Only categories actually present in the current listing are
 * offered, so the row stays short and never dead-ends on an empty result.
 * Pressing the active one again clears it.
 */
export default function FilterBar({ counts = {}, active, onChange }) {
  const entries = Object.entries(counts).filter(([, n]) => n > 0);
  if (entries.length < 2) return null;

  return (
    <div role="group" aria-label="Filter by type" className="flex flex-wrap items-center gap-1.5">
      {entries.map(([cat, n]) => (
        <button key={cat} type="button" onClick={() => onChange(active === cat ? null : cat)} aria-pressed={active === cat} className="btn btn-neutral btn-sm">
          {LABELS[cat] || cat}
          <span className="tabular-nums opacity-75">{n}</span>
        </button>
      ))}
    </div>
  );
}
