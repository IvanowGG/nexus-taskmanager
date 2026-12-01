// The settings model, defaults and validation. Settings are stored by the
// backend as JSON (settings.json in the app config dir).

import { PRESETS, type ThemeColors } from './themes';

export type Density = 'compact' | 'comfortable' | 'spacious';
export type AnimationLevel = 'none' | 'subtle' | 'full';
export type BackgroundKind = 'none' | 'gradient' | 'aurora' | 'mesh' | 'particles' | 'image';
export type FontId = 'segoe' | 'inter' | 'manrope' | 'grotesk' | 'mono';
export type Language = 'en' | 'bg';
export type ProcessView = 'grouped' | 'tree' | 'flat';

export const PROCESS_COLUMNS = [
  'pid',
  'status',
  'user',
  'cpu',
  'memory',
  'disk',
  'network',
  'gpu',
  'publisher',
  'path',
  'cmd',
] as const;
export type ProcessColumn = (typeof PROCESS_COLUMNS)[number];

export const DETAILS_COLUMNS = [
  'pid',
  'ppid',
  'status',
  'user',
  'session',
  'cpu',
  'memory',
  'virtualMemory',
  'diskRead',
  'diskWrite',
  'gpu',
  'gpuMemory',
  'network',
  'started',
  'runTime',
  'path',
  'cmd',
] as const;
export type DetailsColumn = (typeof DETAILS_COLUMNS)[number];

export interface BackgroundSettings {
  kind: BackgroundKind;
  /** Data URL of a user-chosen image (downscaled). */
  image: string | null;
  blur: number;
  dim: number;
  /** 0..1 strength of animated effects. */
  intensity: number;
}

export interface Settings {
  theme: string;
  customTheme: ThemeColors;
  accent: string | null;
  font: FontId;
  fontScale: number;
  density: Density;
  radius: number;
  animation: AnimationLevel;
  background: BackgroundSettings;
  glass: boolean;
  glassOpacity: number;
  alwaysOnTop: boolean;
  startMinimized: boolean;
  closeToTray: boolean;
  launchAtLogin: boolean;
  hotkey: string;
  refreshMs: number;
  historySeconds: number;
  columns: ProcessColumn[];
  detailsColumns: DetailsColumn[];
  processView: ProcessView;
  language: Language;
  confirmEndTask: boolean;
  heatmap: boolean;
  /** The first-run "make Ctrl+Shift+Esc open Nexus" tip was dismissed. */
  replaceTipDismissed: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'midnight',
  customTheme: { ...PRESETS[0].colors },
  accent: null,
  font: 'inter',
  fontScale: 1,
  density: 'comfortable',
  radius: 14,
  animation: 'full',
  background: { kind: 'aurora', image: null, blur: 12, dim: 0.45, intensity: 0.7 },
  glass: true,
  glassOpacity: 0.62,
  alwaysOnTop: false,
  startMinimized: false,
  closeToTray: true,
  launchAtLogin: false,
  hotkey: 'Ctrl+Alt+Shift+N',
  refreshMs: 1000,
  historySeconds: 60,
  columns: ['status', 'cpu', 'memory', 'disk', 'network', 'gpu'],
  detailsColumns: ['pid', 'status', 'user', 'cpu', 'memory', 'virtualMemory', 'started', 'path'],
  processView: 'grouped',
  language: 'en',
  confirmEndTask: true,
  heatmap: true,
  replaceTipDismissed: false,
};

export const REFRESH_CHOICES = [500, 1000, 2000, 5000];
export const HISTORY_CHOICES = [30, 60, 120, 300, 600];

const oneOf = <T extends string>(v: unknown, options: readonly T[], fallback: T): T =>
  typeof v === 'string' && (options as readonly string[]).includes(v) ? (v as T) : fallback;

const num = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;

const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);

const isHex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);

function normalizeTheme(v: unknown): ThemeColors {
  const d = DEFAULT_SETTINGS.customTheme;
  if (!v || typeof v !== 'object') return { ...d };
  const o = v as Record<string, unknown>;
  const out = { ...d };
  for (const k of Object.keys(d) as (keyof ThemeColors)[]) {
    if (k === 'dark') out.dark = bool(o.dark, d.dark);
    else if (isHex(o[k])) (out[k] as string) = o[k] as string;
  }
  return out;
}

