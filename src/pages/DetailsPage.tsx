import { useCallback, useMemo, useState } from 'react';
import { ContextMenu, type MenuState } from '../components/ContextMenu';
import { Icon } from '../components/Icon';
import { ProcessTable } from '../components/ProcessTable';
import { useProcessActions } from '../components/useProcessActions';
import { useT } from '../lib/i18n';
import { getMeta, useMetaVersion } from '../lib/meta';
import { buildRows, type Sort, type ViewRow } from '../lib/processTree';
import { DETAILS_COLUMNS, type DetailsColumn } from '../lib/settings';
import { useSettings } from '../lib/settingsContext';
import { useLive } from '../lib/store';
import { rowHeightFor } from '../lib/ui';

const EMPTY = new Set<string>();

export function DetailsPage({ query, focusPid }: { query: string; focusPid: number | null }) {
  const { t } = useT();
  const { settings, update } = useSettings();
  const processes = useLive((s) => s.processes);
  const total = useLive((s) => s.snapshot?.memory.total ?? 0);
  const metaVersion = useMetaVersion();
  const [sort, setSort] = useState<Sort>({ key: 'name', dir: 'asc' });
  const [selected, setSelected] = useState<string | null>(focusPid != null ? `p${focusPid}` : null);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [colMenu, setColMenu] = useState<MenuState | null>(null);
  const { menuFor, endTask, dialog } = useProcessActions();

  const rows = useMemo(
    () => buildRows(processes, { view: 'flat', sort, query, toggled: EMPTY, meta: (e) => getMeta(e) }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [processes, sort, query, metaVersion],
  );
  const onSelect = useCallback((r: ViewRow) => setSelected(r.key), []);
  const onContext = useCallback((row: ViewRow, x: number, y: number) => void menuFor(row).then((items) => setMenu({ x, y, items })), [menuFor]);
  const noop = useCallback(() => {}, []);
  const sectionLabel = useCallback(() => '', []);

  const openColumns = (e: React.MouseEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const toggle = (c: DetailsColumn) =>
      update((s) => ({
        detailsColumns: s.detailsColumns.includes(c) ? s.detailsColumns.filter((x) => x !== c) : DETAILS_COLUMNS.filter((x) => x === c || s.detailsColumns.includes(x)),
      }));
    setColMenu({ x: r.left - 120, y: r.bottom + 6, items: DETAILS_COLUMNS.map((c) => ({ label: t(`col.${c}`), checked: settings.detailsColumns.includes(c), onSelect: () => toggle(c) })) });
  };

  return (
    <div className="page page-processes">
      <header className="page-head">
        <div>
          <h1>{t('details.title')}</h1>
          <p className="muted">{t('details.subtitle')}</p>
        </div>
        <div className="head-actions">
          <button className="btn ghost" onClick={openColumns}>
            <Icon name="columns" size={15} /> {t('proc.columns')}
          </button>
        </div>
      </header>
      <ProcessTable
        rows={rows}
        columns={settings.detailsColumns}
        sort={sort}
        onSort={setSort}
        selected={selected}
        onSelect={onSelect}
        onToggle={noop}
        onContext={onContext}
        onDelete={(row) => endTask(row, false)}
        heatmap={settings.heatmap}
        rowHeight={rowHeightFor(settings.density) - 4}
        totalMemory={total}
        sectionLabel={sectionLabel}
        emptyText={query ? t('common.noMatches', { q: query }) : t('common.loading')}
      />
      <ContextMenu state={menu} onClose={() => setMenu(null)} />
      <ContextMenu state={colMenu} onClose={() => setColMenu(null)} />
      {dialog}
    </div>
  );
}
