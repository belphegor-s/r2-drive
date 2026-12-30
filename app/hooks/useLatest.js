'use client';

import { useLayoutEffect, useRef } from 'react';

/** A stable ref to the newest value, so memoised children can call fresh handlers. */
export default function useLatest(value) {
  const ref = useRef(value);
  useLayoutEffect(() => {
    ref.current = value;
  });
  return ref;
}
