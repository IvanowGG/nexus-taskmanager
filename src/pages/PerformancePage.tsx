import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Chart, Sparkline, type Series } from '../components/Chart';
import { Icon, type IconName } from '../components/Icon';
import { Segmented } from '../components/controls';
import { getBackend } from '../lib/api';
import { formatBits, formatBytes, formatDuration, formatMhz, formatPercent, formatRate } from '../lib/format';
import { useT } from '../lib/i18n';
import { HISTORY_CHOICES, type AnimationLevel } from '../lib/settings';
import { useSettings } from '../lib/settingsContext';
import { useLive, type History } from '../lib/store';
import type { Snapshot, SystemInfo } from '../lib/types';
import { historyPoints } from '../lib/ui';

interface Resource {
  id: string;
  icon: IconName;
  title: string;
  subtitle: string;
  value: string;
  color: string;
  series: number[];
  max: number | 'auto';
}

function cssVar(name: string) {
  return `var(${name})`;
}

function useSystemInfo() {
  const [info, setInfo] = useState<SystemInfo | null>(null);
  useEffect(() => {
    let alive = true;
    getBackend()
      .then((b) => b.systemInfo())
      .then((i) => alive && setInfo(i))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return info;
}

function Stat({ label, value, accent }: { label: string; value: ReactNode; accent?: string }) {
  return (
    <div className="stat">
      <span className="stat-label">
        {accent && <i className="dot" style={{ background: accent }} />}
        {label}
      </span>
      <span className="stat-value">{value}</span>
    </div>
  );
}

export function PerformancePage() {
  const { t } = useT();
  const { settings, update } = useSettings();
  const snap = useLive((s) => s.snapshot);
  const history = useLive((s) => s.history);
  const tick = useLive((s) => s.tick);
  const info = useSystemInfo();
  const [selected, setSelected] = useState('cpu');
  const [coreView, setCoreView] = useState<'overall' | 'cores'>('overall');
  const points = historyPoints(settings.historySeconds, settings.refreshMs);
  const anim: AnimationLevel = settings.animation;

  const resources = useMemo<Resource[]>(() => {
    if (!snap) return [];
    const list: Resource[] = [
      {
        id: 'cpu',
        icon: 'cpu',
        title: t('perf.cpu'),
        subtitle: `${formatPercent(snap.cpu.total)} · ${formatMhz(snap.cpu.freqMhz)}`,
        value: formatPercent(snap.cpu.total),
        color: cssVar('--chart-cpu'),
        series: history.cpu,
        max: 100,
      },
      {
        id: 'mem',
        icon: 'memory',
        title: t('perf.memory'),
        subtitle: `${formatBytes(snap.memory.used)} / ${formatBytes(snap.memory.total)} (${formatPercent((snap.memory.used / Math.max(1, snap.memory.total)) * 100)})`,
        value: formatPercent((snap.memory.used / Math.max(1, snap.memory.total)) * 100),
        color: cssVar('--chart-mem'),
        series: history.mem,
        max: 100,
      },
    ];
    for (const d of snap.disks) {
      list.push({
        id: `disk:${d.id}`,
        icon: 'disk',
        title: `${t('perf.disk', { n: d.index })} ${d.letters.length ? `(${d.letters.join(' ')})` : ''}`,
        subtitle: `${formatPercent(d.active)} · ${formatRate(d.readBps + d.writeBps)}`,
        value: formatPercent(d.active),
        color: cssVar('--chart-disk'),
        series: history.disks[d.id]?.active ?? [],
        max: 100,
      });
    }
    for (const n of snap.network) {
      list.push({
        id: `net:${n.name}`,
        icon: 'network',
        title: n.name,
        subtitle: `↓ ${formatBits(n.rxBps * 8)}  ↑ ${formatBits(n.txBps * 8)}`,
        value: formatBits((n.rxBps + n.txBps) * 8),
        color: cssVar('--chart-net'),
        series: history.net[n.name]?.rx ?? [],
        max: 'auto',
      });
    }
    snap.gpus.forEach((g, i) =>
      list.push({
        id: `gpu:${i}`,
        icon: 'gpu',
        title: t('perf.gpu', { n: i }),
        subtitle: `${g.name} · ${formatPercent(g.usage)}`,
        value: formatPercent(g.usage),
        color: cssVar('--chart-gpu'),
        series: history.gpus[String(i)]?.usage ?? [],
        max: 100,
      }),
    );
    return list;
  }, [snap, history, t]);

  const current = resources.find((r) => r.id === selected) ?? resources[0];

  return (
    <div className="page page-performance">
      <header className="page-head">
        <div>
          <h1>{t('perf.title')}</h1>
          <p className="muted">
            {info ? `${info.cpuBrand} · ${formatBytes(info.totalMemory)} · ${info.osName}` : t('common.loading')}
          </p>
        </div>
        <div className="head-actions">
          <span className="muted small">{t('perf.history')}</span>
          <Segmented<number>
            label={t('perf.history')}
            layoutId="perf-history"
            value={settings.historySeconds}
            onChange={(v) => update({ historySeconds: v })}
            options={HISTORY_CHOICES.map((s) => ({
              value: s,
              label: s < 60 ? t('perf.secondsShort', { n: s }) : t('perf.minutesShort', { n: s / 60 }),
            }))}
          />
        </div>
      </header>
      <div className="perf-layout">
        <nav className="perf-list" aria-label={t('perf.title')}>
          {resources.map((r) => (
            <button key={r.id} className={`perf-item${r.id === current?.id ? ' active' : ''}`} onClick={() => setSelected(r.id)}>
              {r.id === current?.id && <motion.span className="perf-item-bg" layoutId="perf-item-bg" transition={{ type: 'spring', stiffness: 500, damping: 40 }} />}
              <div className="perf-item-spark">
                <Sparkline series={[{ values: r.series, color: r.color }]} points={60} max={r.max} tick={tick} animation={anim} durationMs={settings.refreshMs} height={40} />
              </div>
              <div className="perf-item-text">
                <span className="perf-item-title">
                  <Icon name={r.icon} size={14} /> {r.title}
                </span>
                <span className="perf-item-sub">{r.subtitle}</span>
              </div>
            </button>
          ))}
        </nav>
        <section className="perf-detail card">
          <AnimatePresence mode="wait">
            {current && snap && (
              <motion.div
                key={current.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: anim === 'none' ? 0 : 0.18 }}
                className="perf-detail-inner"
              >
                <Detail
                  id={current.id}
                  snap={snap}
                  info={info}
                  history={history}
                  tick={tick}
                  points={points}
                  anim={anim}
                  durationMs={settings.refreshMs}
                  coreView={coreView}
                  setCoreView={setCoreView}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </section>
      </div>
    </div>
  );
}

function Detail({
  id,
  snap,
  info,
  history,
  tick,
  points,
  anim,
  durationMs,
  coreView,
  setCoreView,
}: {
  id: string;
  snap: Snapshot;
  info: SystemInfo | null;
  history: History;
  tick: number;
  points: number;
  anim: AnimationLevel;
  durationMs: number;
  coreView: 'overall' | 'cores';
  setCoreView: (v: 'overall' | 'cores') => void;
}) {
  const { t } = useT();
  const windowLabel = (n: number) => {
    const secs = Math.round((n * durationMs) / 1000);
    return secs < 60 ? t('perf.secondsShort', { n: secs }) : t('perf.minutesShort', { n: Math.round(secs / 60) });
  };
  const chart = (series: Series[], max: number | 'auto', fmt?: (v: number) => string, height = 300) => (
    <div className="chart-wrap">
      <Chart series={series} points={points} max={max} height={height} tick={tick} animation={anim} durationMs={durationMs} formatMax={fmt ?? ((v) => `${v}%`)} />
      <div className="chart-axis">
        <span>{windowLabel(points)}</span>
        <span>0</span>
      </div>
    </div>
  );

  if (id === 'cpu') {
    const cores = snap.cpu.cores;
    const cols = cores.length > 16 ? 8 : cores.length > 8 ? 4 : cores.length > 4 ? 4 : 2;
    return (
      <>
        <div className="detail-head">
          <div>
            <h2>{t('perf.cpu')}</h2>
            <p className="muted">{info?.cpuBrand}</p>
          </div>
          <Segmented<'overall' | 'cores'>
            label={t('perf.cpu')}
            layoutId="cpu-view"
            value={coreView}
            onChange={setCoreView}
            options={[
              { value: 'overall', label: t('perf.overall') },
              { value: 'cores', label: t('perf.perCore') },
            ]}
          />
        </div>
        {coreView === 'overall' ? (
          chart([{ values: history.cpu, color: 'var(--chart-cpu)' }], 100)
        ) : (
          <div className="core-grid" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}>
            {cores.map((c, i) => (
              <div key={i} className="core-cell">
                <Chart series={[{ values: history.cores[i] ?? [], color: 'var(--chart-cpu)' }]} points={points} max={100} height={cores.length > 16 ? 58 : 74} tick={tick} animation={anim} durationMs={durationMs} grid={false} />
                <span className="core-label">
                  #{i} <b>{c.toFixed(0)}%</b>
                </span>
              </div>
            ))}
          </div>
        )}
        <div className="stats-grid">
          <Stat label={t('perf.utilization')} value={formatPercent(snap.cpu.total)} accent="var(--chart-cpu)" />
          <Stat label={t('perf.speed')} value={formatMhz(snap.cpu.freqMhz)} />
          <Stat label={t('perf.processes')} value={snap.processCount} />
          <Stat label={t('perf.threads')} value={snap.threadCount.toLocaleString()} />
          <Stat label={t('perf.handles')} value={snap.handleCount.toLocaleString()} />
          <Stat label={t('perf.uptime')} value={formatDuration(snap.uptimeSecs)} />
          <Stat label={t('perf.cores')} value={info?.physicalCores ?? '—'} />
          <Stat label={t('perf.logical')} value={info?.logicalCores ?? cores.length} />
          <Stat label={t('perf.baseSpeed')} value={formatMhz(info?.baseMhz ?? 0)} />
        </div>
        <SystemPanel info={info} snap={snap} />
      </>
    );
  }

  if (id === 'mem') {
    const m = snap.memory;
    const pct = (m.used / Math.max(1, m.total)) * 100;
    return (
      <>
        <div className="detail-head">
          <div>
            <h2>{t('perf.memory')}</h2>
            <p className="muted">{formatBytes(m.total)}</p>
          </div>
          <div className="big-number">{formatPercent(pct)}</div>
        </div>
        {chart([{ values: history.mem, color: 'var(--chart-mem)' }], 100)}
        <div className="composition" aria-label={t('perf.inUse')}>
          <motion.span className="composition-used" animate={{ width: `${pct}%` }} transition={{ duration: anim === 'none' ? 0 : 0.6 }} />
        </div>
        <div className="stats-grid">
          <Stat label={t('perf.inUse')} value={formatBytes(m.used)} accent="var(--chart-mem)" />
          <Stat label={t('perf.available')} value={formatBytes(m.available)} />
          <Stat label={t('perf.total')} value={formatBytes(m.total)} />
          <Stat label={t('perf.swap')} value={`${formatBytes(m.swapUsed)} / ${formatBytes(m.swapTotal)}`} />
          <Stat label={t('perf.processes')} value={snap.processCount} />
        </div>
      </>
    );
  }

  if (id.startsWith('disk:')) {
    const did = id.slice(5);
    const d = snap.disks.find((x) => x.id === did);
    const h = history.disks[did];
    if (!d || !h) return null;
    const vols = info?.volumes.filter((v) => d.letters.some((l) => v.mount.toUpperCase().startsWith(l.toUpperCase()))) ?? [];
    return (
      <>
        <div className="detail-head">
          <div>
            <h2>{t('perf.disk', { n: d.index })}</h2>
            <p className="muted">{d.letters.join(' ') || d.id}</p>
          </div>
          <div className="big-number">{formatPercent(d.active)}</div>
        </div>
        <h3 className="chart-title">{t('perf.activeTime')}</h3>
        {chart([{ values: h.active, color: 'var(--chart-disk)' }], 100, undefined, 200)}
        <h3 className="chart-title">
          <span><i className="dot" style={{ background: 'var(--chart-disk)' }} /> {t('perf.read')}</span>
          <span><i className="dot" style={{ background: 'var(--accent2)' }} /> {t('perf.write')}</span>
        </h3>
        {chart(
          [
            { values: h.read, color: 'var(--chart-disk)' },
            { values: h.write, color: 'var(--accent2)', dashed: true, fill: false },
          ],
          'auto',
          (v) => formatRate(v),
          140,
        )}
        <div className="stats-grid">
          <Stat label={t('perf.activeTime')} value={formatPercent(d.active)} accent="var(--chart-disk)" />
          <Stat label={t('perf.read')} value={formatRate(d.readBps)} />
          <Stat label={t('perf.write')} value={formatRate(d.writeBps)} />
          {vols.map((v) => (
            <Stat key={v.mount} label={`${v.mount} ${v.label} · ${v.fileSystem} · ${v.kind}`} value={t('perf.free', { free: formatBytes(v.available), total: formatBytes(v.total) })} />
          ))}
        </div>
      </>
    );
  }

  if (id.startsWith('net:')) {
    const name = id.slice(4);
    const n = snap.network.find((x) => x.name === name);
    const h = history.net[name];
    if (!n || !h) return null;
    return (
      <>
        <div className="detail-head">
          <div>
            <h2>{n.name}</h2>
            <p className="muted">{n.linkSpeed ? `${t('perf.linkSpeed')}: ${formatBits(n.linkSpeed)}` : ''}</p>
          </div>
        </div>
        <h3 className="chart-title">
          <span><i className="dot" style={{ background: 'var(--chart-net)' }} /> {t('perf.receive')}</span>
          <span><i className="dot" style={{ background: 'var(--accent)' }} /> {t('perf.send')}</span>
        </h3>
        {chart(
          [
            { values: h.rx.map((v) => v * 8), color: 'var(--chart-net)' },
            { values: h.tx.map((v) => v * 8), color: 'var(--accent)', dashed: true, fill: false },
          ],
          'auto',
          (v) => formatBits(v),
        )}
        <div className="stats-grid">
          <Stat label={t('perf.receive')} value={formatBits(n.rxBps * 8)} accent="var(--chart-net)" />
          <Stat label={t('perf.send')} value={formatBits(n.txBps * 8)} accent="var(--accent)" />
          <Stat label={t('perf.received')} value={formatBytes(n.rxTotal)} />
          <Stat label={t('perf.sent')} value={formatBytes(n.txTotal)} />
          {n.ips.length > 0 && <Stat label={t('perf.ipv4')} value={n.ips.join(', ')} />}
        </div>
      </>
    );
  }

  if (id.startsWith('gpu:')) {
    const i = Number(id.slice(4));
    const g = snap.gpus[i];
    const h = history.gpus[String(i)];
    if (!g || !h) return null;
    return (
      <>
        <div className="detail-head">
          <div>
            <h2>{t('perf.gpu', { n: i })}</h2>
            <p className="muted">{g.name}</p>
          </div>
          <div className="big-number">{formatPercent(g.usage)}</div>
        </div>
        {g.usage == null ? <p className="muted">{t('perf.noGpu')}</p> : chart([{ values: h.usage, color: 'var(--chart-gpu)' }], 100)}
        {g.memTotal ? (
          <>
            <h3 className="chart-title">{t('perf.dedicated')}</h3>
            {chart([{ values: h.mem, color: 'var(--accent2)' }], g.memTotal, (v) => formatBytes(v), 120)}
          </>
        ) : null}
        <div className="stats-grid">
          <Stat label={t('perf.utilization')} value={formatPercent(g.usage)} accent="var(--chart-gpu)" />
          <Stat label={t('perf.dedicated')} value={g.memTotal ? `${formatBytes(g.memUsed ?? 0)} / ${formatBytes(g.memTotal)}` : '—'} />
          {g.vendor && <Stat label="Vendor" value={g.vendor} />}
        </div>
      </>
    );
  }
  return null;
}

function SystemPanel({ info, snap }: { info: SystemInfo | null; snap: Snapshot }) {
  const { t } = useT();
  if (!info) return null;
  return (
    <div className="system-panel">
      <h3>
        <Icon name="info" size={15} /> {t('perf.system')}
      </h3>
      <dl>
        <dt>{t('perf.os')}</dt>
        <dd>{info.osName}</dd>
        <dt>{t('perf.host')}</dt>
        <dd>{info.hostName}</dd>
        <dt>{t('perf.cpu')}</dt>
        <dd>{info.cpuBrand}</dd>
        <dt>{t('perf.cores')}</dt>
        <dd>
          {info.physicalCores} / {info.logicalCores}
        </dd>
        <dt>{t('perf.ram')}</dt>
        <dd>{formatBytes(info.totalMemory)}</dd>
        <dt>{t('perf.gpus')}</dt>
        <dd>{info.gpus.join(', ') || '—'}</dd>
        <dt>{t('perf.arch')}</dt>
        <dd>{info.arch}</dd>
        <dt>{t('perf.uptime')}</dt>
        <dd>{formatDuration(snap.uptimeSecs)}</dd>
      </dl>
    </div>
  );
}
