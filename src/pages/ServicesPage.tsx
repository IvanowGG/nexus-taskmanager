import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../components/Icon';
import { useToast } from '../components/Toast';
import { Segmented } from '../components/controls';
import { errorMessage, getBackend } from '../lib/api';
import { useT } from '../lib/i18n';
import { filterServices, type ServiceFilter as Filter } from '../lib/services';
import type { ServiceInfo } from '../lib/types';


export function ServicesPage({ query }: { query: string }) {
  const { t } = useT();
  const toast = useToast();
  const [list, setList] = useState<ServiceInfo[] | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);

  const load = useCallback(async () => {
    try {
      const b = await getBackend();
      const l = await b.listServices();
      if (alive.current) setList(l);
    } catch (e) {
      toast(t('err.generic', { msg: errorMessage(e) }), 'error');
      setList([]);
    }
  }, [t, toast]);

  useEffect(() => {
    alive.current = true;
    const first = setTimeout(() => void load(), 0);
    const id = setInterval(() => void load(), 3000);
    return () => {
      alive.current = false;
      clearTimeout(first);
      clearInterval(id);
    };
  }, [load]);

  const shown = useMemo(() => filterServices(list ?? [], filter, query), [list, filter, query]);
  const sel = list?.find((s) => s.name === selected) ?? null;
  const running = (list ?? []).filter((s) => s.status === 'running').length;

  const control = async (start: boolean, restart = false) => {
    if (!sel) return;
    setBusy(true);
    try {
      const b = await getBackend();
      if (restart) {
        await b.controlService(sel.name, false);
        // give the SCM a moment to stop it before starting again
        for (let i = 0; i < 20; i++) {
          await new Promise((r) => setTimeout(r, 300));
          const l = await b.listServices();
          if (l.find((s) => s.name === sel.name)?.status === 'stopped') break;
        }
        await b.controlService(sel.name, true);
      } else {
        await b.controlService(sel.name, start);
      }
      toast(t('svc.done', { name: sel.displayName, action: restart ? t('svc.restart') : start ? t('svc.start') : t('svc.stop') }), 'success');
      setTimeout(() => void load(), 600);
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>{t('svc.title')}</h1>
          <p className="muted">{list ? t('svc.subtitle', { n: list.length, running }) : t('common.loading')}</p>
        </div>
        <div className="head-actions">
          <button className="btn" disabled={!sel || busy || sel.status !== 'stopped'} onClick={() => void control(true)}>
            <Icon name="play" size={14} /> {t('svc.start')}
          </button>
          <button className="btn" disabled={!sel || busy || sel.status !== 'running'} onClick={() => void control(false)}>
            <Icon name="stop" size={14} /> {t('svc.stop')}
          </button>
          <button className="btn" disabled={!sel || busy || sel.status !== 'running'} onClick={() => void control(true, true)}>
            <Icon name="refresh" size={14} /> {t('svc.restart')}
          </button>
        </div>
      </header>
      <div className="toolbar">
        <Segmented<Filter>
          label={t('svc.status')}
          layoutId="svc-filter"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: t('svc.filter.all') },
            { value: 'running', label: t('svc.filter.running') },
            { value: 'stopped', label: t('svc.filter.stopped') },
          ]}
        />
        <span className="muted small">
          <Icon name="shield" size={13} /> {t('common.admin')}
        </span>
      </div>
      <div className="card list-card scroll-card">
        <div className="list-head services-grid">
          <span>{t('svc.display')}</span>
          <span>{t('svc.name')}</span>
          <span>{t('svc.status')}</span>
          <span>{t('svc.startType')}</span>
          <span className="right">PID</span>
        </div>
        <div className="list-scroll">
          {list && shown.length === 0 && <div className="table-empty">{query ? t('common.noMatches', { q: query }) : t('common.empty')}</div>}
          {shown.map((s) => (
            <button
              key={s.name}
              className={`list-row services-grid${selected === s.name ? ' selected' : ''}`}
              onClick={() => setSelected(s.name)}
              onDoubleClick={() => void control(s.status !== 'running')}
              title={s.description}
            >
              <span className="ellipsis">
                <b>{s.displayName}</b>
              </span>
              <span className="muted ellipsis">{s.name}</span>
              <span>
                <span className={`pill pill-${s.status}`}>{t(`svc.state.${s.status}`)}</span>
              </span>
              <span className="muted">{t(`svc.type.${s.startType}`)}</span>
              <span className="right mono">{s.pid || ''}</span>
            </button>
          ))}
        </div>
      </div>
      {sel && (
        <div className="card svc-desc">
          <b>{sel.displayName}</b>
          <p className="muted">{sel.description || '—'}</p>
        </div>
      )}
    </div>
  );
}
