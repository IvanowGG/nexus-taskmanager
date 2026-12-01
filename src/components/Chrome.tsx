// Window chrome: the custom title bar and the navigation sidebar.

import { motion } from 'framer-motion';
import { forwardRef, useEffect, useState } from 'react';
import type { Backend } from '../lib/api';
import { formatPercent } from '../lib/format';
import { useT, type MessageKey } from '../lib/i18n';
import { useLive } from '../lib/store';
import { Icon, type IconName } from './Icon';
import { PAGES, type PageId } from '../lib/pages';

interface TitleBarProps {
  backend: Backend | null;
  query: string;
  onQuery: (q: string) => void;
  paused: boolean;
  onPause: () => void;
  onRunTask: () => void;
  onShortcuts: () => void;
}

export const TitleBar = forwardRef<HTMLInputElement, TitleBarProps>(function TitleBar({ backend, query, onQuery, paused, onPause, onRunTask, onShortcuts }, searchRef) {
  const { t } = useT();
  const [maximized, setMaximized] = useState(false);
  useEffect(() => {
    if (!backend) return;
    const sync = () => void backend.window.isMaximized().then(setMaximized);
    sync();
    return backend.window.onResized(sync);
  }, [backend]);

  return (
    <header className="titlebar" data-tauri-drag-region>
      <div className="brand" data-tauri-drag-region>
        <img src="/logo.svg" alt="" width={22} height={22} />
        <span data-tauri-drag-region>
          Nexus <b>Task Manager</b>
        </span>
      </div>
      <div className="search" role="search">
        <Icon name="search" size={15} />
        <input ref={searchRef} value={query} placeholder={t('title.search')} aria-label={t('common.search')} onChange={(e) => onQuery(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && onQuery('')} />
        {query ? (
          <button className="icon-btn" aria-label={t('keys.clearSearch')} onClick={() => onQuery('')}>
            <Icon name="close" size={13} />
          </button>
        ) : (
          <kbd>Ctrl F</kbd>
        )}
      </div>
      <div className="title-actions">
        <button className="icon-btn" title={t('title.runTask')} aria-label={t('title.runTask')} onClick={onRunTask}>
          <Icon name="plus" size={16} />
        </button>
        <button className="icon-btn" title={t('title.shortcuts')} aria-label={t('title.shortcuts')} onClick={onShortcuts}>
          <Icon name="keyboard" size={16} />
        </button>
        <button className={`icon-btn pause${paused ? ' paused' : ''}`} title={`${paused ? t('title.resume') : t('title.pause')} (Ctrl+P)`} aria-label={paused ? t('title.resume') : t('title.pause')} onClick={onPause}>
          <Icon name={paused ? 'play' : 'pause'} size={15} />
        </button>
        <div className="win-controls">
          <button aria-label={t('title.minimize')} onClick={() => void backend?.window.minimize()}>
            <Icon name="minimize" size={14} />
          </button>
          <button aria-label={t('title.maximize')} onClick={() => void backend?.window.toggleMaximize()}>
            <Icon name={maximized ? 'copy' : 'maximize'} size={12} />
          </button>
          <button className="close" aria-label={t('title.close')} onClick={() => void backend?.window.close()}>
            <Icon name="close" size={14} />
          </button>
        </div>
      </div>
    </header>
  );
});

export function Sidebar({ page, onPage }: { page: PageId; onPage: (p: PageId) => void }) {
  const { t } = useT();
  const snap = useLive((s) => s.snapshot);
  const memPct = snap ? (snap.memory.used / Math.max(1, snap.memory.total)) * 100 : 0;
  const item = (id: PageId, icon: IconName, label: MessageKey, i?: number) => (
    <button key={id} className={`nav-item${page === id ? ' active' : ''}`} onClick={() => onPage(id)} aria-current={page === id ? 'page' : undefined} title={i != null ? `${t(label)} (Ctrl+${i + 1})` : t(label)}>
      {page === id && <motion.span className="nav-active" layoutId="nav-active" transition={{ type: 'spring', stiffness: 520, damping: 38 }} />}
      <Icon name={icon} size={18} />
      <span className="nav-label">{t(label)}</span>
    </button>
  );
  return (
    <nav className="sidebar" aria-label="Main">
      <div className="nav-items">{PAGES.map((p, i) => item(p.id, p.icon, p.label, i))}</div>
      <div className="side-meters" aria-hidden="true">
        <div className="meter">
          <span>CPU</span>
          <div className="meter-track">
            <motion.i animate={{ width: `${snap?.cpu.total ?? 0}%` }} style={{ background: 'var(--chart-cpu)' }} />
          </div>
          <b>{formatPercent(snap?.cpu.total)}</b>
        </div>
        <div className="meter">
          <span>RAM</span>
          <div className="meter-track">
            <motion.i animate={{ width: `${memPct}%` }} style={{ background: 'var(--chart-mem)' }} />
          </div>
          <b>{formatPercent(memPct)}</b>
        </div>
      </div>
      <div className="nav-items">
        {item('settings', 'settings', 'nav.settings')}
        {item('about', 'info', 'nav.about')}
      </div>
    </nav>
  );
}
