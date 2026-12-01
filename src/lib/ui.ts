import type { Density } from './settings';

export function rowHeightFor(d: Density): number {
  return d === 'compact' ? 28 : d === 'spacious' ? 42 : 34;
}

/** Number of chart samples that fit in the chosen history window. */
export function historyPoints(historySeconds: number, refreshMs: number): number {
  return Math.max(10, Math.round((historySeconds * 1000) / Math.max(250, refreshMs)));
}
