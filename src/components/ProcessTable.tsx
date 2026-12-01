// Virtualized table used by the Processes and Details pages. Only the rows
// in view are rendered, so 300+ processes update every second without jank.

import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { formatBytes, formatDateTime, formatDuration, formatRate } from '../lib/format';
import { useT, type MessageKey } from '../lib/i18n';
import { getMeta } from '../lib/meta';
import type { Sort, SortKey, ViewRow } from '../lib/processTree';
import { AppIcon } from './AppIcon';
import { Icon } from './Icon';

export type ColumnId =
  | 'pid'
  | 'ppid'
  | 'status'
  | 'user'
  | 'session'
  | 'cpu'
  | 'memory'
  | 'virtualMemory'
  | 'disk'
  | 'diskRead'
  | 'diskWrite'
  | 'network'
  | 'gpu'
  | 'gpuMemory'
  | 'publisher'
  | 'path'
  | 'cmd'
  | 'started'
  | 'runTime';

interface ColumnDef {
  width: string;
  align: 'left' | 'right';
  label: MessageKey;
  hint?: MessageKey;
  sort: SortKey;
  /** Busy-ness from 0 to 1 for the heatmap tint. */
  heat?: (r: ViewRow, ctx: CellCtx) => number;
  render: (r: ViewRow, ctx: CellCtx) => ReactNode;
}

interface CellCtx {
  totalMemory: number;
  locale: string;
  t: ReturnType<typeof useT>['t'];
}

const sum = (r: ViewRow, f: (p: ViewRow['members'][number]) => number) => r.members.reduce((s, m) => s + f(m), 0);
const lead = (r: ViewRow) => r.process ?? r.members[0];

const COLUMNS: Record<ColumnId, ColumnDef> = {
  pid: { width: '84px', align: 'right', label: 'col.pid', sort: 'pid', render: (r) => (r.type === 'process' ? r.process?.pid : '') },
  ppid: { width: '84px', align: 'right', label: 'col.ppid', sort: 'ppid', render: (r) => (r.type === 'process' ? (r.process?.ppid ?? '') : '') },
  status: {
    width: '128px',
    align: 'left',
    label: 'col.status',
    sort: 'status',
    render: (r, { t }) =>
      r.type === 'section' ? null : r.members.some((m) => m.status === 'notResponding') ? (
        <span className="pill pill-danger">{t('status.notResponding')}</span>
      ) : (
        <span className="status-ok">{t('status.running')}</span>
      ),
  },
  user: { width: '130px', align: 'left', label: 'col.user', sort: 'user', render: (r) => (r.type === 'section' ? '' : (lead(r)?.user ?? '—')) },
  session: { width: '80px', align: 'right', label: 'col.session', sort: 'session', render: (r) => (r.type === 'process' ? (r.process?.session ?? '—') : '') },
  cpu: {
    width: '92px',
    align: 'right',
    label: 'col.cpu',
    sort: 'cpu',
    heat: (r) => r.agg.cpu / 50,
    render: (r) => `${r.agg.cpu.toFixed(1)}%`,
  },
  memory: {
    width: '110px',
    align: 'right',
    label: 'col.memory',
    sort: 'memory',
    heat: (r, c) => (c.totalMemory ? (r.agg.memory / c.totalMemory) * 8 : 0),
    render: (r) => formatBytes(r.agg.memory),
  },
  virtualMemory: { width: '118px', align: 'right', label: 'col.virtualMemory', sort: 'virtualMemory', render: (r) => formatBytes(sum(r, (m) => m.virtualMemory)) },
  disk: {
    width: '104px',
    align: 'right',
    label: 'col.disk',
    sort: 'disk',
    heat: (r) => r.agg.disk / (20 * 1024 * 1024),
    render: (r) => formatRate(r.agg.disk),
  },
  diskRead: { width: '104px', align: 'right', label: 'col.diskRead', sort: 'diskRead', render: (r) => formatRate(sum(r, (m) => m.diskReadBps)) },
  diskWrite: { width: '104px', align: 'right', label: 'col.diskWrite', sort: 'diskWrite', render: (r) => formatRate(sum(r, (m) => m.diskWriteBps)) },
  network: {
    width: '96px',
    align: 'right',
    label: 'col.network',
    hint: 'col.networkHint',
    sort: 'network',
    heat: (r) => r.agg.network / 60,
    render: (r) => (r.agg.network ? `${r.agg.network} ⇅` : '—'),
  },
  gpu: {
    width: '82px',
    align: 'right',
    label: 'col.gpu',
    sort: 'gpu',
    heat: (r) => r.agg.gpu / 50,
    render: (r) => (r.members.some((m) => m.gpu != null) ? `${r.agg.gpu.toFixed(1)}%` : '—'),
  },
  gpuMemory: { width: '110px', align: 'right', label: 'col.gpuMemory', sort: 'gpuMemory', render: (r) => formatBytes(sum(r, (m) => m.gpuMemory ?? 0)) },
  publisher: { width: '170px', align: 'left', label: 'col.publisher', sort: 'publisher', render: (r) => (r.type === 'section' ? '' : (getMeta(lead(r)?.exe)?.company ?? '')) },
  path: { width: '300px', align: 'left', label: 'col.path', sort: 'path', render: (r) => (r.type === 'section' ? '' : (lead(r)?.exe ?? '')) },
  cmd: { width: '360px', align: 'left', label: 'col.cmd', sort: 'cmd', render: (r) => (r.type === 'process' ? r.process?.cmd : '') },
  started: {
    width: '170px',
    align: 'left',
    label: 'col.started',
    sort: 'started',
    render: (r, c) => (r.type === 'process' && r.process ? formatDateTime(r.process.startTime, c.locale) : ''),
  },
  runTime: { width: '112px', align: 'right', label: 'col.runTime', sort: 'runTime', render: (r) => (r.type === 'process' && r.process ? formatDuration(r.process.runTime) : '') },
};

