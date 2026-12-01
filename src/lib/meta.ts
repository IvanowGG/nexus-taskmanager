// Batched, cached loader for executable icons and version info.

import { useSyncExternalStore } from 'react';
import { getBackend } from './api';
import type { FileMeta } from './types';

const cache = new Map<string, FileMeta>();
const requested = new Set<string>();
const queue: string[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let version = 0;
const listeners = new Set<() => void>();

function notify() {
  version += 1;
  listeners.forEach((l) => l());
}

async function flush() {
  timer = null;
  const batch = queue.splice(0, 40);
  if (!batch.length) return;
  try {
    const backend = await getBackend();
    const result = await backend.fileMeta(batch);
    for (const [path, meta] of Object.entries(result)) cache.set(path, meta);
    notify();
  } catch {
    // leave them uncached; the UI falls back to letter avatars
  }
  if (queue.length) timer = setTimeout(flush, 16);
}

/** Returns cached metadata, scheduling a fetch the first time a path is seen. */
export function getMeta(path: string | null | undefined): FileMeta | undefined {
  if (!path) return undefined;
  const hit = cache.get(path);
  if (hit) return hit;
  if (!requested.has(path)) {
    requested.add(path);
    queue.push(path);
    if (!timer) timer = setTimeout(flush, 30);
  }
  return undefined;
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

/** Re-renders the caller whenever new metadata arrives. */
export function useMetaVersion(): number {
  return useSyncExternalStore(subscribe, () => version);
}

/** For tests. */
export function seedMeta(path: string, meta: FileMeta) {
  cache.set(path, meta);
  requested.add(path);
  notify();
}
