'use client';

import { useLayoutEffect, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import * as m from 'framer-motion/m';
import useMenu from '@/app/hooks/useMenu';

const EDGE = 8;

export default function ContextMenu({ menu, items, onClose }) {
  const menuProps = useMenu(Boolean(menu), onClose);
  const { ref } = menuProps;
  const [pos, setPos] = useState({ left: EDGE, top: EDGE });

  // Measured before paint, so the menu never flashes in the wrong place. The
  // offset sizes ignore the entry animation's scale.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!menu || !el) return;
    const fit = (at, size, room) => Math.max(EDGE, Math.min(at, room - size - EDGE));
    setPos({ left: fit(menu.x, el.offsetWidth, window.innerWidth), top: fit(menu.y, el.offsetHeight, window.innerHeight) });
  }, [menu, ref]);

  return (
    <AnimatePresence>
      {menu && (
        <m.div
          {...menuProps}
          aria-label="Actions"
          initial={{ opacity: 0, scale: 0.97 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.12 }}
          style={pos}
          className="menu overlay custom-scrollbar fixed z-[60] max-h-[calc(100dvh-1rem)] min-w-56 overflow-y-auto rounded-xl"
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.preventDefault()}
        >
          {items.map((it, i) =>
            it.divider ? (
              <div key={`d-${i}`} role="separator" className="my-1 border-t border-line" />
            ) : (
              <button
                key={it.label}
                type="button"
                role="menuitem"
                tabIndex={-1}
                disabled={it.disabled}
                onClick={() => {
                  // Close first, so focus is back on the file before a dialog
                  // records where to return it.
                  onClose();
                  setTimeout(it.onClick, 0);
                }}
                className={`row ${it.danger ? 'row-danger' : ''}`}
              >
                {it.icon}
                <span className="flex-1 truncate">{it.label}</span>
                {it.shortcut && <kbd aria-hidden className="kbd hidden shrink-0 sm:inline-flex">{it.shortcut}</kbd>}
              </button>
            ),
          )}
        </m.div>
      )}
    </AnimatePresence>
  );
}
