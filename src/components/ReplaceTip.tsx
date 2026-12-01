// First-run tip: "make Ctrl+Shift+Esc open Nexus". Shown once, bottom-right,
// until the user opens the settings card or dismisses it.

import { AnimatePresence, motion } from 'framer-motion';
import { useT } from '../lib/i18n';
import { shouldShowReplaceTip } from '../lib/replace';
import { useSettings } from '../lib/settingsContext';
import type { ReplacementStatus } from '../lib/types';
import { Icon } from './Icon';
import { Keys } from './ShortcutsDialog';

export function ReplaceTip({ status, onSetup }: { status: ReplacementStatus | null; onSetup: () => void }) {
  const { t } = useT();
  const { settings, update } = useSettings();
  const show = shouldShowReplaceTip(status, settings.replaceTipDismissed);
  const dismiss = () => update({ replaceTipDismissed: true });
  return (
    <AnimatePresence>
      {show && (
        <motion.aside
          className="tip-card"
          role="status"
          aria-label={t('tip.replace.title')}
          initial={{ opacity: 0, y: 24, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 16, scale: 0.98 }}
          transition={{ type: 'spring', stiffness: 300, damping: 28, delay: 0.6 }}
        >
          <div className="tip-keys" aria-hidden="true">
            <Keys combo={['Ctrl', 'Shift', 'Esc']} />
          </div>
          <b>{t('tip.replace.title')}</b>
          <p className="muted small">{t('tip.replace.body')}</p>
          <div className="tip-actions">
            <button className="btn ghost" onClick={dismiss}>
              {t('tip.replace.dismiss')}
            </button>
            <button
              className="btn btn-primary"
              onClick={() => {
                dismiss();
                onSetup();
              }}
            >
              <Icon name="shield" size={14} /> {t('tip.replace.setup')}
            </button>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