export interface ProcessTableProps {
  rows: ViewRow[];
  columns: ColumnId[];
  sort: Sort;
  onSort: (s: Sort) => void;
  selected: string | null;
  onSelect: (row: ViewRow) => void;
  onToggle: (row: ViewRow) => void;
  onContext: (row: ViewRow, x: number, y: number) => void;
  onDelete?: (row: ViewRow) => void;
  heatmap: boolean;
  rowHeight: number;
  totalMemory: number;
  sectionLabel: (row: ViewRow) => string;
  emptyText: string;
}

const Row = memo(function Row({
  row,
  columns,
  selected,
  ctx,
  heatmap,
  sectionLabel,
  onSelect,
  onToggle,
  onContext,
  style,
}: {
  row: ViewRow;
  columns: ColumnId[];
  selected: boolean;
  ctx: CellCtx;
  heatmap: boolean;
  sectionLabel: (row: ViewRow) => string;
  onSelect: (row: ViewRow) => void;
  onToggle: (row: ViewRow) => void;
  onContext: (row: ViewRow, x: number, y: number) => void;
  style: React.CSSProperties;
}) {
  const isSection = row.type === 'section';
  const hung = !isSection && row.members.some((m) => m.status === 'notResponding');
  return (
    <div
      role="row"
      aria-selected={selected}
      aria-expanded={row.expandable ? row.expanded : undefined}
      className={`tr ${row.type}${selected ? ' selected' : ''}${hung ? ' hung' : ''}`}
      style={style}
      onMouseDown={() => onSelect(row)}
      onDoubleClick={() => row.expandable && onToggle(row)}
      onContextMenu={(e) => {
        e.preventDefault();
        onSelect(row);
        onContext(row, e.clientX, e.clientY);
      }}
    >
      <div role="gridcell" className="td name" style={{ paddingLeft: 12 + row.depth * 18 }}>
        {row.expandable ? (
          <button
            className={`expander${row.expanded ? ' open' : ''}`}
            aria-label={row.expanded ? 'Collapse' : 'Expand'}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={() => onToggle(row)}
          >
            <Icon name="chevron" size={13} />
          </button>
        ) : (
          <span className="expander-space" />
        )}
        {isSection ? (
          <span className="section-label">
            {sectionLabel(row)} <span className="count">({row.childCount})</span>
          </span>
        ) : (
          <>
            <AppIcon exe={row.process?.exe ?? null} name={row.label} size={18} />
            <span className="proc-name" title={row.process?.windowTitle ?? row.process?.exe ?? row.label}>
              {row.label}
            </span>
            {row.type === 'group' && <span className="count">({row.childCount})</span>}
          </>
        )}
      </div>
      {columns.map((c) => {
        const def = COLUMNS[c];
        const heat = heatmap && def.heat && !isSection ? Math.max(0, Math.min(1, def.heat(row, ctx))) : 0;
        return (
          <div
            key={c}
            role="gridcell"
            className={`td ${def.align}${heat > 0.02 ? ' hot' : ''}`}
            style={heat > 0.02 ? ({ '--heat': heat.toFixed(3) } as React.CSSProperties) : undefined}
          >
            {isSection && !def.heat ? null : def.render(row, ctx)}
          </div>
        );
      })}
    </div>
  );
});

