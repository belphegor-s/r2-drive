/**
 * Stop a double-click from selecting text.
 *
 * `user-select: none` on the tile is not enough: when Chrome double-clicks a
 * non-selectable element it walks up to the nearest selectable ancestor and
 * selects a range there instead, which is how double-clicking a file ends up
 * highlighting half the page.
 *
 * The selection is started by the *default action of the second mousedown*, so
 * cancelling only that one kills it at the source. `click` and `dblclick` still
 * fire normally, and because the first mousedown is untouched, HTML5 drag still
 * initiates.
 */
export function preventDoubleClickSelection(event) {
  if (event.detail > 1) event.preventDefault();
}

/** Drop any stray selection left over from a rapid click sequence. */
export function clearSelection() {
  const selection = window.getSelection?.();
  if (selection && !selection.isCollapsed) selection.removeAllRanges();
}

let lastPress = '';
if (typeof document !== 'undefined') {
  document.addEventListener('pointerdown', (e) => { lastPress = e.pointerType; }, { capture: true, passive: true });
}

/**
 * What caused a click: 'mouse', 'touch', 'pen', or '' for a keyboard or assistive tech.
 *
 * Never read `pointerType` from the click itself. iOS Safari says "mouse" for a tap
 * (WebKit bug 282988) and older versions say nothing; the press before it is right.
 */
export function clickSource(event) {
  return event?.detail ? lastPress : '';
}

/** Whether a click came from a finger. Without a press to go by, ask the device. */
export function isTouch(event) {
  const source = clickSource(event);
  return source ? source === 'touch' : window.matchMedia('(pointer: coarse)').matches;
}
