'use client';

import { useSyncExternalStore } from 'react';
import { MOD_LABEL } from '@/app/lib/shortcuts';

const subscribe = () => () => {};

/**
 * ⌘ or Ctrl, for anything that is on the page at load. The server cannot know the
 * device, so the first render says Ctrl everywhere and React corrects it after
 * hydration. Using MOD_LABEL directly there is a hydration error on Apple devices.
 */
export default function ModKey() {
  return useSyncExternalStore(subscribe, () => MOD_LABEL, () => 'Ctrl');
}
