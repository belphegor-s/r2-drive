'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { clickSource } from '@/app/lib/interaction';

const EDGE = 8; // px kept free at the window edges
const GAP = 4;
const MAX_HEIGHT = 320;
const TYPEAHEAD_MS = 600;

/**
 * A styled select that keeps the habits of the native one: arrows, Home, End,
 * Page keys and typing a few letters move; Enter, Space and Tab choose; Escape
 * and clicking away cancel; a mouse can press, drag to an option and let go.
 *
 * Focus stays on the button and `aria-activedescendant` points at the option.
 * The list is a popover, so it sits in the top layer and no dialog clips it.
 *
 * Name it with a `<label htmlFor>` (or `aria-label`). `onChange` gets the value.
 *
 * @param {{ value: string|number, label: string }[]} options
 * @param {import('react').ComponentType} [icon]  replaces the chevron
 * @param {boolean} [compact]  only the icon below `sm`
 */
export default function Select({ id, value, options, onChange, disabled, icon: Icon = ChevronDown, compact = false, className = '', ...rest }) {
  const autoId = useId();
  const baseId = id || autoId;
  const optionId = (i) => `${baseId}-option-${i}`;
  const selected = options.findIndex((o) => o.value === value);

  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const buttonRef = useRef(null);
  const listRef = useRef(null);
  const typed = useRef({ text: '', at: 0 });
  const dragging = useRef(false); // the press that opened the list is still down

  const show = (index = selected) => {
    setActive(Math.max(0, index));
    setOpen(true);
  };
  const choose = (index) => {
    setOpen(false);
    const option = options[index];
    if (option && option.value !== value) onChange(option.value);
  };

  // Placed before paint: below the button, or above when there is more room.
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!open || !list) return undefined;
    list.showPopover?.();
    const at = buttonRef.current.getBoundingClientRect();
    list.style.minWidth = `${at.width}px`;
    const below = window.innerHeight - at.bottom - GAP - EDGE;
    const above = at.top - GAP - EDGE;
    const wanted = Math.min(list.scrollHeight + 2, MAX_HEIGHT);
    const up = below < wanted && above > below;
    const height = Math.min(wanted, up ? above : below);
    const left = Math.min(at.left, window.innerWidth - list.offsetWidth - EDGE);
    list.style.maxHeight = `${height}px`;
    list.style.left = `${Math.max(EDGE, left)}px`;
    list.style.top = `${up ? at.top - GAP - height : at.bottom + GAP}px`;
    return () => list.hidePopover?.();
  }, [open]);

  useEffect(() => {
    if (open) listRef.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  useEffect(() => {
    if (!open) return undefined;
    const inside = (e) => e.target instanceof Node && (listRef.current?.contains(e.target) || buttonRef.current?.contains(e.target));
    const close = () => setOpen(false);
    const onPointerDown = (e) => !inside(e) && close();
    // The list is pinned to the window, so it would drift from its button. Close only
    // if the button did move: iOS also sends these events when its toolbar resizes.
    const start = buttonRef.current.getBoundingClientRect();
    const onMove = (e) => {
      if (inside(e)) return;
      const at = buttonRef.current.getBoundingClientRect();
      if (Math.abs(at.top - start.top) > 1 || Math.abs(at.left - start.left) > 1 || at.width !== start.width) close();
    };
    const onPointerUp = () => {
      dragging.current = false;
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('pointerup', onPointerUp);
    window.addEventListener('scroll', onMove, true);
    window.addEventListener('resize', onMove);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('scroll', onMove, true);
      window.removeEventListener('resize', onMove);
    };
  }, [open]);

  // Repeating one letter steps through the options that start with it.
  const typeahead = (char) => {
    const now = Date.now();
    const text = (now - typed.current.at > TYPEAHEAD_MS ? '' : typed.current.text) + char.toLowerCase();
    typed.current = { text, at: now };
    const repeated = [...text].every((c) => c === text[0]);
    const query = repeated ? text[0] : text;
    const from = (open ? active : Math.max(0, selected)) + (repeated ? 1 : 0);
    for (let i = 0; i < options.length; i += 1) {
      const at = (from + i) % options.length;
      if (!options[at].label.toLowerCase().startsWith(query)) continue;
      if (open) setActive(at);
      else choose(at);
      return;
    }
  };

  const onKeyDown = (e) => {
    if (e.ctrlKey || e.metaKey) return;
    const last = options.length - 1;
    const typing = e.key.length === 1 && (e.key !== ' ' || (typed.current.text && Date.now() - typed.current.at < TYPEAHEAD_MS));

    if (e.key === 'Tab') {
      if (open) choose(active);
      return; // focus moves on as usual
    }
    if (typing && !e.altKey) typeahead(e.key);
    else if (!open) {
      if (!['ArrowDown', 'ArrowUp', 'Enter', ' ', 'Home', 'End'].includes(e.key)) return;
      show({ Home: 0, End: last }[e.key]);
    } else if (e.key === 'Escape') setOpen(false);
    else if (e.key === 'Enter' || e.key === ' ' || (e.altKey && e.key === 'ArrowUp')) choose(active);
    else {
      const to = { ArrowDown: active + 1, ArrowUp: active - 1, Home: 0, End: last, PageDown: active + 8, PageUp: active - 8 }[e.key];
      if (to === undefined) return;
      setActive(Math.max(0, Math.min(last, to)));
    }
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <div className={`relative ${className}`}>
      <button
        {...rest}
        ref={buttonRef}
        id={baseId}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${baseId}-list`}
        aria-activedescendant={open ? optionId(active) : undefined}
        // Lets an enclosing dialog leave Escape to the open list.
        data-select-open={open || undefined}
        disabled={disabled}
        onKeyDown={onKeyDown}
        onBlur={() => setOpen(false)}
        onPointerDown={(e) => {
          if (e.pointerType !== 'mouse' || e.button !== 0) return;
          dragging.current = true;
          if (open) setOpen(false);
          else show();
        }}
        // Safari takes focus away from a pressed button, and losing it closes the list.
        onMouseDown={(e) => {
          e.preventDefault();
          e.currentTarget.focus({ preventScroll: true });
        }}
        onClick={(e) => {
          // The mouse was handled on press; this is touch and assistive tech.
          e.currentTarget.focus({ preventScroll: true });
          if (clickSource(e) === 'mouse') return;
          if (open) setOpen(false);
          else show();
        }}
        className={`custom-input select-trigger ${compact ? 'max-sm:w-(--control) max-sm:justify-center max-sm:px-0' : ''}`}
      >
        <span className={`min-w-0 flex-1 truncate text-left ${compact ? 'max-sm:sr-only' : ''}`}>{options[selected]?.label}</span>
        <Icon size={16} aria-hidden className={`shrink-0 text-ink-muted transition-transform ${open && Icon === ChevronDown ? 'rotate-180' : ''}`} />
      </button>

      <ul
        ref={listRef}
        id={`${baseId}-list`}
        role="listbox"
        aria-labelledby={baseId}
        popover="manual"
        hidden={!open}
        className="select-list overlay custom-scrollbar"
        // Keeps focus on the button while the list is used.
        onMouseDown={(e) => e.preventDefault()}
      >
        {open && options.map((o, i) => (
          <li
            key={o.value}
            id={optionId(i)}
            role="option"
            aria-selected={i === selected}
            data-active={i === active || undefined}
            onPointerMove={() => i !== active && setActive(i)}
            onPointerUp={() => dragging.current && choose(i)}
            onClick={() => choose(i)}
            className="select-option"
          >
            <Check size={16} aria-hidden className={`shrink-0 text-accent-ink ${i === selected ? '' : 'invisible'}`} />
            <span className="truncate">{o.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
