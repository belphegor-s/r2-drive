'use client';

import { useState } from 'react';
import { DRAG_MIME } from '@/app/lib/dnd';

/**
 * Accepts drive items dragged from the grid, list or tree.
 *
 * @param {((payload: object) => void)|undefined} onDropItems  undefined turns it off
 * @returns {{ over: boolean, dropProps: object }}
 */
export default function useDropTarget(onDropItems) {
  const [over, setOver] = useState(false);
  if (!onDropItems) return { over: false, dropProps: {} };

  const isDriveDrag = (e) => e.dataTransfer.types.includes(DRAG_MIME);
  return {
    over,
    dropProps: {
      onDragOver: (e) => {
        if (!isDriveDrag(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        setOver(true);
      },
      onDragLeave: () => setOver(false),
      onDrop: (e) => {
        if (!isDriveDrag(e)) return;
        e.preventDefault();
        e.stopPropagation();
        setOver(false);
        let payload;
        try {
          payload = JSON.parse(e.dataTransfer.getData(DRAG_MIME));
        } catch {
          return; // malformed payload: nothing to move
        }
        onDropItems(payload);
      },
    },
  };
}
