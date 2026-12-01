import { useCallback, useMemo, useState } from 'react';
import { ContextMenu, type MenuState } from '../components/ContextMenu';
import { Icon } from '../components/Icon';
import { ProcessTable } from '../components/ProcessTable';
import { Segmented } from '../components/controls';
import { useProcessActions } from '../components/useProcessActions';
import { formatBytes, formatPercent, formatRate } from '../lib/format';
import { useT } from '../lib/i18n';
import { getMeta, useMetaVersion } from '../lib/meta';
import { buildRows, type Sort, type ViewRow } from '../lib/processTree';
import { PROCESS_COLUMNS, type ProcessColumn, type ProcessView } from '../lib/settings';
import { useSettings } from '../lib/settingsContext';
import { useLive } from '../lib/store';
import { rowHeightFor } from '../lib/ui';

export function ProcessesPage({ query, onGoDetails }: { query: string; onGoDetails: (pid: number) => void }) {
  const { t } = useT();
  const { settings, update } = useSettings();
  const processes = useLive((s) => s.processes);
  const snapshot = useLive((s) => s.snapshot);
  const metaVersion = useMetaVersion();
  const [sort, setSort] = useState<Sort>({ key: 'cpu', dir: 'desc' });
  const [toggled, setToggled] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<string | null>(null);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [colMenu, setColMenu] = useState<MenuState | null>(null);
  const { menuFor, endTask, dialog } = useProcessActions(onGoDetails);

  const rows = useMemo(
    () => buildRows(processes, { view: settings.processView, sort, query, toggled, meta: (exe) => getMeta(exe) }),
    // metaVersion: re-label rows when file descriptions arrive
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [processes, settings.processView, sort, query, toggled, metaVersion],
  );

  const onToggle = useCallback((row: ViewRow) => {
    setToggled((s) => {
      const n = new Set(s);
      if (n.has(row.key)) n.delete(row.key);
      else n.add(row.key);
      return n;
    });
  }, []);
  const onSelect = useCallback((row: ViewRow) => setSelected(row.key), []);
  const onContext = useCallback(
    (row: ViewRow, x: number, y: number) => {
      void menuFor(row).then((items) => items.length && setMenu({ x, y, items }));
    },
    [menuFor],
  );
  const sectionLabel = useCallback((row: ViewRow) => t(`proc.group.${row.kind}`), [t]);

  const apps = processes.filter((p) => p.kind === 'app').length;
  const selectedRow = rows.find((r) => r.key === selected && r.type !== 'section');
  const mem = snapshot?.memory;

  const openColumns = (e: React.MouseEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const toggle = (c: ProcessColumn) =>
      update((s) => ({
        columns: s.columns.includes(c) ? s.columns.filter((x) => x !== c) : PROCESS_COLUMNS.filter((x) => x === c || s.columns.includes(x)),
      }));
    setColMenu({
      x: r.left,
      y: r.bottom + 6,
      items: PROCESS_COLUMNS.map((c) => ({ label: t(`col.${c}`), checked: settings.columns.includes(c), onSelect: () => toggle(c) })),
    });
  };

  return (
    <div className="page page-processes">
      <header className="page-head">
        <div>
          <h1>{t('proc.title')}</h1>
          <p className="muted">{t('proc.subtitle', { n: processes.length, apps })}</p>
        </div>
        <div className="head-stats">
          <div className="stat-chip">
            <Icon name="cpu" size={15} />
            <span>{formatPercent(snapshot?.cpu.total)}</span>
          </div>
          <div className="stat-chip">
            <Icon name="memory" size={15} />
            <span>{mem ? `${formatBytes(mem.used)} / ${formatBytes(mem.total)}` : '—'}</span>
          </div>
          <div className="stat-chip">
            <Icon name="disk" size={15} />
            <span>{formatRate((snapshot?.disks ?? []).reduce((s, d) => s + d.readBps + d.writeBps, 0))}</span>
          </div>
        </div>
      </header>
      <div className="toolbar">
        <Segmented<ProcessView>
          label="View"
          layoutId="proc-view"
          value={settings.processView}
          onChange={(v) => update({ processView: v })}
          options={[
            { value: 'grouped', label: <><Icon name="layers" size={14} /> {t('proc.view.grouped')}</> },
            { value: 'tree', label: <><Icon name="tree" size={14} /> {t('proc.view.tree')}</> },
            { value: 'flat', label: <><Icon name="list" size={14} /> {t('proc.view.flat')}</> },
          ]}
        />
        <div className="spacer" />
        <button className="btn ghost" onClick={openColumns}>
          <Icon name="columns" size={15} /> {t('proc.columns')}
        </button>
        <button className="btn danger-soft" disabled={!selectedRow} onClick={() => selectedRow && endTask(selectedRow, false)}>
          <Icon name="stop" size={15} /> {t('proc.endTask')}
        </button>
      </div>
      <ProcessTable
        rows={rows}
        columns={settings.columns}
        sort={sort}
        onSort={setSort}
        selected={selected}
        onSelect={onSelect}
        onToggle={onToggle}
        onContext={onContext}
        onDelete={(row) => endTask(row, false)}
        heatmap={settings.heatmap}
        rowHeight={rowHeightFor(settings.density)}
        totalMemory={mem?.total ?? 0}
        sectionLabel={sectionLabel}
        emptyText={query ? t('common.noMatches', { q: query }) : t('common.loading')}
      />
      <ContextMenu state={menu} onClose={() => setMenu(null)} />
      <ContextMenu state={colMenu} onClose={() => setColMenu(null)} />
      {dialog}
    </div>
  );
}
