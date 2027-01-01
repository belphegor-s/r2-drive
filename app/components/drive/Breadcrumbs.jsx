'use client';

import { useState } from 'react';
import { ChevronRight, HardDrive, MoreHorizontal } from 'lucide-react';
import useDropTarget from '@/app/hooks/useDropTarget';

const MAX_VISIBLE = 4;

function Crumb({ crumb, isLast, onNavigate, onDropItems }) {
  const { over, dropProps } = useDropTarget(onDropItems && ((payload) => onDropItems(crumb.prefix, payload)));

  return (
    <button
      type="button"
      onClick={() => onNavigate(crumb.prefix)}
      {...dropProps}
      aria-current={isLast ? 'location' : undefined}
      className={`btn btn-ghost btn-sm px-2 text-base ${over ? 'bg-accent/25 ring-1 ring-accent' : ''} ${isLast ? 'font-medium !text-ink' : 'font-normal'}`}
      title={crumb.prefix || 'Drive root'}
    >
      {crumb.icon}
      <span className="max-w-40 truncate">{crumb.label}</span>
    </button>
  );
}

export default function Breadcrumbs({ scope, prefix, onNavigate, onDropItems }) {
  const [expanded, setExpanded] = useState(false);
  const segments = (prefix || '').split('/').filter(Boolean);
  const rootLabel = scope === 'private' ? 'Private' : 'Public';

  const crumbs = [
    { label: rootLabel, prefix: '', icon: <HardDrive aria-hidden /> },
    ...segments.map((seg, i) => ({
      label: seg,
      prefix: segments.slice(0, i + 1).join('/'),
    })),
  ];

  // Deep paths collapse in the middle so the trail never pushes the toolbar
  // out of view; clicking the ellipsis reveals the full chain.
  const collapsed = !expanded && crumbs.length > MAX_VISIBLE + 1;
  const shown = collapsed ? [crumbs[0], ...crumbs.slice(-MAX_VISIBLE)] : crumbs;

  return (
    <nav aria-label="Breadcrumb">
      <ol className="custom-scrollbar flex items-center gap-0.5 overflow-x-auto py-0.5">
      {shown.map((c, i) => {
        const isLast = i === shown.length - 1;
        const showEllipsis = collapsed && i === 0;
        return (
          <li key={c.prefix || 'root'} className="flex shrink-0 items-center gap-0.5">
            <Crumb crumb={c} isLast={isLast} onNavigate={onNavigate} onDropItems={onDropItems} />
            {!isLast && <ChevronRight size={14} aria-hidden className="shrink-0 text-ink-faint" />}
            {showEllipsis && (
              <>
                <button
                  type="button"
                  onClick={() => setExpanded(true)}
                  className="btn btn-ghost btn-icon btn-sm"
                  title="Show full path"
                  aria-label="Show full path"
                >
                  <MoreHorizontal aria-hidden />
                </button>
                <ChevronRight size={14} aria-hidden className="shrink-0 text-ink-faint" />
              </>
            )}
          </li>
        );
      })}
      </ol>
    </nav>
  );
}
