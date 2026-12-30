'use client';

import { AnimatePresence } from 'framer-motion';
import * as m from 'framer-motion/m';
import useDialog from '@/app/hooks/useDialog';

const Modal = ({
  open,
  onClose,
  label,
  children,
  maxWidth = 'max-w-md',
  layer = 'z-50',
  className = '',
  closeOnBackdrop = true,
}) => {
  const ref = useDialog(open, onClose);

  return (
    <AnimatePresence>
      {open && (
        <m.div
          className={`fixed inset-0 ${layer} flex items-center justify-center bg-black/65 p-4`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          // Mousedown on the backdrop itself, not click: dragging a text
          // selection out of a field ends in a click here and must not close.
          onMouseDown={closeOnBackdrop ? (e) => e.target === e.currentTarget && onClose?.() : undefined}
        >
          <m.div
            ref={ref}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label={label}
            className={`overlay custom-scrollbar max-h-full w-full overflow-y-auto overscroll-contain rounded-2xl outline-none ${maxWidth} ${className}`}
            initial={{ scale: 0.98, y: 8 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.98 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          >
            {children}
          </m.div>
        </m.div>
      )}
    </AnimatePresence>
  );
};

export default Modal;
