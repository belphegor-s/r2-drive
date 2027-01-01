import { ITEM_GRID } from './FileGrid';

// Layout-matched placeholders. They mirror the real grid/list geometry so the
// content does not jump when the listing arrives.

export function GridSkeleton({ count = 12 }) {
  return (
    <div role="status">
      <span className="sr-only">Loading files</span>
      <div className="skeleton mb-2 h-5 w-16 rounded" />
      <div className={ITEM_GRID}>
        {Array.from({ length: count }, (_, i) => (
          <div key={i} className="rounded-xl border border-transparent bg-surface p-1.5 pt-1">
            <div className="flex h-10 items-center gap-2 px-1.5">
              <div className="skeleton size-4 shrink-0 rounded" />
              <div className="skeleton h-3 rounded" style={{ width: `${45 + ((i * 17) % 40)}%` }} />
            </div>
            <div className="skeleton aspect-[4/3] rounded-lg" />
            <div className="px-1.5 pb-1 pt-2.5"><div className="skeleton h-2.5 w-1/2 rounded" /></div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ListSkeleton({ count = 10 }) {
  return (
    <div role="status">
      <span className="sr-only">Loading files</span>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex h-12 items-center gap-3 border-b border-line px-3">
          <div className="skeleton size-4 rounded" />
          <div className="skeleton size-5 rounded" />
          <div className="skeleton h-3 rounded" style={{ width: `${30 + ((i * 13) % 40)}%` }} />
        </div>
      ))}
    </div>
  );
}
