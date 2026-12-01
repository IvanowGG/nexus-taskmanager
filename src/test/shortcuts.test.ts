import { describe, expect, it } from 'vitest';
import { MESSAGES } from '../lib/i18n';
import { initialReplacement } from '../lib/mock';
import { PAGES } from '../lib/pages';
import { APP_VERSION, LINKS } from '../lib/project';
import { describeReplacement, shouldShowReplaceTip } from '../lib/replace';
import { DEFAULT_SETTINGS, normalizeSettings } from '../lib/settings';
import { PAGE_ORDER, SHORTCUT_GROUPS, cyclePage, isTypingTarget, shortcutAction, type KeyLike } from '../lib/shortcuts';
import pkg from '../../package.json';

const key = (k: string, mods: Partial<KeyLike> = {}): KeyLike => ({ key: k, ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, ...mods });

describe('shortcutAction', () => {
  it('maps Ctrl+F, Ctrl+N, Ctrl+P and help keys', () => {
    expect(shortcutAction(key('f', { ctrlKey: true }))).toEqual({ type: 'search' });
    expect(shortcutAction(key('F', { ctrlKey: true }))).toEqual({ type: 'search' });
    expect(shortcutAction(key('n', { ctrlKey: true }))).toEqual({ type: 'runTask' });
    expect(shortcutAction(key('p', { ctrlKey: true }))).toEqual({ type: 'pause' });
    expect(shortcutAction(key('F1'))).toEqual({ type: 'help' });
    expect(shortcutAction(key('/', { ctrlKey: true }))).toEqual({ type: 'help' });
    expect(shortcutAction(key('?'))).toEqual({ type: 'help' });
  });

  it('leaves plain typing alone', () => {
    expect(shortcutAction(key('?'), true)).toBeNull();
    expect(shortcutAction(key('f'))).toBeNull();
    expect(shortcutAction(key('Delete'))).toBeNull();
    expect(shortcutAction(key('f', { ctrlKey: true, altKey: true }))).toBeNull();
    expect(shortcutAction(key('f', { ctrlKey: true, shiftKey: true }))).toBeNull();
    expect(shortcutAction(key('f', { metaKey: true }))).toBeNull();
  });

  it('Ctrl+Tab cycles forward, Ctrl+Shift+Tab backward', () => {
    expect(shortcutAction(key('Tab', { ctrlKey: true }))).toEqual({ type: 'cycle', dir: 1 });
    expect(shortcutAction(key('Tab', { ctrlKey: true, shiftKey: true }))).toEqual({ type: 'cycle', dir: -1 });
    expect(shortcutAction(key('Tab'))).toBeNull();
  });

  it('Ctrl+digit jumps to sidebar pages and Ctrl+, to settings', () => {
    PAGES.forEach((p, i) => expect(shortcutAction(key(String(i + 1), { ctrlKey: true }))).toEqual({ type: 'page', page: p.id }));
    expect(shortcutAction(key('9', { ctrlKey: true }))).toBeNull();
    expect(shortcutAction(key(',', { ctrlKey: true }))).toEqual({ type: 'page', page: 'settings' });
  });
});

describe('cyclePage', () => {
  it('walks the sidebar order and wraps around both ends', () => {
    expect(PAGE_ORDER[0]).toBe('processes');
    expect(PAGE_ORDER.slice(-2)).toEqual(['settings', 'about']);
    expect(cyclePage('processes', 1)).toBe('performance');
    expect(cyclePage('about', 1)).toBe('processes');
    expect(cyclePage('processes', -1)).toBe('about');
    let p = PAGE_ORDER[0];
    for (let i = 0; i < PAGE_ORDER.length; i++) p = cyclePage(p, 1);
    expect(p).toBe(PAGE_ORDER[0]);
  });
});

describe('isTypingTarget', () => {
  it('detects text fields but not checkboxes or buttons', () => {
    const text = document.createElement('input');
    const box = document.createElement('input');
    box.type = 'checkbox';
    expect(isTypingTarget(text)).toBe(true);
    expect(isTypingTarget(document.createElement('textarea'))).toBe(true);
    expect(isTypingTarget(box)).toBe(false);
    expect(isTypingTarget(document.createElement('button'))).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });
});

