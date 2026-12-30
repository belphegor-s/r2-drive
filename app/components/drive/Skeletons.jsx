// Layout-matched placeholders. They mirror the real grid/list geometry so the
// content does not jump when the listing arrives.

export function GridSkeleton({ count = 12 }) {
  return (
    <div role="status" className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
      <span className="sr-only">Loading files</span>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="overflow-hidden rounded-xl border border-line bg-surface">
          <div className="skeleton aspect-[4/3] sm:aspect-square" />
          <div className="flex h-13 flex-col justify-center gap-2 px-3">
            <div className="skeleton h-3 w-3/4 rounded" />
            <div className="skeleton h-2.5 w-1/3 rounded" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function ListSkeleton({ count = 10 }) {
  return (
    <div role="status" className="overflow-hidden rounded-xl border border-line bg-surface">
      <span className="sr-only">Loading files</span>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex h-10 items-center gap-3 border-b border-line px-3 last:border-0">
          <div className="skeleton size-4 rounded" />
          <div className="skeleton size-4 rounded" />
          <div className="skeleton h-3 rounded" style={{ width: `${30 + ((i * 13) % 40)}%` }} />
        </div>
      ))}
    </div>
  );
}
