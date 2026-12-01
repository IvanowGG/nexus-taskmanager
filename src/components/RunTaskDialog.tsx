import { useRef, useState } from 'react';
import { errorMessage, getBackend } from '../lib/api';
import { useT } from '../lib/i18n';
import { Modal } from './Modal';
import { Icon } from './Icon';
import { useToast } from './Toast';

/** "Run new task" — like Win+R or Task Manager's File > Run new task. */
export function RunTaskDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useT();
  const toast = useToast();
  const [command, setCommand] = useState('');
  const [admin, setAdmin] = useState(false);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const run = async () => {
    const cmd = command.trim();
    if (!cmd || busy) return;
    setBusy(true);
    try {
      const b = await getBackend();
      await b.runTask(cmd, admin);
      toast(t('run.started', { cmd }), 'success');
      onClose();
    } catch (e) {
      const msg = errorMessage(e);
      toast(msg.includes('cancel') ? t('err.cancelled') : msg, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} title={t('run.title')} icon="terminal" onClose={onClose} closeLabel={t('common.close')} initialFocus={inputRef}>
      <form
        className="run-form"
        onSubmit={(e) => {
          e.preventDefault();
          void run();
        }}
      >
        <p className="muted">{t('run.body')}</p>
        <input
          ref={inputRef}
          className="text-input"
          value={command}
          onChange={(e) => setCommand(e.target.value)}
          placeholder={t('run.placeholder')}
          aria-label={t('run.title')}
          spellCheck={false}
          autoComplete="off"
        />
        <label className="check">
          <input type="checkbox" checked={admin} onChange={(e) => setAdmin(e.target.checked)} />
          <Icon name="shield" size={14} /> {t('run.admin')}
        </label>
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button type="submit" className="btn btn-primary" disabled={!command.trim() || busy}>
            <Icon name="play" size={14} /> {t('run.ok')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