describe('shortcut list', () => {
  it('has a translated label for every entry in both languages', () => {
    for (const g of SHORTCUT_GROUPS) {
      expect(MESSAGES.en[g.title]).toBeTruthy();
      expect(MESSAGES.bg[g.title]).toBeTruthy();
      for (const item of g.items) {
        expect(item.keys.length).toBeGreaterThan(0);
        expect(MESSAGES.bg[item.label]).not.toBe(MESSAGES.en[item.label]);
      }
    }
  });
});

describe('Ctrl+Shift+Esc status', () => {
  it('describes Windows default', () => {
    const v = describeReplacement({ state: 'windows' });
    expect(v).toMatchObject({ tone: 'windows', badge: 'set.replace.badge.windows', canReplace: true, canRestore: false });
  });

  it('describes Nexus as active only for this copy', () => {
    expect(describeReplacement({ state: 'nexus', path: 'C:/n.exe', thisCopy: true })).toMatchObject({ tone: 'active', badge: 'set.replace.badge.active', canReplace: false, canRestore: true });
    const stale = describeReplacement({ state: 'nexus', path: 'D:/dev/n.exe', thisCopy: false });
    expect(stale).toMatchObject({ tone: 'stale', canReplace: true, canRestore: true, replaceLabel: 'set.replace.useThis' });
    expect(stale.vars.path).toBe('D:/dev/n.exe');
  });

  it("names another tool and never offers to remove it", () => {
    const v = describeReplacement({ state: 'other', command: '"C:/x/procexp64.exe"', name: 'Process Explorer' });
    expect(v).toMatchObject({ tone: 'other', badge: 'set.replace.badge.other', canReplace: true, canRestore: false, replaceLabel: 'set.replace.replaceOther' });
    expect(v.vars.name).toBe('Process Explorer');
    // Falls back to the raw command when no name could be derived.
    expect(describeReplacement({ state: 'other', command: 'tool.exe', name: '' }).vars.name).toBe('tool.exe');
  });

  it('shows a neutral, disabled state while loading', () => {
    expect(describeReplacement(null)).toMatchObject({ tone: 'checking', canReplace: false, canRestore: false });
  });

  it('shows the first-run tip only when useful', () => {
    expect(shouldShowReplaceTip(null, false)).toBe(false);
    expect(shouldShowReplaceTip({ state: 'windows' }, false)).toBe(true);
    expect(shouldShowReplaceTip({ state: 'windows' }, true)).toBe(false);
    expect(shouldShowReplaceTip({ state: 'other', command: 'x', name: 'X' }, false)).toBe(true);
    expect(shouldShowReplaceTip({ state: 'nexus', path: 'p', thisCopy: true }, false)).toBe(false);
    expect(shouldShowReplaceTip({ state: 'nexus', path: 'p', thisCopy: false }, false)).toBe(true);
  });

  it('demo data can start in every state', () => {
    expect(initialReplacement('')).toEqual({ state: 'windows' });
    expect(initialReplacement('?replace=other')).toMatchObject({ state: 'other', name: 'Task Manager Beta' });
    expect(initialReplacement('?replace=nexus')).toMatchObject({ state: 'nexus', thisCopy: true });
    expect(initialReplacement('?replace=stale')).toMatchObject({ state: 'nexus', thisCopy: false });
  });

  it('remembers a dismissed tip in settings', () => {
    expect(DEFAULT_SETTINGS.replaceTipDismissed).toBe(false);
    expect(normalizeSettings({ replaceTipDismissed: true }).replaceTipDismissed).toBe(true);
    expect(normalizeSettings({ replaceTipDismissed: 'yes' }).replaceTipDismissed).toBe(false);
  });
});

describe('project info', () => {
  it('uses the package version and the author repo', () => {
    expect(APP_VERSION).toBe(pkg.version);
    expect(pkg.author).toMatch(/Ivailo Ivanov/);
    for (const url of Object.values(LINKS)) expect(url.startsWith('https://github.com/IvanowGG/nexus-taskmanager')).toBe(true);
  });
});
