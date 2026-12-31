'use client';

import { useEffect, useRef } from 'react';

/**
 * Keyboard behaviour for a `role="menu"`: the first item is focused on open,
 * arrows, Home and End move, Escape and Tab close, and focus then returns to
 * the element that had it before.
 *
 * Spread the result on the menu element.
 */
export default function useMenu(open, onClose) {
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const opener = document.activeElement;
    const menu = ref.current;
    menu?.querySelector('[role^="menuitem"]:not(:disabled)')?.focus({ preventScroll: true });
    return () => {
      const active = document.activeElement;
      const lost = active === document.body || menu?.contains(active);
      if (lost && opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [open]);

  const onKeyDown = (e) => {
    if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }
    // Space presses a button natively, but not a link.
    if (e.key === ' ' && document.activeElement?.matches('a[href]')) {
      e.preventDefault();
      e.stopPropagation();
      document.activeElement.click();
      return;
    }
    const items = [...ref.current.querySelectorAll('[role^="menuitem"]:not(:disabled)')];
    const at = items.indexOf(document.activeElement);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: items.length - 1 }[e.key];
    if (to === undefined || !items.length) return;
    e.preventDefault();
    e.stopPropagation();
    items[(to + items.length) % items.length].focus();
  };

  return { ref, role: 'menu', onKeyDown };
}