export function ProcessTable(p: ProcessTableProps) {
  const { t, lang } = useT();
  const bodyRef = useRef<HTMLDivElement>(null);
  const [scroll, setScroll] = useState(0);
  const [viewport, setViewport] = useState(600);
  const ctx: CellCtx = { totalMemory: p.totalMemory, locale: lang === 'bg' ? 'bg-BG' : 'en-GB', t };

  useLayoutEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setViewport(el.clientHeight || 600));
    ro.observe(el);
    setViewport(el.clientHeight || 600);
    return () => ro.disconnect();
  }, []);

  const template = `minmax(260px, 1fr) ${p.columns.map((c) => COLUMNS[c].width).join(' ')}`;
  // Every row is its own grid, so pin the width: long names must not stretch one row.
  const minWidth = 260 + p.columns.reduce((sum, c) => sum + parseInt(COLUMNS[c].width, 10), 0);
  const total = p.rows.length * p.rowHeight;
  const overscan = 8;
  const start = Math.max(0, Math.floor(scroll / p.rowHeight) - overscan);
  const end = Math.min(p.rows.length, Math.ceil((scroll + viewport) / p.rowHeight) + overscan);
  const selectedIndex = p.rows.findIndex((r) => r.key === p.selected);

  // keep the selected row in view when it moves with keyboard navigation
  const scrollIntoView = useCallback(
    (i: number) => {
      const el = bodyRef.current;
      if (!el) return;
      const top = i * p.rowHeight;
      if (top < el.scrollTop) el.scrollTop = top;
      else if (top + p.rowHeight > el.scrollTop + el.clientHeight) el.scrollTop = top + p.rowHeight - el.clientHeight;
    },
    [p.rowHeight],
  );

  useEffect(() => {
    if (selectedIndex >= 0) scrollIntoView(selectedIndex);
    // only when the selection changes, not on every data tick
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.selected]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!p.rows.length) return;
    const cur = selectedIndex < 0 ? 0 : selectedIndex;
    const go = (i: number) => {
      e.preventDefault();
      const row = p.rows[Math.max(0, Math.min(p.rows.length - 1, i))];
      p.onSelect(row);
    };
    const page = Math.max(1, Math.floor(viewport / p.rowHeight) - 1);
    const key = e.key === 'F10' && e.shiftKey ? 'ContextMenu' : e.key;
    switch (key) {
      case 'ArrowDown':
        return go(cur + 1);
      case 'ArrowUp':
        return go(cur - 1);
      case 'PageDown':
        return go(cur + page);
      case 'PageUp':
        return go(cur - page);
      case 'Home':
        return go(0);
      case 'End':
        return go(p.rows.length - 1);
      case 'ArrowRight':
      case 'ArrowLeft': {
        const row = p.rows[cur];
        if (row?.expandable && row.expanded === (e.key === 'ArrowLeft')) {
          e.preventDefault();
          p.onToggle(row);
        }
        return;
      }
      case 'Enter': {
        const row = p.rows[cur];
        if (row?.expandable) p.onToggle(row);
        return;
      }
      case 'Delete': {
        const row = p.rows[cur];
        if (row && row.type !== 'section') p.onDelete?.(row);
        return;
      }
      case 'ContextMenu': {
        const row = p.rows[cur];
        const el = bodyRef.current;
        if (row && el) {
          e.preventDefault();
          const rect = el.getBoundingClientRect();
          p.onContext(row, rect.left + 120, rect.top + cur * p.rowHeight - el.scrollTop + p.rowHeight);
        }
      }
    }
  };

  const header = (
    <div className="tr thead" role="row" style={{ gridTemplateColumns: template, minWidth }}>
      {(['name', ...p.columns] as ('name' | ColumnId)[]).map((c) => {
        const key: SortKey = c === 'name' ? 'name' : COLUMNS[c].sort;
        const active = p.sort.key === key;
        const align = c === 'name' ? 'left' : COLUMNS[c].align;
        const label = c === 'name' ? t('col.name') : t(COLUMNS[c].label);
        const hint = c !== 'name' && COLUMNS[c].hint ? t(COLUMNS[c].hint!) : undefined;
        return (
          <button
            key={c}
            role="columnheader"
            aria-sort={active ? (p.sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
            className={`th ${align}${active ? ' active' : ''}`}
            title={hint}
            onClick={() =>
              p.onSort({
                key,
                dir: active ? (p.sort.dir === 'asc' ? 'desc' : 'asc') : c === 'name' || c === 'user' || c === 'path' || c === 'publisher' || c === 'cmd' ? 'asc' : 'desc',
              })
            }
          >
            <span>{label}</span>
            {active && <Icon name={p.sort.dir === 'asc' ? 'up' : 'down'} size={12} />}
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="ptable" role="grid" aria-rowcount={p.rows.length} style={{ '--row-h': `${p.rowHeight}px`, '--cols': template } as React.CSSProperties}>
      <div
        className="ptable-scroll"
        ref={bodyRef}
        tabIndex={0}
        onKeyDown={onKeyDown}
        onScroll={(e) => setScroll(e.currentTarget.scrollTop)}
      >
        {header}
        <div className="tbody" style={{ height: total, minWidth }}>
          {p.rows.slice(start, end).map((row, i) => (
            <Row
              key={row.key}
              row={row}
              columns={p.columns}
              selected={row.key === p.selected}
              ctx={ctx}
              heatmap={p.heatmap}
              sectionLabel={p.sectionLabel}
              onSelect={p.onSelect}
              onToggle={p.onToggle}
              onContext={p.onContext}
              style={{ transform: `translateY(${(start + i) * p.rowHeight}px)`, gridTemplateColumns: template, minWidth }}
            />
          ))}
        </div>
        {p.rows.length === 0 && <div className="table-empty">{p.emptyText}</div>}
      </div>
    </div>
  );
}