/** Merges stored (possibly partial, old or corrupt) settings with defaults. */
export function normalizeSettings(raw: unknown): Settings {
  const d = DEFAULT_SETTINGS;
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const bg = o.background && typeof o.background === 'object' ? (o.background as Record<string, unknown>) : {};
  const cols = Array.isArray(o.columns)
    ? (o.columns.filter((c) => (PROCESS_COLUMNS as readonly string[]).includes(c)) as ProcessColumn[])
    : d.columns;
  const dcols = Array.isArray(o.detailsColumns)
    ? (o.detailsColumns.filter((c) => (DETAILS_COLUMNS as readonly string[]).includes(c)) as DetailsColumn[])
    : d.detailsColumns;
  const theme = typeof o.theme === 'string' && (o.theme === 'custom' || PRESETS.some((p) => p.id === o.theme)) ? o.theme : d.theme;
  return {
    theme,
    customTheme: normalizeTheme(o.customTheme),
    accent: isHex(o.accent) ? o.accent : null,
    font: oneOf(o.font, ['segoe', 'inter', 'manrope', 'grotesk', 'mono'] as const, d.font),
    fontScale: num(o.fontScale, 0.85, 1.2, d.fontScale),
    density: oneOf(o.density, ['compact', 'comfortable', 'spacious'] as const, d.density),
    radius: num(o.radius, 0, 24, d.radius),
    animation: oneOf(o.animation, ['none', 'subtle', 'full'] as const, d.animation),
    background: {
      kind: oneOf(bg.kind, ['none', 'gradient', 'aurora', 'mesh', 'particles', 'image'] as const, d.background.kind),
      image: typeof bg.image === 'string' && bg.image.startsWith('data:image/') ? bg.image : null,
      blur: num(bg.blur, 0, 40, d.background.blur),
      dim: num(bg.dim, 0, 0.9, d.background.dim),
      intensity: num(bg.intensity, 0, 1, d.background.intensity),
    },
    glass: bool(o.glass, d.glass),
    glassOpacity: num(o.glassOpacity, 0.2, 1, d.glassOpacity),
    alwaysOnTop: bool(o.alwaysOnTop, d.alwaysOnTop),
    startMinimized: bool(o.startMinimized, d.startMinimized),
    closeToTray: bool(o.closeToTray, d.closeToTray),
    launchAtLogin: bool(o.launchAtLogin, d.launchAtLogin),
    hotkey: typeof o.hotkey === 'string' ? o.hotkey : d.hotkey,
    refreshMs: num(o.refreshMs, 250, 10000, d.refreshMs),
    historySeconds: num(o.historySeconds, 30, 600, d.historySeconds),
    columns: cols,
    detailsColumns: dcols.length ? dcols : d.detailsColumns,
    processView: oneOf(o.processView, ['grouped', 'tree', 'flat'] as const, d.processView),
    language: oneOf(o.language, ['en', 'bg'] as const, d.language),
    confirmEndTask: bool(o.confirmEndTask, d.confirmEndTask),
    heatmap: bool(o.heatmap, d.heatmap),
    replaceTipDismissed: bool(o.replaceTipDismissed, d.replaceTipDismissed),
  };
}

/** Effective animation level: the OS "reduce motion" preference caps it at subtle. */
export function effectiveAnimation(level: AnimationLevel, prefersReduced: boolean): AnimationLevel {
  if (prefersReduced && level === 'full') return 'subtle';
  return level;
}

/** Turns a key event into a hotkey string like "Ctrl+Alt+Shift+N". */
export function hotkeyFromEvent(e: { key: string; code: string; ctrlKey: boolean; altKey: boolean; shiftKey: boolean; metaKey: boolean }): string | null {
  if (['Control', 'Alt', 'Shift', 'Meta'].includes(e.key)) return null;
  const parts: string[] = [];
  if (e.ctrlKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');
  if (e.metaKey) parts.push('Super');
  let key = e.code;
  if (/^Key[A-Z]$/.test(key)) key = key.slice(3);
  else if (/^Digit[0-9]$/.test(key)) key = key.slice(5);
  if (parts.length === 0) return null;
  return [...parts, key].join('+');
}
