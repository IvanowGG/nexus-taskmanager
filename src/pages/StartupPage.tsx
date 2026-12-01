import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppIcon } from '../components/AppIcon';
import { Icon } from '../components/Icon';
import { useToast } from '../components/Toast';
import { Toggle } from '../components/controls';
import { errorMessage, getBackend } from '../lib/api';
import { useT, type MessageKey } from '../lib/i18n';
import { getMeta, useMetaVersion } from '../lib/meta';
import type { StartupItem, StartupSource } from '../lib/types';

const SCOPE: Record<StartupSource, MessageKey> = {
  userRun: 'startup.user',
  machineRun: 'startup.machine',
  machineRun32: 'startup.machine32',
  userFolder: 'startup.folderUser',
  machineFolder: 'startup.folderMachine',
};

export function StartupPage({ query }: { query: string }) {
  const { t } = useT();
  const toast = useToast();
  useMetaVersion();
  const [items, setItems] = useState<StartupItem[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const b = await getBackend();
      setItems(await b.listStartup());
    } catch (e) {
      toast(t('err.generic', { msg: errorMessage(e) }), 'error');
      setItems([]);
    }
  }, [t, toast]);

  useEffect(() => {
    const id = setTimeout(() => void load(), 0);
    return () => clearTimeout(id);
  }, [load]);

  const toggle = async (item: StartupItem, enabled: boolean) => {
    const key = `${item.source}:${item.name}`;
    setBusy(key);
    try {
      const b = await getBackend();
      await b.setStartupEnabled(item.source, item.name, enabled);
      toast(t('startup.toggled', { name: item.name, state: enabled ? t('common.enabled') : t('common.disabled') }), 'success');
      await load();
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(null);
    }
  };

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (items ?? []).filter((i) => !q || `${i.name} ${i.command} ${getMeta(i.exe)?.company ?? ''}`.toLowerCase().includes(q));
  }, [items, query]);

  const enabled = (items ?? []).filter((i) => i.enabled).length;

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>{t('startup.title')}</h1>
          <p className="muted">{items ? t('startup.subtitle', { n: items.length, on: enabled }) : t('common.loading')}</p>
        </div>
        <button className="btn ghost" onClick={() => void load()}>
          <Icon name="refresh" size={15} /> {t('common.refresh')}
        </button>
      </header>
      <div className="card list-card scroll-card">
        <div className="list-head startup-grid">
          <span>{t('col.name')}</span>
          <span>{t('startup.publisher')}</span>
          <span>{t('startup.scope')}</span>
          <span>{t('startup.command')}</span>
          <span className="right">{t('startup.status')}</span>
        </div>
        <div className="list-scroll">
          {items && shown.length === 0 && <div className="table-empty">{query ? t('common.noMatches', { q: query }) : t('common.empty')}</div>}
          {shown.map((item) => {
            const meta = getMeta(item.exe);
            const key = `${item.source}:${item.name}`;
            return (
              <div key={key} className={`list-row startup-grid${item.enabled ? '' : ' off'}`}>
                <span className="cell-name">
                  <AppIcon exe={item.exe} name={item.name} size={22} />
                  <span>
                    <b>{meta?.description || item.name.replace(/\.lnk$/i, '')}</b>
                    <small className="muted">{item.name}</small>
                  </span>
                </span>
                <span className="muted ellipsis">{meta?.company ?? '—'}</span>
                <span className="scope">
                  {t(SCOPE[item.source])}
                  {item.needsAdmin && (
                    <span className="admin-badge" title={t('common.admin')}>
                      <Icon name="shield" size={13} />
                    </span>
                  )}
                </span>
                <code className="ellipsis" title={item.command}>
                  {item.command}
                </code>
                <span className="right status-cell">
                  <span className={item.enabled ? 'on-label' : 'off-label'}>{item.enabled ? t('common.enabled') : t('common.disabled')}</span>
                  <Toggle checked={item.enabled} disabled={busy === key} label={item.name} onChange={(v) => void toggle(item, v)} />
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
