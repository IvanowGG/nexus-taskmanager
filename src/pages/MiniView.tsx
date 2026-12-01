// The compact tray pop-up: CPU and RAM gauges, sparklines and top processes.

import { Ring, Sparkline } from '../components/Chart';
import { AppIcon } from '../components/AppIcon';
import { Icon } from '../components/Icon';
import { getBackend } from '../lib/api';
import { formatBytes } from '../lib/format';
import { useT } from '../lib/i18n';
import { getMeta, useMetaVersion } from '../lib/meta';
import { displayName } from '../lib/processTree';
import { useSettings } from '../lib/settingsContext';
import { useLive } from '../lib/store';

export function MiniView() {
  const { t } = useT();
  useMetaVersion();
  const { settings } = useSettings();
  const snap = useLive((s) => s.snapshot);
  const history = useLive((s) => s.history);
  const tick = useLive((s) => s.tick);
  const processes = useLive((s) => s.processes);
  const memPct = snap ? (snap.memory.used / Math.max(1, snap.memory.total)) * 100 : 0;
  const top = [...processes].sort((a, b) => b.cpu - a.cpu).slice(0, 3);

  return (
    <div className="mini">
      <div className="mini-head" data-tauri-drag-region>
        <img src="/logo.svg" alt="" width={18} height={18} />
        <span>{t('appName')}</span>
        <button className="mini-open" onClick={() => void getBackend().then((b) => b.showMain())}>
          {t('mini.open')} <Icon name="external" size={12} />
        </button>
      </div>
      <div className="mini-body">
        <Ring value={snap?.cpu.total ?? 0} color="var(--chart-cpu)" label={t('col.cpu')} size={78} />
        <Ring value={memPct} color="var(--chart-mem)" label={t('mini.ram')} size={78} sub={snap ? formatBytes(snap.memory.used) : ''} />
        <div className="mini-sparks">
          <Sparkline series={[{ values: history.cpu, color: 'var(--chart-cpu)' }]} points={40} max={100} tick={tick} animation={settings.animation} durationMs={settings.refreshMs} height={34} />
          <Sparkline series={[{ values: history.mem, color: 'var(--chart-mem)' }]} points={40} max={100} tick={tick} animation={settings.animation} durationMs={settings.refreshMs} height={34} />
        </div>
      </div>
      <ul className="mini-top" aria-label={t('mini.top')}>
        {top.map((p) => (
          <li key={p.pid}>
            <AppIcon exe={p.exe} name={p.name} size={14} />
            <span className="ellipsis">{displayName(p, (e) => getMeta(e))}</span>
            <b>{p.cpu.toFixed(1)}%</b>
          </li>
        ))}
      </ul>
    </div>
  );
}
