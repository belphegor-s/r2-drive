'use client';

import useDropTarget from './useDropTarget';
import useLongPress from './useLongPress';
import { preventDoubleClickSelection } from '@/app/lib/interaction';

const noop = () => {};

/**
 * Behaviour shared by a grid tile and a list row: selection, opening, context
 * menu, drag source, folder drop target, and roving focus.
 *
 * `api` is a ref holding the current handlers. Items read it when an event
 * fires, which keeps their props stable and lets React.memo skip them.
 */
export default function useFileItem({ api, entry, index, isSelected, isTabStop, isStarred }) {
  const { name } = entry.item;
  const openMenu = (e) => api.current.onItemContext({ ...entry, e });
  const openMenuAt = (x, y) => openMenu({ clientX: x, clientY: y, preventDefault: noop, stopPropagation: noop });
  const longPress = useLongPress(({ x, y }) => openMenuAt(x, y));
  const { over, dropProps } = useDropTarget(
    entry.kind === 'folder' ? (payload) => api.current.onDropIntoFolder(entry.item.prefix, payload) : undefined,
  );

  // Buttons inside an item act on their own: no select, no open.
  const button = (label, onClick) => ({
    type: 'button',
    'aria-label': label,
    title: label,
    onClick: (e) => {
      e.stopPropagation();
      onClick(e);
    },
    onDoubleClick: (e) => e.stopPropagation(),
  });

  return {
    over,
    itemProps: {
      role: 'row',
      'aria-selected': isSelected,
      'aria-label': `${name}${entry.kind === 'folder' ? ', folder' : ''}${isStarred ? ', starred' : ''}`,
      'data-item-index': index,
      tabIndex: isTabStop ? 0 : -1,
      draggable: true,
      onFocus: (e) => e.target === e.currentTarget && api.current.onItemFocus(index),
      onMouseDown: preventDoubleClickSelection,
      onClick: (e) => {
        // Lifting the finger after a long press also fires a click.
        if (longPress.consume()) return;
        api.current.onItemClick({ ...entry, index, ids: api.current.ids, e });
      },
      onDoubleClick: (e) => api.current.onItemOpen({ ...entry, e }),
      onContextMenu: openMenu,
      onDragStart: (e) => api.current.onDragStartItem(e, entry),
      onTouchStart: longPress.onTouchStart,
      onTouchEnd: longPress.onTouchEnd,
      onTouchMove: longPress.onTouchMove,
      onTouchCancel: longPress.onTouchCancel,
      ...dropProps,
    },
    // The row itself says whether it is selected and Space toggles it, so this
    // is a pointer target only and stays out of the Tab order.
    selectProps: {
      ...button(`${isSelected ? 'Deselect' : 'Select'} ${name}`, (e) =>
        api.current.onItemSelect({ ...entry, index, ids: api.current.ids, e })),
      tabIndex: -1,
    },
    menuProps: {
      ...button(`Actions for ${name}`, (e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        openMenuAt(rect.left, rect.bottom + 4);
      }),
      title: 'More actions',
      'aria-haspopup': 'menu',
      tabIndex: isTabStop ? 0 : -1,
    },
    starProps: {
      ...button(`${isStarred ? 'Remove star from' : 'Star'} ${name}`, () => api.current.onToggleStar(entry)),
      title: isStarred ? 'Remove star' : 'Star',
      tabIndex: isTabStop ? 0 : -1,
    },
  };
}

/** The listing as entries, in display order. Ids match the ones DrivePage uses. */
export function toEntries(folders, files) {
  return [
    ...folders.map((item) => ({ kind: 'folder', item, id: `folder:${item.prefix}` })),
    ...files.map((item) => ({ kind: 'file', item, id: item.key })),
  ];
}
