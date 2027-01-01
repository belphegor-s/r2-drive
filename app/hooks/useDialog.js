'use client';

import { useEffect, useRef } from 'react';

const FOCUSABLE =
  'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, iframe, audio[controls], video[controls], [tabindex]:not([tabindex="-1"])';

// Open dialogs, oldest first. Only the last one owns Escape and Tab.
const stack = [];

/**
 * Everything a modal owes the keyboard: focus moves in, Tab stays in, Escape
 * closes, and focus goes back to whatever opened it.
 *
 * Put the returned ref on the panel and give that panel `tabIndex={-1}`,
 * `role="dialog"`, `aria-modal` and a label. A field with `autoFocus` keeps the
 * focus it took; otherwise `[data-autofocus]` gets it, then the panel.
 *
 * With no `onClose`, Escape is swallowed and the dialog stays.
 */
export default function useDialog(open, onClose) {
  const ref = useRef(null);
  const opener = useRef(null);
  const wasOpen = useRef(false);
  const close = useRef(onClose);

  // Read during render: by the time effects run, an `autoFocus` field inside the
  // dialog has already replaced the element we need to return to.
  if (open && !wasOpen.current && typeof document !== 'undefined') opener.current = document.activeElement;
  wasOpen.current = open;

  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    if (!open) return undefined;
    const entry = {};
    stack.push(entry);

    const panel = ref.current;
    if (panel && !panel.contains(document.activeElement)) {
      (panel.querySelector('[data-autofocus]') || panel).focus({ preventScroll: true });
    }

    const onKeyDown = (e) => {
      if (stack[stack.length - 1] !== entry || e.isComposing) return;
      if (e.key === 'Escape') {
        // An open dropdown inside the dialog closes first.
        if (e.target.closest?.('[data-select-open]')) return;
        e.preventDefault();
        e.stopPropagation();
        close.current?.();
        return;
      }
      if (e.key !== 'Tab' || !ref.current) return;
      const items = [...ref.current.querySelectorAll(FOCUSABLE)].filter((el) => el.getClientRects().length);
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      const outside = !ref.current.contains(active);
      if (!first) {
        e.preventDefault();
        ref.current.focus();
      } else if (e.shiftKey && (outside || active === first || active === ref.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (outside || active === last)) {
        e.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      stack.splice(stack.indexOf(entry), 1);
      const active = document.activeElement;
      const lost = !active || active === document.body || panel?.contains(active);
      if (lost && opener.current?.isConnected) opener.current.focus({ preventScroll: true });
    };
  }, [open]);

  return ref;
}
