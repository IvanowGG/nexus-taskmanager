import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon, type IconName } from './Icon';

export interface MenuItem {
  label: string;
  icon?: IconName;
  danger?: boolean;
  disabled?: boolean;
  checked?: boolean;
  shortcut?: string;
  onSelect?: () => void;
  submenu?: MenuItem[];
  separator?: boolean;
}

export interface MenuState {
  x: number;
  y: number;
  items: MenuItem[];
}

function MenuList({ items, onClose, style }: { items: MenuItem[]; onClose: () => void; style?: React.CSSProperties }) {
  const [openSub, setOpenSub] = useState<number | null>(null);
  return (
    <div className="menu" role="menu" style={style}>
      {items.map((it, i) =>
        it.separator ? (
          <div key={i} className="menu-sep" role="separator" />
        ) : (
          <div key={i} className="menu-row" onMouseEnter={() => setOpenSub(it.submenu ? i : null)}>
            <button
              role="menuitem"
              className={`menu-item${it.danger ? ' danger' : ''}`}
              disabled={it.disabled}
              onClick={() => {
                if (it.submenu) {
                  setOpenSub(i);
                  return;
                }
                it.onSelect?.();
                onClose();
              }}
            >
              <span className="menu-icon">{it.checked ? <Icon name="check" size={15} /> : it.icon ? <Icon name={it.icon} size={15} /> : null}</span>
              <span className="menu-label">{it.label}</span>
              {it.shortcut && <span className="menu-shortcut">{it.shortcut}</span>}
              {it.submenu && <Icon name="chevron" size={14} />}
            </button>
            {it.submenu && openSub === i && <MenuList items={it.submenu} onClose={onClose} style={{ position: 'absolute', left: '100%', top: -6 }} />}
          </div>
        ),
      )}
    </div>
  );
}

export function ContextMenu({ state, onClose }: { state: MenuState | null; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);

  useLayoutEffect(() => {
    if (!state) return;
    const el = ref.current;
    const w = el?.offsetWidth ?? 220;
    const h = el?.offsetHeight ?? 300;
    setPos({
      x: Math.min(state.x, window.innerWidth - w - 8),
      y: Math.min(state.y, window.innerHeight - h - 8),
    });
  }, [state]);

  useEffect(() => {
    if (!state) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key !== 'Escape') return;
      if (e instanceof MouseEvent && ref.current?.contains(e.target as Node)) return;
      onClose();
    };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', close);
    window.addEventListener('blur', onClose);
    window.addEventListener('resize', onClose);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', close);
      window.removeEventListener('blur', onClose);
      window.removeEventListener('resize', onClose);
    };
  }, [state, onClose]);

  return (
    <AnimatePresence>
      {state && (
        <motion.div
          ref={ref}
          className="menu-root"
          style={{ left: pos?.x ?? state.x, top: pos?.y ?? state.y }}
          initial={{ opacity: 0, scale: 0.97, y: -4 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.98 }}
          transition={{ duration: 0.12 }}
        >
          <MenuList items={state.items} onClose={onClose} />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
