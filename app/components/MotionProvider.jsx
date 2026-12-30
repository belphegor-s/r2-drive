'use client';

import { LazyMotion, MotionConfig } from 'framer-motion';

const loadFeatures = () => import('@/app/lib/motionFeatures').then((mod) => mod.default);

// `strict` throws if a component uses `motion.*`, which would pull the whole
// library back into the bundle. Use `m.*` from 'framer-motion/m' instead.
export default function MotionProvider({ children }) {
  return (
    <LazyMotion features={loadFeatures} strict>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  );
}
