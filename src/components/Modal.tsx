// A simple animated modal shell (backdrop, Escape to close, focus on open)
// for dialogs that are not a confirm/cancel question.

import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { Icon, type IconName } from './Icon';

export interface ModalProps {
  open: boolean;
  title: string;
  icon?: IconName;
  wide?: boolean;
  onClose: () => void;
  closeLabel: string;
  /** Element to focus when the modal opens (defaults to the panel). */
  initialFocus?: RefObject<HTMLElement | null>;
  children: ReactNode;
}

export function Modal({ open, title, icon = 'info', wide, onClose, closeLabel, initialFocus, children }: ModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  // Parents pass inline callbacks; keep the latest in a ref so live-data
  // re-renders do not re-run the open effect (which would steal focus).
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);
  useEffect(() => {
    if (!open) return;
    const restore = document.activeElement as HTMLElement | null;
    const t = setTimeout(() => {
      const panel = panelRef.current;
      // Do not steal focus from something the user already clicked inside.
      if (!panel || panel.contains(document.activeElement)) return;
      const target = initialFocus?.current;
      if (target) {
        target.focus();
        if (target instanceof HTMLInputElement) target.select();
      } else panel.focus();
    }, 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(t);
      window.removeEventListener('keydown', onKey);
      restore?.focus?.();
    };
    // initialFocus is a stable ref object
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="dialog-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={onClose}>
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            tabIndex={-1}
            className={`dialog modal${wide ? ' modal-wide' : ''}`}
            initial={{ opacity: 0, y: 18, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 380, damping: 30 }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <header className="modal-head">
              <div className="dialog-icon">
                <Icon name={icon} size={20} />
              </div>
              <h2>{title}</h2>
              <button className="icon-btn" aria-label={closeLabel} onClick={onClose}>
                <Icon name="close" size={15} />
              </button>
            </header>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
