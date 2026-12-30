'use client';

import useDropTarget from './useDropTarget';
import useLongPress from './useLongPress';
import { preventDoubleClickSelection } from '@/app/lib/interaction';

/**
 * Behaviour shared by a grid tile and a list row: selection, opening, context
 * menu, drag source, folder drop target, and roving focus.
 *
 * `api` is a ref holding the current handlers. Items read it when an event
 * fires, which keeps their props stable and lets React.memo skip them.
 */
export default function useFileItem({ api, entry, index, isSelected, isTabStop }) {
  const openMenu = (e) => api.current.onItemContext({ ...entry, e });
  const longPress = useLongPress(({ x, y }) => openMenu({ clientX: x, clientY: y, preventDefault() {}, stopPropagation() {} }));
  const { over, dropProps } = useDropTarget(
    entry.kind === 'folder' ? (payload) => api.current.onDropIntoFolder(entry.item.prefix, payload) : undefined,
  );

  return {
    over,
    itemProps: {
      role: 'row',
      'aria-selected': isSelected,
      'aria-label': entry.kind === 'folder' ? `${entry.item.name}, folder` : entry.item.name,
      'data-item-index': index,
      tabIndex: isTabStop ? 0 : -1,
      draggable: true,
      onFocus: (e) => e.target === e.currentTarget && api.current.onItemFocus(index),
      onMouseDown: preventDoubleClickSelection,
      onClick: (e) => api.current.onItemClick({ ...entry, index, ids: api.current.ids, e }),
      onDoubleClick: () => api.current.onItemOpen(entry),
      onContextMenu: openMenu,
      onDragStart: (e) => api.current.onDragStartItem(e, entry),
      onTouchStart: longPress.onTouchStart,
      onTouchEnd: longPress.onTouchEnd,
      onTouchMove: longPress.onTouchMove,
      onTouchCancel: longPress.onTouchCancel,
      ...dropProps,
    },
    starProps: {
      type: 'button',
      tabIndex: isTabStop ? 0 : -1,
      onClick: (e) => {
        e.stopPropagation();
        api.current.onToggleStar(entry);
      },
      onDoubleClick: (e) => e.stopPropagation(),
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
