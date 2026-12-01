// Live scrolling area chart. New samples slide in from the right: the
// plotted group starts one step to the right and animates to its resting
// place over one refresh interval, which gives continuous motion without
// re-laying out the path every frame.

import { motion } from 'framer-motion';
import { useId, useMemo } from 'react';
import { smoothPath, windowValues } from '../lib/chartMath';
import { niceMax } from '../lib/format';
import type { AnimationLevel } from '../lib/settings';

export interface Series {
  values: number[];
  color: string;
  fill?: boolean;
  dashed?: boolean;
  label?: string;
}

export interface ChartProps {
  series: Series[];
  /** Number of samples visible across the width. */
  points: number;
  /** Fixed maximum (e.g. 100 for percentages) or auto-scale. */
  max?: number | 'auto';
  height?: number;
  grid?: boolean;
  tick: number;
  animation: AnimationLevel;
  durationMs: number;
  className?: string;
  ariaLabel?: string;
  /** Renders the current scale maximum in the top-right corner. */
  formatMax?: (max: number) => string;
}

const W = 1000;

export function Chart({ series, points, max = 100, height = 200, grid = true, tick, animation, durationMs, className, ariaLabel, formatMax }: ChartProps) {
  const id = useId().replace(/:/g, '');
  const n = Math.max(2, points);
  const step = W / (n - 1);
  const H = height;

  const { paths, top } = useMemo(() => {
    const windows = series.map((s) => windowValues(s.values, n));
    const peak = Math.max(0, ...windows.flat());
    const top = max === 'auto' ? niceMax(peak * 1.15) : max;
    const paths = windows.map((vals) => {
      const pts = vals.map((v, i) => [(i - 1) * step, H - (Math.max(0, v) / top) * (H - 2) - 1] as [number, number]);
      const line = smoothPath(pts, H);
      const area = `${line} L${pts[pts.length - 1][0].toFixed(1)},${H} L${pts[0][0].toFixed(1)},${H} Z`;
      return { line, area };
    });
    return { paths, top };
  }, [series, n, step, H, max]);

  const animate = animation !== 'none';
  return (
    <div className={`chart ${className ?? ''}`} style={{ height }} role="img" aria-label={ariaLabel}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" width="100%" height="100%">
        <defs>
          {series.map((s, i) => (
            <linearGradient key={i} id={`${id}-g${i}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={s.color} stopOpacity={0.42} />
              <stop offset="1" stopColor={s.color} stopOpacity={0.02} />
            </linearGradient>
          ))}
        </defs>
        {grid && (
          <g className="chart-grid">
            {[0.25, 0.5, 0.75].map((f) => (
              <line key={f} x1={0} x2={W} y1={H * f} y2={H * f} vectorEffect="non-scaling-stroke" />
            ))}
            {Array.from({ length: 9 }, (_, i) => (
              <line key={`v${i}`} y1={0} y2={H} x1={(W / 10) * (i + 1)} x2={(W / 10) * (i + 1)} vectorEffect="non-scaling-stroke" />
            ))}
          </g>
        )}
        <motion.g
          key={tick}
          initial={animate ? { x: step } : false}
          animate={{ x: 0 }}
          transition={{ duration: animate ? durationMs / 1000 : 0, ease: 'linear' }}
        >
          {paths.map((p, i) => (
            <g key={i}>
              {series[i].fill !== false && <path d={p.area} fill={`url(#${id}-g${i})`} />}
              <path
                d={p.line}
                fill="none"
                stroke={series[i].color}
                strokeWidth={series[i].dashed ? 1.5 : 2}
                strokeDasharray={series[i].dashed ? '5 4' : undefined}
                vectorEffect="non-scaling-stroke"
                strokeLinejoin="round"
              />
            </g>
          ))}
        </motion.g>
      </svg>
      {formatMax && <span className="chart-max">{formatMax(top)}</span>}
    </div>
  );
}

/** Tiny chart for lists (no grid, no labels). */
export function Sparkline(props: Omit<ChartProps, 'grid' | 'height'> & { height?: number }) {
  return <Chart {...props} grid={false} height={props.height ?? 38} className={`spark ${props.className ?? ''}`} />;
}

/** Circular gauge used by the mini monitor. */
export function Ring({ value, color, size = 84, label, sub }: { value: number; color: string; size?: number; label: string; sub?: string }) {
  const r = size / 2 - 7;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, value));
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={size / 2} cy={size / 2} r={r} className="ring-track" strokeWidth={7} fill="none" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth={7}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - v / 100)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          className="ring-value"
        />
      </svg>
      <div className="ring-text">
        <strong>{v.toFixed(0)}%</strong>
        <span>{label}</span>
        {sub && <small>{sub}</small>}
      </div>
    </div>
  );
}
