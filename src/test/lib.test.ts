import { describe, expect, it } from 'vitest';
import { smoothPath, windowValues } from '../lib/chartMath';
import { formatBits, formatBytes, formatDuration, formatMhz, formatPercent, formatRate, niceMax } from '../lib/format';
import { MESSAGES, translator } from '../lib/i18n';
import { makeMockProcesses, makeMockSnapshot, mockStartup } from '../lib/mock';
import { filterServices } from '../lib/services';
import { DEFAULT_SETTINGS, effectiveAnimation, hotkeyFromEvent, normalizeSettings } from '../lib/settings';
import { appendSnapshot, MAX_HISTORY, type LiveState } from '../lib/store';
import { contrastRatio, hexToRgb, PRESETS, readableOn, themeVars } from '../lib/themes';
import type { ServiceInfo } from '../lib/types';
import { historyPoints, rowHeightFor } from '../lib/ui';
import { usageBySession } from '../lib/users';

describe('format', () => {
  it('formats bytes with binary units', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(5 * 1024 ** 3)).toBe('5.0 GB');
    expect(formatBytes(150 * 1024 ** 2)).toBe('150 MB');
    expect(formatBytes(NaN)).toBe('0 B');
  });
  it('formats rates, bits, percent, durations and MHz', () => {
    expect(formatRate(0)).toBe('0 B/s');
    expect(formatRate(2048)).toBe('2.0 KB/s');
    expect(formatBits(1e9)).toBe('1 Gbps');
    expect(formatBits(866e6)).toBe('866 Mbps');
    expect(formatBits(1500)).toBe('1.5 Kbps');
    expect(formatPercent(12.345, 1)).toBe('12.3%');
    expect(formatPercent(null)).toBe('—');
    expect(formatDuration(59)).toBe('00:00:59');
    expect(formatDuration(3 * 86400 + 3661)).toBe('3d 01:01:01');
    expect(formatMhz(4200)).toBe('4.20 GHz');
    expect(formatMhz(800)).toBe('800 MHz');
  });
  it('rounds chart maxima to nice numbers', () => {
    expect(niceMax(0)).toBe(1);
    expect(niceMax(0.7)).toBe(1);
    expect(niceMax(13)).toBe(20);
    expect(niceMax(420)).toBe(500);
    expect(niceMax(9000)).toBe(10000);
  });
});

describe('chart math', () => {
  it('pads and trims the sample window', () => {
    expect(windowValues([1, 2], 3)).toEqual([0, 0, 1, 2]);
    expect(windowValues([1, 2, 3, 4, 5, 6], 3)).toEqual([3, 4, 5, 6]);
  });
  it('builds a clamped smooth path', () => {
    expect(smoothPath([], 10)).toBe('');
    expect(smoothPath([[0, 5]], 10)).toBe('M0,5');
    const d = smoothPath([[0, 0], [10, 10], [20, 0]], 10);
    expect(d.startsWith('M0.0,0.0 C')).toBe(true);
    // control points never leave the chart area
    const ys = [...d.matchAll(/,(-?\d+\.\d)/g)].map((m) => Number(m[1]));
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...ys)).toBeLessThanOrEqual(10);
  });
});

describe('settings', () => {
  it('normalizes garbage to defaults', () => {
    expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings('x')).toEqual(DEFAULT_SETTINGS);
  });
  it('keeps valid values and clamps or rejects invalid ones', () => {
    const s = normalizeSettings({
      theme: 'ember',
      accent: '#ff0000',
      radius: 99,
      refreshMs: 5,
      density: 'huge',
      columns: ['cpu', 'bogus', 'memory'],
      background: { kind: 'particles', blur: -4, image: 'javascript:alert(1)' },
      customTheme: { bg: '#123456', text: 'red', dark: false },
      language: 'bg',
    });
    expect(s.theme).toBe('ember');
    expect(s.accent).toBe('#ff0000');
    expect(s.radius).toBe(24);
    expect(s.refreshMs).toBe(250);
    expect(s.density).toBe(DEFAULT_SETTINGS.density);
    expect(s.columns).toEqual(['cpu', 'memory']);
    expect(s.background.kind).toBe('particles');
    expect(s.background.blur).toBe(0);
    expect(s.background.image).toBeNull();
    expect(s.customTheme.bg).toBe('#123456');
    expect(s.customTheme.text).toBe(DEFAULT_SETTINGS.customTheme.text);
    expect(s.customTheme.dark).toBe(false);
    expect(s.language).toBe('bg');
    expect(normalizeSettings({ theme: 'nope' }).theme).toBe('midnight');
  });
  it('caps animation when the OS asks for reduced motion', () => {
    expect(effectiveAnimation('full', true)).toBe('subtle');
    expect(effectiveAnimation('none', true)).toBe('none');
    expect(effectiveAnimation('full', false)).toBe('full');
  });
  it('records hotkeys from key events', () => {
    const ev = (o: Partial<KeyboardEvent>) => ({ key: 'n', code: 'KeyN', ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...o });
    expect(hotkeyFromEvent(ev({ ctrlKey: true, altKey: true, shiftKey: true }))).toBe('Ctrl+Alt+Shift+N');
    expect(hotkeyFromEvent(ev({ ctrlKey: true, code: 'Digit5', key: '5' }))).toBe('Ctrl+5');
    expect(hotkeyFromEvent(ev({}))).toBeNull();
    expect(hotkeyFromEvent(ev({ key: 'Control', ctrlKey: true }))).toBeNull();
  });
});

