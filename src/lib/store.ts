// Live data store: the latest snapshot, the last full process list and a
// rolling history for the charts. Components subscribe with
// useSyncExternalStore so only the views that read the data re-render.

import { useSyncExternalStore } from 'react';
import type { ProcessRow, Snapshot } from './types';

export const MAX_HISTORY = 600;

export interface History {
  ts: number[];
  cpu: number[];
  cores: number[][];
  mem: number[];
  disks: Record<string, { active: number[]; read: number[]; write: number[] }>;
  net: Record<string, { rx: number[]; tx: number[] }>;
  gpus: Record<string, { usage: number[]; mem: number[] }>;
}

export interface LiveState {
  snapshot: Snapshot | null;
  processes: ProcessRow[];
  history: History;
  /** Incremented on every snapshot; handy as a React key / animation trigger. */
  tick: number;
}

function emptyHistory(): History {
  return { ts: [], cpu: [], cores: [], mem: [], disks: {}, net: {}, gpus: {} };
}

function push(arr: number[], v: number) {
  arr.push(v);
  if (arr.length > MAX_HISTORY) arr.splice(0, arr.length - MAX_HISTORY);
}

/** Pads a new series with zeros so all series stay aligned with `ts`. */
function series(len: number): number[] {
  return new Array(Math.max(0, len - 1)).fill(0);
}

export function appendSnapshot(prev: LiveState, s: Snapshot): LiveState {
  const h = prev.history;
  // History arrays are mutated in place for speed; a new `history` object
  // identity tells React something changed.
  const len = h.ts.length + 1;
  push(h.ts, s.ts);
  push(h.cpu, s.cpu.total);
  s.cpu.cores.forEach((c, i) => {
    if (!h.cores[i]) h.cores[i] = series(len);
    push(h.cores[i], c);
  });
  push(h.mem, s.memory.total ? (s.memory.used / s.memory.total) * 100 : 0);
  for (const d of s.disks) {
    const e = (h.disks[d.id] ??= { active: series(len), read: series(len), write: series(len) });
    push(e.active, d.active);
    push(e.read, d.readBps);
    push(e.write, d.writeBps);
  }
  for (const n of s.network) {
    const e = (h.net[n.name] ??= { rx: series(len), tx: series(len) });
    push(e.rx, n.rxBps);
    push(e.tx, n.txBps);
  }
  s.gpus.forEach((g, i) => {
    const key = `${i}`;
    const e = (h.gpus[key] ??= { usage: series(len), mem: series(len) });
    push(e.usage, g.usage ?? 0);
    push(e.mem, g.memUsed ?? 0);
  });
  return {
    snapshot: s,
    processes: s.processes ?? prev.processes,
    history: { ...h },
    tick: prev.tick + 1,
  };
}

type Listener = () => void;

export class LiveStore {
  private state: LiveState = { snapshot: null, processes: [], history: emptyHistory(), tick: 0 };
  private listeners = new Set<Listener>();

  get = () => this.state;

  subscribe = (l: Listener) => {
    this.listeners.add(l);
    return () => {
      this.listeners.delete(l);
    };
  };

  push(s: Snapshot) {
    this.state = appendSnapshot(this.state, s);
    this.listeners.forEach((l) => l());
  }

  /** Removes processes locally right after they were ended, before the next tick. */
  dropProcesses(pids: number[]) {
    const set = new Set(pids);
    this.state = { ...this.state, processes: this.state.processes.filter((p) => !set.has(p.pid)) };
    this.listeners.forEach((l) => l());
  }

  reset() {
    this.state = { snapshot: null, processes: [], history: emptyHistory(), tick: 0 };
    this.listeners.forEach((l) => l());
  }
}

export const liveStore = new LiveStore();

export function useLive<T>(select: (s: LiveState) => T): T {
  return useSyncExternalStore(liveStore.subscribe, () => select(liveStore.get()));
}
