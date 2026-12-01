// Turns the flat process list into the rows the Processes/Details tables
// render: grouped by app, a parent/child tree, or a flat list — filtered
// and sorted.

import type { FileMeta, ProcessKind, ProcessRow } from './types';
import type { ProcessView } from './settings';

export type SortKey =
  | 'name'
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

export interface Sort {
  key: SortKey;
  dir: 'asc' | 'desc';
}

export interface Agg {
  cpu: number;
  memory: number;
  disk: number;
  network: number;
  gpu: number;
  count: number;
}

export interface ViewRow {
  key: string;
  type: 'section' | 'group' | 'process';
  depth: number;
  label: string;
  kind: ProcessKind;
  process?: ProcessRow;
  members: ProcessRow[];
  agg: Agg;
  expandable: boolean;
  expanded: boolean;
  childCount: number;
}

export type MetaLookup = (exe: string | null) => FileMeta | undefined;

export interface BuildOptions {
  view: ProcessView;
  sort: Sort;
  query: string;
  /** Keys whose default expansion state the user flipped. */
  toggled: ReadonlySet<string>;
  meta?: MetaLookup;
}

export const SECTION_ORDER: ProcessKind[] = ['app', 'background', 'windows'];

export function aggregate(list: ProcessRow[]): Agg {
  const a: Agg = { cpu: 0, memory: 0, disk: 0, network: 0, gpu: 0, count: list.length };
  for (const p of list) {
    a.cpu += p.cpu;
    a.memory += p.memory;
    a.disk += p.diskReadBps + p.diskWriteBps;
    a.network += p.connections;
    a.gpu = Math.max(a.gpu, p.gpu ?? 0);
  }
  a.cpu = Math.min(100, a.cpu);
  return a;
}

/** Friendly name: file description, else the executable name without ".exe". */
export function displayName(p: ProcessRow, meta?: MetaLookup): string {
  const d = meta?.(p.exe)?.description?.trim();
  if (d) return d;
  return p.name.replace(/\.exe$/i, '');
}

export function matches(p: ProcessRow, q: string, meta?: MetaLookup): boolean {
  if (!q) return true;
  const m = meta?.(p.exe);
  const hay = [p.name, String(p.pid), p.windowTitle, p.user, m?.description, m?.company, p.exe]
    .filter(Boolean)
    .join('\n')
    .toLowerCase();
  return q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((term) => hay.includes(term));
}

type Getter = (r: ViewRow) => number | string;

function getter(key: SortKey, meta?: MetaLookup): Getter {
  const p = (r: ViewRow) => r.process;
  switch (key) {
    case 'name':
      return (r) => r.label.toLowerCase();
    case 'pid':
      return (r) => p(r)?.pid ?? r.members[0]?.pid ?? 0;
    case 'ppid':
      return (r) => p(r)?.ppid ?? 0;
    case 'status':
      return (r) => (r.members.some((m) => m.status === 'notResponding') ? 0 : 1);
    case 'user':
      return (r) => (p(r)?.user ?? r.members[0]?.user ?? '').toLowerCase();
    case 'session':
      return (r) => p(r)?.session ?? 0;
    case 'cpu':
      return (r) => r.agg.cpu;
    case 'memory':
      return (r) => r.agg.memory;
    case 'virtualMemory':
      return (r) => r.members.reduce((s, m) => s + m.virtualMemory, 0);
    case 'disk':
      return (r) => r.agg.disk;
    case 'diskRead':
      return (r) => r.members.reduce((s, m) => s + m.diskReadBps, 0);
    case 'diskWrite':
      return (r) => r.members.reduce((s, m) => s + m.diskWriteBps, 0);
    case 'network':
      return (r) => r.agg.network;
    case 'gpu':
      return (r) => r.agg.gpu;
    case 'gpuMemory':
      return (r) => r.members.reduce((s, m) => s + (m.gpuMemory ?? 0), 0);
    case 'publisher':
      return (r) => (meta?.(r.members[0]?.exe ?? null)?.company ?? '').toLowerCase();
    case 'path':
      return (r) => (r.members[0]?.exe ?? '').toLowerCase();
    case 'cmd':
      return (r) => (p(r)?.cmd ?? r.members[0]?.cmd ?? '').toLowerCase();
    case 'started':
      return (r) => p(r)?.startTime ?? r.members[0]?.startTime ?? 0;
    case 'runTime':
      return (r) => p(r)?.runTime ?? r.members[0]?.runTime ?? 0;
  }
}

export function sortRows(rows: ViewRow[], sort: Sort, meta?: MetaLookup): ViewRow[] {
  const g = getter(sort.key, meta);
  const dir = sort.dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const va = g(a);
    const vb = g(b);
    if (va < vb) return -dir;
    if (va > vb) return dir;
    // stable, readable tie-breaker
    return a.label.localeCompare(b.label) || a.key.localeCompare(b.key);
  });
}

function processRow(p: ProcessRow, depth: number, meta?: MetaLookup): ViewRow {
  return {
    key: `p${p.pid}`,
    type: 'process',
    depth,
    label: displayName(p, meta),
    kind: p.kind,
    process: p,
    members: [p],
    agg: aggregate([p]),
    expandable: false,
    expanded: false,
    childCount: 0,
  };
}

function groupKey(p: ProcessRow) {
  return (p.exe || p.name).toLowerCase();
}

