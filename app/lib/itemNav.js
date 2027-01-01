/**
 * Index of the item visually above or below another one.
 *
 * Measured from the page rather than computed from a column count, because the
 * folder and file sections have different columns and uneven last rows.
 *
 * @param {HTMLElement|null} container  holds the `[data-item-index]` elements
 * @param {number} index
 * @param {1|-1} direction  1 is down
 * @returns {number} the same index when there is nothing further that way
 */
export function verticalNeighbor(container, index, direction) {
  const at = (i) => container?.querySelector(`[data-item-index="${i}"]`)?.getBoundingClientRect();
  const from = at(index);
  if (!from) return index;

  const center = from.left + from.width / 2;
  let best = index;
  let bestDistance = Infinity;
  let rowTop = null;

  for (let i = index + direction; ; i += direction) {
    const rect = at(i);
    if (!rect) break;
    if (Math.abs(rect.top - from.top) < 2) continue; // still on the same row
    rowTop ??= rect.top;
    if (Math.abs(rect.top - rowTop) >= 2) break; // past the next row
    const distance = Math.abs(rect.left + rect.width / 2 - center);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = i;
    }
  }
  return best;
}
