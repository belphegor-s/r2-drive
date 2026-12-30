'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';

/**
 * A dialog whose code is only downloaded the first time it opens. It stays
 * mounted afterwards, so closing still animates.
 */
export default function lazyDialog(load) {
  const Dialog = dynamic(load, { ssr: false });
  return function LazyDialog(props) {
    const [wanted, setWanted] = useState(Boolean(props.open));
    if (props.open && !wanted) setWanted(true);
    return wanted ? <Dialog {...props} /> : null;
  };
}
