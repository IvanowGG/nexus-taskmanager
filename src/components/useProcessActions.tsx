// End task / end tree (with confirmation and an elevation retry), set
// priority, open location, properties and copy — shared by every page that
// shows processes.

import { useCallback, useState } from 'react';
import { errorMessage, getBackend } from '../lib/api';
import { formatBytes } from '../lib/format';
import { useT } from '../lib/i18n';
import { getMeta } from '../lib/meta';
import { descendantsOf, type ViewRow } from '../lib/processTree';
import { useSettings } from '../lib/settingsContext';
import { liveStore } from '../lib/store';
import type { Priority, ProcessRow } from '../lib/types';
import type { MenuItem } from './ContextMenu';
import { Dialog } from './Dialog';
import { useToast } from './Toast';

const PRIORITIES: Priority[] = ['realtime', 'high', 'aboveNormal', 'normal', 'belowNormal', 'idle'];

interface Pending {
  targets: ProcessRow[];
  tree: boolean;
  label: string;
  denied?: number[];
}

/** Text placed on the clipboard by "Copy details". */
export function processDetailsText(p: ProcessRow, label: string): string {
  const meta = getMeta(p.exe);
  return [
    `${label} (${p.name})`,
    `PID: ${p.pid}${p.ppid != null ? `  Parent: ${p.ppid}` : ''}`,
    `CPU: ${p.cpu.toFixed(1)}%  Memory: ${formatBytes(p.memory)}`,
    p.user ? `User: ${p.user}` : '',
    meta?.company ? `Publisher: ${meta.company}` : '',
    meta?.version ? `Version: ${meta.version}` : '',
    p.exe ? `Path: ${p.exe}` : '',
    p.cmd ? `Command line: ${p.cmd}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function useProcessActions(onGoDetails?: (pid: number) => void) {
  const { t } = useT();
  const toast = useToast();
  const { settings, update } = useSettings();
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [dontAsk, setDontAsk] = useState(false);

  const kill = useCallback(
    async (pd: Pending) => {
      setBusy(true);
      try {
        const b = await getBackend();
        const killed: number[] = [];
        const denied: number[] = [];
        const errors: string[] = [];
        for (const target of pd.targets) {
          const res = await b.endProcess(target.pid, pd.tree);
          killed.push(...res.killed);
          for (const f of res.failed) {
            if (f.accessDenied) denied.push(f.pid);
            else errors.push(f.message);
          }
        }
        if (killed.length) {
          liveStore.dropProcesses(killed);
          toast(t('proc.ended', { n: killed.length }), 'success');
        }
        if (denied.length) {
          setPending({ ...pd, denied });
          return;
        }
        if (errors.length) toast(t('proc.failed', { name: pd.label, msg: errors[0] }), 'error');
        setPending(null);
      } catch (e) {
        toast(t('err.generic', { msg: errorMessage(e) }), 'error');
        setPending(null);
      } finally {
        setBusy(false);
      }
    },
    [t, toast],
  );

  const retryElevated = useCallback(async () => {
    if (!pending?.denied) return;
    setBusy(true);
    try {
      const b = await getBackend();
      await b.endProcessElevated(pending.denied);
      liveStore.dropProcesses(pending.denied);
      toast(t('proc.ended', { n: pending.denied.length }), 'success');
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(false);
      setPending(null);
    }
  }, [pending, t, toast]);

  /** Starts "End task" for a row (a group ends all its members). */
  const endTask = useCallback(
    (row: ViewRow, tree: boolean) => {
      if (row.type === 'section') return;
      const targets = row.type === 'group' ? row.members : row.process ? [row.process] : [];
      if (!targets.length) return;
      const pd: Pending = { targets, tree: tree || row.type === 'group', label: row.label };
      if (settings.confirmEndTask) {
        setDontAsk(false);
        setPending(pd);
      } else void kill(pd);
    },
    [settings.confirmEndTask, kill],
  );

  const setPriority = useCallback(
    async (p: ProcessRow, priority: Priority) => {
      const b = await getBackend();
      try {
        await b.setPriority(p.pid, priority, false);
        toast(t('proc.priorityChanged', { p: t(`priority.${priority}`) }), 'success');
      } catch (e) {
        const err = e as { accessDenied?: boolean };
        if (err && err.accessDenied) {
          try {
            await b.setPriority(p.pid, priority, true);
            toast(t('proc.priorityChanged', { p: t(`priority.${priority}`) }), 'success');
          } catch (e2) {
            toast(errorMessage(e2), 'error');
          }
        } else toast(errorMessage(e), 'error');
      }
    },
    [t, toast],
  );

  const menuFor = useCallback(
    async (row: ViewRow): Promise<MenuItem[]> => {
      const p = row.process ?? row.members[0];
      if (!p || row.type === 'section') return [];
      const b = await getBackend();
      const current = row.type === 'process' ? await b.getPriority(p.pid).catch(() => null) : null;
      const items: MenuItem[] = [
        { label: t('proc.endTask'), icon: 'stop', danger: true, shortcut: 'Del', onSelect: () => endTask(row, false) },
        { label: t('proc.endTree'), icon: 'tree', danger: true, onSelect: () => endTask(row, true) },
        { separator: true, label: '' },
        {
          label: t('proc.priority'),
          icon: 'bolt',
          disabled: row.type !== 'process',
          submenu: PRIORITIES.map((pr) => ({
            label: t(`priority.${pr}`),
            checked: current === pr,
            onSelect: () => void setPriority(p, pr),
          })),
        },
        { separator: true, label: '' },
        { label: t('proc.openLocation'), icon: 'folder', disabled: !p.exe, onSelect: () => p.exe && b.openFileLocation(p.exe).catch((e) => toast(errorMessage(e), 'error')) },
        { label: t('proc.properties'), icon: 'info', disabled: !p.exe, onSelect: () => p.exe && b.showProperties(p.exe).catch((e) => toast(errorMessage(e), 'error')) },
        {
          label: t('proc.copy'),
          icon: 'copy',
          onSelect: () => {
            const text = row.members.map((m) => processDetailsText(m, row.label)).join('\n\n');
            navigator.clipboard.writeText(text).then(
              () => toast(t('common.copied'), 'success'),
              (e) => toast(errorMessage(e), 'error'),
            );
          },
        },
      ];
      if (onGoDetails) items.push({ label: t('proc.goDetails'), icon: 'details', onSelect: () => onGoDetails(p.pid) });
      return items;
    },
    [t, endTask, setPriority, toast, onGoDetails],
  );

  const all = liveStore.get().processes;
  const childCount = pending?.tree ? pending.targets.reduce((n, p) => n + descendantsOf(p.pid, all).length, 0) : 0;
  const looksSystem = pending?.targets.some((p) => p.kind === 'windows') ?? false;

  const dialog = (
    <Dialog
      open={!!pending}
      tone="danger"
      icon={pending?.denied ? 'shield' : 'stop'}
      title={t('proc.confirmTitle', { name: pending?.label ?? '' })}
      confirmLabel={pending?.denied ? t('common.retryAdmin') : pending?.tree ? t('proc.endTree') : t('proc.endTask')}
      cancelLabel={t('common.cancel')}
      busy={busy}
      onCancel={() => setPending(null)}
      onConfirm={() => {
        if (!pending) return;
        if (pending.denied) {
          void retryElevated();
          return;
        }
        if (dontAsk) update({ confirmEndTask: false });
        void kill(pending);
      }}
      extra={
        !pending?.denied && (
          <label className="check">
            <input type="checkbox" checked={dontAsk} onChange={(e) => setDontAsk(e.target.checked)} /> {t('proc.dontAsk')}
          </label>
        )
      }
    >
      {pending?.denied ? (
        <p>{t('common.admin')} — PID {pending.denied.join(', ')}</p>
      ) : (
        <>
          <p>{pending?.tree && childCount > 0 ? t('proc.confirmTreeBody', { name: pending.label, n: childCount }) : t('proc.confirmBody')}</p>
          {looksSystem && <p className="warn-text">{t('proc.confirmSystem')}</p>}
          <p className="muted small">
            {pending?.targets
              .slice(0, 4)
              .map((p) => `${p.name} · PID ${p.pid}`)
              .join('  ·  ')}
            {pending && pending.targets.length > 4 ? ` +${pending.targets.length - 4}` : ''}
          </p>
        </>
      )}
    </Dialog>
  );

  return { menuFor, endTask, dialog };
}
