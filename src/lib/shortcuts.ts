// App-wide keyboard shortcuts: one pure mapping from key events to actions
// (unit-tested) plus the list shown in the shortcuts dialog.

import type { MessageKey } from './i18n';
import { PAGES, type PageId } from './pages';

export type ShortcutAction =
  | { type: 'search' }
  | { type: 'page'; page: PageId }
  | { type: 'cycle'; dir: 1 | -1 }
  | { type: 'help' }
  | { type: 'runTask' }
  | { type: 'pause' };

export interface KeyLike {
  key: string;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  metaKey: boolean;
}

/** Page order for Ctrl+Tab: the sidebar from top to bottom. */
export const PAGE_ORDER: PageId[] = [...PAGES.map((p) => p.id), 'settings', 'about'];

export function cyclePage(current: PageId, dir: 1 | -1): PageId {
  const i = PAGE_ORDER.indexOf(current);
  const n = PAGE_ORDER.length;
  return PAGE_ORDER[(((i < 0 ? 0 : i) + dir) % n + n) % n];
}

/**
 * Maps a keydown to an app action. `typing` is true while focus is in a text
 * field, where plain keys (like `?`) must keep their normal meaning.
 */
export function shortcutAction(e: KeyLike, typing = false): ShortcutAction | null {
  if (e.metaKey || e.altKey) return null;
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (e.ctrlKey) {
    if (key === 'Tab') return { type: 'cycle', dir: e.shiftKey ? -1 : 1 };
    if (e.shiftKey) return null;
    if (key === 'f') return { type: 'search' };
    if (key === 'n') return { type: 'runTask' };
    if (key === 'p') return { type: 'pause' };
    if (key === '/') return { type: 'help' };
    if (key === ',') return { type: 'page', page: 'settings' };
    if (/^[1-9]$/.test(key)) {
      const page = PAGES[Number(key) - 1];
      return page ? { type: 'page', page: page.id } : null;
    }
    return null;
  }
  if (key === 'F1') return { type: 'help' };
  if (key === '?' && !typing) return { type: 'help' };
  return null;
}

export function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || typeof el.tagName !== 'string') return false;
  const tag = el.tagName.toLowerCase();
  if (tag === 'textarea' || tag === 'select' || el.isContentEditable) return true;
  if (tag !== 'input') return false;
  const type = (el as HTMLInputElement).type;
  return !['checkbox', 'radio', 'button', 'range', 'color', 'submit'].includes(type);
}

export interface ShortcutGroup {
  title: MessageKey;
  items: { keys: string[][]; label: MessageKey }[];
}

/** What the shortcuts dialog lists. Each entry is a list of alternative combos. */
export const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    title: 'keys.group.general',
    items: [
      { keys: [['Ctrl', 'F']], label: 'keys.search' },
      { keys: [['Esc']], label: 'keys.clearSearch' },
      { keys: [['Ctrl', 'N']], label: 'keys.runTask' },
      { keys: [['Ctrl', 'P']], label: 'keys.pause' },
      { keys: [['F1'], ['Ctrl', '/']], label: 'keys.help' },
    ],
  },
  {
    title: 'keys.group.navigation',
    items: [
      { keys: [['Ctrl', 'Tab']], label: 'keys.nextPage' },
      { keys: [['Ctrl', 'Shift', 'Tab']], label: 'keys.prevPage' },
      { keys: [['Ctrl', '1…6']], label: 'keys.goPage' },
      { keys: [['Ctrl', ',']], label: 'keys.settings' },
    ],
  },
  {
    title: 'keys.group.processes',
    items: [
      { keys: [['Delete']], label: 'keys.endTask' },
      { keys: [['↑'], ['↓']], label: 'keys.move' },
      { keys: [['→'], ['←'], ['Enter']], label: 'keys.expand' },
      { keys: [['Shift', 'F10']], label: 'keys.menu' },
    ],
  },
  {
    title: 'keys.group.global',
    items: [
      { keys: [['Ctrl', 'Shift', 'Esc']], label: 'keys.ctrlShiftEsc' },
      { keys: [['Ctrl', 'Alt', 'Shift', 'N']], label: 'keys.hotkey' },
    ],
  },
];
