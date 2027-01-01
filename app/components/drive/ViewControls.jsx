'use client';

import { ArrowUpDown, LayoutGrid, List } from 'lucide-react';
import Select from '@/app/components/Select';

const SORT_OPTIONS = [
  { value: 'modified:desc', label: 'Newest first' },
  { value: 'modified:asc', label: 'Oldest first' },
  { value: 'name:asc', label: 'Name A–Z' },
  { value: 'name:desc', label: 'Name Z–A' },
  { value: 'size:desc', label: 'Largest first' },
  { value: 'size:asc', label: 'Smallest first' },
  { value: 'type:asc', label: 'Type A–Z' },
];

/** Sort order and grid/list, beside the folder they apply to. */
export default function ViewControls({ view, setView, sort, setSort }) {
  return (
    <div className="flex shrink-0 items-center gap-2">
      <Select
        aria-label="Sort order"
        value={`${sort.by}:${sort.dir}`}
        options={SORT_OPTIONS}
        onChange={(value) => {
          const [by, dir] = value.split(':');
          setSort({ by, dir });
        }}
        icon={ArrowUpDown}
        compact
        className="sm:w-40"
      />

      <div role="group" aria-label="View" className="segmented">
        {[['grid', 'Grid view', LayoutGrid], ['list', 'List view', List]].map(([mode, name, Icon]) => (
          <button key={mode} type="button" onClick={() => setView(mode)} className="segmented-item" title={name} aria-label={name} aria-pressed={view === mode}>
            <Icon aria-hidden />
          </button>
        ))}
      </div>
    </div>
  );
}
