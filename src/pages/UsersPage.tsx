import { useEffect, useMemo, useState } from 'react';
import { AppIcon } from '../components/AppIcon';
import { hueFor } from '../lib/color';
import { Icon } from '../components/Icon';
import { getBackend } from '../lib/api';
import { formatBytes, formatPercent } from '../lib/format';
import { useT } from '../lib/i18n';
import { displayName } from '../lib/processTree';
import { getMeta, useMetaVersion } from '../lib/meta';
import { useLive } from '../lib/store';
import type { SessionInfo } from '../lib/types';
import { usageBySession } from '../lib/users';

export function UsersPage() {
  const { t } = useT();
  useMetaVersion();
  const processes = useLive((s) => s.processes);
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  useEffect(() => {
    let alive = true;
    const load = () =>
      getBackend()
        .then((b) => b.listSessions())
        .then((s) => alive && setSessions(s))
        .catch(() => {});
    void load();
    const id = setInterval(load, 5000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  const usage = useMemo(() => usageBySession(sessions, processes), [sessions, processes]);

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>{t('users.title')}</h1>
          <p className="muted">{t('users.subtitle', { n: sessions.length })}</p>
        </div>
      </header>
      <div className="user-grid">
        {usage.map((u) => {
          const name = u.session ? u.user : t('users.system');
          const hue = hueFor(name);
          return (
            <section key={u.key} className="card user-card">
              <div className="user-head">
                <span className="avatar" style={{ background: `linear-gradient(135deg, hsl(${hue} 75% 60%), hsl(${(hue + 50) % 360} 70% 45%))` }}>
                  {u.session ? name[0]?.toUpperCase() : <Icon name="shield" size={20} />}
                </span>
                <div>
                  <h2>{u.session ? `${u.session.domain ? `${u.session.domain}\\` : ''}${name}` : name}</h2>
                  <p className="muted small">
                    {u.session
                      ? `${t('users.session', { id: u.session.id })} · ${u.session.station} · ${u.session.state}${u.session.current ? ` · ${t('users.thisSession')}` : ''}`
                      : 'SYSTEM · LOCAL SERVICE · NETWORK SERVICE'}
                  </p>
                </div>
              </div>
              <div className="user-stats">
                <div>
                  <span className="muted small">{t('users.processes')}</span>
                  <b>{u.processes.length}</b>
                </div>
                <div>
                  <span className="muted small">{t('col.cpu')}</span>
                  <b>{formatPercent(Math.min(100, u.cpu), 1)}</b>
                </div>
                <div>
                  <span className="muted small">{t('col.memory')}</span>
                  <b>{formatBytes(u.memory)}</b>
                </div>
              </div>
              <h3 className="muted small">{t('users.top')}</h3>
              <ul className="top-list">
                {u.processes.slice(0, 6).map((p) => (
                  <li key={p.pid}>
                    <AppIcon exe={p.exe} name={p.name} size={16} />
                    <span className="ellipsis">{displayName(p, (e) => getMeta(e))}</span>
                    <span className="mono muted">{p.cpu.toFixed(1)}%</span>
                    <span className="mono">{formatBytes(p.memory)}</span>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
