// Pure helpers for the live charts.

/** Last `n + 1` values, left-padded with zeros (one extra for the scroll). */
export function windowValues(values: number[], n: number): number[] {
  const need = n + 1;
  const slice = values.slice(-need);
  return slice.length < need ? [...new Array(need - slice.length).fill(0), ...slice] : slice;
}

/** Smooth path through points using Catmull-Rom splines, clamped to [0, h]. */
export function smoothPath(pts: [number, number][], h: number): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M${pts[0][0]},${pts[0][1]}`;
  const clamp = (y: number) => Math.max(0, Math.min(h, y));
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = clamp(p1[1] + (p2[1] - p0[1]) / 6);
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = clamp(p2[1] - (p3[1] - p1[1]) / 6);
    d += ` C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return d;
}
