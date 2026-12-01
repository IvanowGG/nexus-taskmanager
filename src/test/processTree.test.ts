import { describe, expect, it } from 'vitest';
import { aggregate, buildRows, childrenMap, descendantsOf, displayName, matches, type BuildOptions } from '../lib/processTree';
import type { ProcessRow } from '../lib/types';

function proc(pid: number, ppid: number | null, name: string, extra: Partial<ProcessRow> = {}): ProcessRow {
  return {
    pid,
    ppid,
    name,
    exe: `C:\\Apps\\${name}`,
    cmd: '',
    cpu: 1,
    memory: 100,
    virtualMemory: 200,
    diskReadBps: 0,
    diskWriteBps: 0,
    gpu: 0,
    gpuMemory: null,
    connections: 0,
    status: 'running',
    user: 'alex',
    session: 1,
    startTime: 1000 + pid,
    runTime: 10,
    windowTitle: null,
    kind: 'background',
    ...extra,
  };
}

const LIST: ProcessRow[] = [
  proc(1, null, 'shell.exe', { kind: 'app', windowTitle: 'Desktop' }),
  proc(10, 1, 'browser.exe', { kind: 'app', windowTitle: 'News', cpu: 20 }),
  proc(11, 10, 'browser.exe', { cpu: 5, memory: 300 }),
  proc(12, 10, 'browser.exe', { cpu: 2 }),
  proc(20, 1, 'sync.exe', { cpu: 0.5 }),
  proc(30, 4, 'svchost.exe', { kind: 'windows', exe: 'C:\\Windows\\System32\\svchost.exe', user: 'SYSTEM' }),
  proc(31, 4, 'svchost.exe', { kind: 'windows', exe: 'C:\\Windows\\System32\\svchost.exe', user: 'SYSTEM', status: 'notResponding' }),
];

const opts = (o: Partial<BuildOptions> = {}): BuildOptions => ({
  view: 'grouped',
  sort: { key: 'cpu', dir: 'desc' },
  query: '',
  toggled: new Set(),
  ...o,
});

describe('grouped view', () => {
  it('creates sections and groups instances of the same executable', () => {
    const rows = buildRows(LIST, opts());
    const sections = rows.filter((r) => r.type === 'section').map((r) => r.kind);
    expect(sections).toEqual(['app', 'background', 'windows']);
    const browser = rows.find((r) => r.type === 'group' && r.label === 'browser')!;
    expect(browser.kind).toBe('app');
    expect(browser.childCount).toBe(3);
    expect(browser.agg.cpu).toBe(27);
    expect(browser.agg.memory).toBe(500);
    expect(browser.expanded).toBe(false);
    // groups are collapsed: their members are not listed
    expect(rows.filter((r) => r.process?.pid === 11)).toHaveLength(0);
  });
  it('sorts within sections and expands toggled groups', () => {
    const rows = buildRows(LIST, opts({ toggled: new Set(['gc:\\apps\\browser.exe']) }));
    const appRows = rows.filter((r) => r.kind === 'app' && r.type !== 'section' && r.depth === 1);
    expect(appRows.map((r) => r.label)).toEqual(['browser', 'shell']);
    const kids = rows.filter((r) => r.depth === 2).map((r) => r.process!.pid);
    expect(kids).toEqual([10, 11, 12]);
  });
  it('collapses a toggled section', () => {
    const rows = buildRows(LIST, opts({ toggled: new Set(['swindows']) }));
    const win = rows.find((r) => r.key === 'swindows')!;
    expect(win.expanded).toBe(false);
    expect(rows.some((r) => r.process?.name === 'svchost.exe')).toBe(false);
  });
  it('search filters members and auto-expands groups', () => {
    const rows = buildRows(LIST, opts({ query: '11' }));
    expect(rows.filter((r) => r.type === 'process').map((r) => r.process!.pid)).toEqual([11]);
  });
});

describe('tree view', () => {
  it('nests children under parents', () => {
    const rows = buildRows(LIST, opts({ view: 'tree', sort: { key: 'pid', dir: 'asc' } }));
    const shell = rows.find((r) => r.process?.pid === 1)!;
    expect(shell.depth).toBe(0);
    expect(shell.childCount).toBe(2);
    expect(rows.find((r) => r.process?.pid === 11)!.depth).toBe(2);
    // svchost parents (pid 4) are absent, so they are roots
    expect(rows.find((r) => r.process?.pid === 30)!.depth).toBe(0);
  });
  it('collapsing hides descendants and search keeps ancestors', () => {
    const collapsed = buildRows(LIST, opts({ view: 'tree', toggled: new Set(['p10']) }));
    expect(collapsed.some((r) => r.process?.pid === 11)).toBe(false);
    const searched = buildRows(LIST, opts({ view: 'tree', query: '12' }));
    expect(searched.map((r) => r.process!.pid).sort()).toEqual([1, 10, 12]);
  });
  it('ignores reused PIDs (child older than parent)', () => {
    const list = [proc(5, null, 'a.exe', { startTime: 500 }), proc(6, 5, 'b.exe', { startTime: 100 })];
    expect(childrenMap(list).get(5)).toBeUndefined();
  });
});

describe('flat view and helpers', () => {
  it('sorts flat rows by any key in both directions', () => {
    const asc = buildRows(LIST, opts({ view: 'flat', sort: { key: 'pid', dir: 'asc' } }));
    expect(asc.map((r) => r.process!.pid)).toEqual([1, 10, 11, 12, 20, 30, 31]);
    const byMem = buildRows(LIST, opts({ view: 'flat', sort: { key: 'memory', dir: 'desc' } }));
    expect(byMem[0].process!.pid).toBe(11);
    const byStatus = buildRows(LIST, opts({ view: 'flat', sort: { key: 'status', dir: 'asc' } }));
    expect(byStatus[0].process!.pid).toBe(31);
  });
  it('finds all descendants for "end process tree"', () => {
    expect(descendantsOf(1, LIST).map((p) => p.pid).sort((a, b) => a - b)).toEqual([10, 11, 12, 20]);
    expect(descendantsOf(20, LIST)).toEqual([]);
  });
  it('matches on name, pid, title, user and metadata', () => {
    const meta = () => ({ icon: null, description: 'Fancy Browser', company: 'Example Co', version: null });
    expect(matches(LIST[1], 'news')).toBe(true);
    expect(matches(LIST[1], 'fancy', meta)).toBe(true);
    expect(matches(LIST[1], 'example co', meta)).toBe(true);
    expect(matches(LIST[1], 'zzz', meta)).toBe(false);
    expect(displayName(LIST[1], meta)).toBe('Fancy Browser');
    expect(displayName(LIST[1])).toBe('browser');
  });
  it('aggregates and caps CPU at 100%', () => {
    const a = aggregate([proc(1, null, 'x', { cpu: 80, gpu: 3 }), proc(2, null, 'y', { cpu: 70, gpu: 9, connections: 4 })]);
    expect(a.cpu).toBe(100);
    expect(a.gpu).toBe(9);
    expect(a.network).toBe(4);
    expect(a.count).toBe(2);
  });
});
