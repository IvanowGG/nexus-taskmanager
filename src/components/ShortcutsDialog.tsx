import { Fragment } from 'react';
import { useT } from '../lib/i18n';
import { useSettings } from '../lib/settingsContext';
import { SHORTCUT_GROUPS } from '../lib/shortcuts';
import { Modal } from './Modal';

export function Keys({ combo }: { combo: string[] }) {
  return (
    <span className="keys">
      {combo.map((k, i) => (
        <Fragment key={`${k}-${i}`}>
          {i > 0 && <span className="keys-plus">+</span>}
          <kbd>{k}</kbd>
        </Fragment>
      ))}
    </span>
  );
}

export function ShortcutsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useT();
  const { settings } = useSettings();
  return (
    <Modal open={open} title={t('keys.title')} icon="keyboard" wide onClose={onClose} closeLabel={t('common.close')}>
      <div className="shortcut-groups">
        {SHORTCUT_GROUPS.map((g) => (
          <section key={g.title} className="shortcut-group">
            <h3>{t(g.title)}</h3>
            <dl>
              {g.items.map((item) => {
                // Show the hotkey the user actually configured.
                const keys = item.label === 'keys.hotkey' ? (settings.hotkey ? [settings.hotkey.split('+')] : []) : item.keys;
                if (!keys.length) return null;
                return (
                  <div key={item.label} className="shortcut-row">
                    <dt>{t(item.label)}</dt>
                    <dd>
                      {keys.map((combo, i) => (
                        <Fragment key={i}>
                          {i > 0 && <span className="keys-or">/</span>}
                          <Keys combo={combo} />
                        </Fragment>
                      ))}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </section>
        ))}
      </div>
    </Modal>
  );
}