describe('themes', () => {
  it('parses colors and computes contrast', () => {
    expect(hexToRgb('#fff')).toEqual([255, 255, 255]);
    expect(hexToRgb('#102030')).toEqual([16, 32, 48]);
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 0);
    expect(readableOn('#ffffff')).toBe('#0b0d17');
    expect(readableOn('#1e1b4b')).toBe('#ffffff');
  });
  it('ships at least 8 presets with readable text', () => {
    expect(PRESETS.length).toBeGreaterThanOrEqual(8);
    expect(new Set(PRESETS.map((p) => p.id)).size).toBe(PRESETS.length);
    for (const p of PRESETS) {
      expect(contrastRatio(p.colors.text, p.colors.surface), p.id).toBeGreaterThanOrEqual(7);
      expect(contrastRatio(p.colors.muted, p.colors.surface), p.id).toBeGreaterThanOrEqual(3);
    }
  });
  it('exposes CSS variables and honours the accent override', () => {
    const vars = themeVars(PRESETS[0].colors, '#ff0000');
    expect(vars['--accent']).toBe('#ff0000');
    expect(vars['--accent-rgb']).toBe('255 0 0');
    expect(vars['color-scheme']).toBe('dark');
  });
});

describe('i18n', () => {
  it('has a Bulgarian string for every English key', () => {
    const en = Object.keys(MESSAGES.en);
    const bg = Object.keys(MESSAGES.bg);
    expect(bg.sort()).toEqual(en.sort());
    for (const k of en) expect(MESSAGES.bg[k as keyof typeof MESSAGES.bg].length, k).toBeGreaterThan(0);
  });
  it('interpolates variables', () => {
    expect(translator('en')('proc.subtitle', { n: 5, apps: 2 })).toBe('5 processes · 2 apps');
    expect(translator('bg')('nav.processes')).toBe('Процеси');
  });
});

describe('store', () => {
  // appendSnapshot appends to the series arrays in place, so every test needs a fresh state.
  const fresh = (): LiveState => ({ snapshot: null, processes: [], history: { ts: [], cpu: [], cores: [], mem: [], disks: {}, net: {}, gpus: {} }, tick: 0 });
  it('appends history and keeps series aligned', () => {
    const base = makeMockProcesses();
    let s = fresh();
    for (let i = 1; i <= 5; i++) s = appendSnapshot(s, makeMockSnapshot(i, base));
    expect(s.tick).toBe(5);
    expect(s.history.cpu).toHaveLength(5);
    expect(s.history.cores[0]).toHaveLength(5);
    expect(s.history.disks['0 C:'].active).toHaveLength(5);
    expect(s.history.net.Ethernet.rx).toHaveLength(5);
    expect(s.processes.length).toBe(base.length);
  });
  it('keeps the last process list on light samples and caps history', () => {
    const base = makeMockProcesses();
    let s = appendSnapshot(fresh(), makeMockSnapshot(1, base));
    s = appendSnapshot(s, { ...makeMockSnapshot(2, base), processes: null });
    expect(s.processes.length).toBe(base.length);
    for (let i = 0; i < MAX_HISTORY + 20; i++) s = appendSnapshot(s, makeMockSnapshot(i, base));
    expect(s.history.cpu).toHaveLength(MAX_HISTORY);
    expect(s.history.ts).toHaveLength(MAX_HISTORY);
  });
});

describe('services and users helpers', () => {
  const svc = (name: string, status: ServiceInfo['status']): ServiceInfo => ({ name, displayName: `${name} service`, description: 'desc', status, startType: 'manual', pid: 0 });
  it('filters services by state and text', () => {
    const list = [svc('Alpha', 'running'), svc('Beta', 'stopped'), svc('Gamma', 'running')];
    expect(filterServices(list, 'running', '')).toHaveLength(2);
    expect(filterServices(list, 'stopped', '')).toHaveLength(1);
    expect(filterServices(list, 'all', 'gam')).toHaveLength(1);
  });
  it('splits processes into sessions and a system bucket', () => {
    const procs = makeMockProcesses();
    const usage = usageBySession([{ id: 1, station: 'Console', user: 'alex', domain: 'PC', state: 'active', current: true }], procs);
    expect(usage).toHaveLength(2);
    expect(usage[0].processes.every((p) => p.user === 'alex')).toBe(true);
    expect(usage[0].processes.length + usage[1].processes.length).toBe(procs.length);
  });
  it('derives table metrics from settings', () => {
    expect(rowHeightFor('compact')).toBeLessThan(rowHeightFor('spacious'));
    expect(historyPoints(60, 1000)).toBe(60);
    expect(historyPoints(60, 500)).toBe(120);
    expect(historyPoints(1, 1000)).toBe(10);
  });
});

describe('mockStartup', () => {
  it('returns the demo entries by default', () => {
    expect(mockStartup('').length).toBe(6);
  });

  it('pads the list to ?startup=N with unique, valid entries', () => {
    const items = mockStartup('?startup=40');
    expect(items).toHaveLength(40);
    expect(new Set(items.map((i) => `${i.source}:${i.name}`)).size).toBe(40);
    expect(items[39].name).toBe('Demo App 040');
    expect(items.filter((i) => i.needsAdmin).every((i) => i.source.startsWith('machine'))).toBe(true);
  });

  it('ignores junk and caps huge values', () => {
    expect(mockStartup('?startup=abc')).toHaveLength(6);
    expect(mockStartup('?startup=-5')).toHaveLength(6);
    expect(mockStartup('?startup=100000')).toHaveLength(500);
  });
});
