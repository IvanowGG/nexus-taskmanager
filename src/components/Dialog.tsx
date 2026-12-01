import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, type ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

export interface DialogProps {
  open: boolean;
  title: string;
  icon?: IconName;
  tone?: 'default' | 'danger';
  children?: ReactNode;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  busy?: boolean;
  extra?: ReactNode;
}

export function Dialog({ open, title, icon = 'alert', tone = 'default', children, confirmLabel, cancelLabel, onConfirm, onCancel, busy, extra }: DialogProps) {
  const confirmRef = useRef<HTMLButtonElement>(null);
  // Keep the latest callback without re-running the focus effect on every render.
  const cancelRef = useRef(onCancel);
  useEffect(() => {
    cancelRef.current = onCancel;
  }, [onCancel]);
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => confirmRef.current?.focus(), 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cancelRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(t);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="dialog-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={onCancel}>
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className={`dialog dialog-${tone}`}
            initial={{ opacity: 0, y: 18, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 380, damping: 30 }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="dialog-icon">
              <Icon name={icon} size={22} />
            </div>
            <h2>{title}</h2>
            <div className="dialog-body">{children}</div>
            {extra}
            <div className="dialog-actions">
              <button className="btn" onClick={onCancel}>
                {cancelLabel}
              </button>
              <button ref={confirmRef} className={`btn ${tone === 'danger' ? 'btn-danger' : 'btn-primary'}`} onClick={onConfirm} disabled={busy}>
                {confirmLabel}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
