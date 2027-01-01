'use client';

import { useId, useState } from 'react';
import { ChevronsDownUp, ChevronsUpDown } from 'lucide-react';

/** The contents list on small screens: collapsed until asked for. */
export default function ContentsToggle({ children }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const Icon = open ? ChevronsDownUp : ChevronsUpDown;

  return (
    <div className="panel lg:hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={id}
        className="flex min-h-12 w-full items-center justify-between rounded-[inherit] px-4 text-sm font-medium transition-colors hover:bg-raised"
      >
        Contents
        <Icon size={18} aria-hidden className="text-ink-muted" />
      </button>
      {/* Animates to its natural height; `inert` keeps hidden links out of reach. */}
      <div id={id} inert={!open} className={`grid transition-[grid-template-rows] duration-200 ${open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
        <div className="overflow-hidden">
          <div className="border-t border-line p-2">{children}</div>
        </div>
      </div>
    </div>
  );
}