function buildGrouped(list: ProcessRow[], o: BuildOptions): ViewRow[] {
  const groups = new Map<string, ProcessRow[]>();
  for (const p of list) {
    const k = groupKey(p);
    const g = groups.get(k);
    if (g) g.push(p);
    else groups.set(k, [p]);
  }
  const bySection: Record<ProcessKind, ViewRow[]> = { app: [], background: [], windows: [] };
  for (const [k, members] of groups) {
    const kind: ProcessKind = members.some((m) => m.kind === 'app')
      ? 'app'
      : members.every((m) => m.kind === 'windows')
        ? 'windows'
        : 'background';
    // the instance with a window (or the oldest) represents the group
    const lead = [...members].sort((a, b) => Number(!!b.windowTitle) - Number(!!a.windowTitle) || a.startTime - b.startTime)[0];
    if (members.length === 1) {
      bySection[kind].push({ ...processRow(lead, 1, o.meta), kind });
      continue;
    }
    const key = `g${k}`;
    const expanded = o.toggled.has(key) || !!o.query;
    bySection[kind].push({
      key,
      type: 'group',
      depth: 1,
      label: displayName(lead, o.meta),
      kind,
      process: lead,
      members,
      agg: aggregate(members),
      expandable: true,
      expanded,
      childCount: members.length,
    });
  }
  const out: ViewRow[] = [];
  for (const kind of SECTION_ORDER) {
    const rows = bySection[kind];
    if (!rows.length) continue;
    const key = `s${kind}`;
    const expanded = !o.toggled.has(key);
    const members = rows.flatMap((r) => r.members);
    out.push({
      key,
      type: 'section',
      depth: 0,
      label: kind,
      kind,
      members,
      agg: aggregate(members),
      expandable: true,
      expanded,
      childCount: members.length,
    });
    if (!expanded) continue;
    for (const r of sortRows(rows, o.sort, o.meta)) {
      out.push(r);
      if (r.type === 'group' && r.expanded) {
        const kids = sortRows(r.members.map((m) => processRow(m, 2, o.meta)), o.sort, o.meta);
        out.push(...kids);
      }
    }
  }
  return out;
}

/** Parent -> children map that ignores reused PIDs (child older than parent). */
export function childrenMap(list: ProcessRow[]): Map<number, ProcessRow[]> {
  const byPid = new Map(list.map((p) => [p.pid, p]));
  const map = new Map<number, ProcessRow[]>();
  for (const p of list) {
    if (p.ppid == null || p.ppid === p.pid) continue;
    const parent = byPid.get(p.ppid);
    if (!parent || parent.startTime > p.startTime) continue;
    const arr = map.get(parent.pid);
    if (arr) arr.push(p);
    else map.set(parent.pid, [p]);
  }
  return map;
}

/** All descendants of a process (for "End process tree" confirmations). */
export function descendantsOf(pid: number, list: ProcessRow[]): ProcessRow[] {
  const kids = childrenMap(list);
  const out: ProcessRow[] = [];
  const seen = new Set<number>([pid]);
  const stack = [...(kids.get(pid) ?? [])];
  while (stack.length) {
    const p = stack.pop()!;
    if (seen.has(p.pid)) continue;
    seen.add(p.pid);
    out.push(p);
    stack.push(...(kids.get(p.pid) ?? []));
  }
  return out;
}

function buildTree(list: ProcessRow[], o: BuildOptions, filtered: Set<number> | null): ViewRow[] {
  const kids = childrenMap(list);
  const childPids = new Set([...kids.values()].flat().map((p) => p.pid));
  const roots = list.filter((p) => !childPids.has(p.pid));
  // keep a node if it matches or any descendant matches
  const keep = new Map<number, boolean>();
  const visible = (p: ProcessRow, guard = new Set<number>()): boolean => {
    if (!filtered) return true;
    const cached = keep.get(p.pid);
    if (cached !== undefined) return cached;
    if (guard.has(p.pid)) return false;
    guard.add(p.pid);
    const v = filtered.has(p.pid) || (kids.get(p.pid) ?? []).some((c) => visible(c, guard));
    keep.set(p.pid, v);
    return v;
  };
  const out: ViewRow[] = [];
  const walk = (nodes: ProcessRow[], depth: number, seen: Set<number>) => {
    const rows = sortRows(
      nodes.filter((n) => visible(n)).map((n) => processRow(n, depth, o.meta)),
      o.sort,
      o.meta,
    );
    for (const r of rows) {
      const p = r.process!;
      if (seen.has(p.pid)) continue;
      seen.add(p.pid);
      const children = (kids.get(p.pid) ?? []).filter((c) => visible(c));
      r.childCount = children.length;
      r.expandable = children.length > 0;
      r.expanded = r.expandable && (!o.toggled.has(r.key) || !!filtered);
      out.push(r);
      if (r.expanded) walk(children, depth + 1, seen);
    }
  };
  walk(roots, 0, new Set());
  return out;
}

export function buildRows(processes: ProcessRow[], o: BuildOptions): ViewRow[] {
  const q = o.query.trim();
  const matching = q ? processes.filter((p) => matches(p, q, o.meta)) : processes;
  switch (o.view) {
    case 'flat':
      return sortRows(matching.map((p) => processRow(p, 0, o.meta)), o.sort, o.meta);
    case 'tree':
      return buildTree(processes, o, q ? new Set(matching.map((p) => p.pid)) : null);
    case 'grouped':
      return buildGrouped(matching, o);
  }
}
