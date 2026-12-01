// Theme presets and the code that turns a theme into CSS variables.

export interface ThemeColors {
  /** Page background (top-left of the gradient). */
  bg: string;
  /** Second background color (bottom-right of the gradient). */
  bg2: string;
  /** Card / panel color. */
  surface: string;
  text: string;
  /** Secondary text. */
  muted: string;
  accent: string;
  /** Second accent used in gradients and charts. */
  accent2: string;
  danger: string;
  warning: string;
  success: string;
  dark: boolean;
}

export interface ThemePreset {
  id: string;
  name: string;
  colors: ThemeColors;
}

export const PRESETS: ThemePreset[] = [
  {
    id: 'midnight',
    name: 'Midnight',
    colors: { bg: '#0b0d17', bg2: '#151a33', surface: '#141829', text: '#e8eaf6', muted: '#8f96b8', accent: '#7c8cff', accent2: '#22d3ee', danger: '#f87171', warning: '#fbbf24', success: '#34d399', dark: true },
  },
  {
    id: 'daylight',
    name: 'Daylight',
    colors: { bg: '#f4f6fb', bg2: '#e3e9f7', surface: '#ffffff', text: '#161a2b', muted: '#5f6680', accent: '#4f46e5', accent2: '#0891b2', danger: '#dc2626', warning: '#d97706', success: '#059669', dark: false },
  },
  {
    id: 'aurora',
    name: 'Aurora',
    colors: { bg: '#061416', bg2: '#0f2a2a', surface: '#0d1f21', text: '#e2fbf6', muted: '#86b3ab', accent: '#2dd4bf', accent2: '#a3e635', danger: '#fb7185', warning: '#facc15', success: '#4ade80', dark: true },
  },
  {
    id: 'ember',
    name: 'Ember',
    colors: { bg: '#160c08', bg2: '#2b140c', surface: '#211410', text: '#fdeee6', muted: '#c19a88', accent: '#fb923c', accent2: '#f43f5e', danger: '#ef4444', warning: '#fde047', success: '#84cc16', dark: true },
  },
  {
    id: 'ocean',
    name: 'Ocean',
    colors: { bg: '#06101f', bg2: '#0a2240', surface: '#0c1a2f', text: '#e0f0ff', muted: '#7f9cbf', accent: '#38bdf8', accent2: '#818cf8', danger: '#f87171', warning: '#fbbf24', success: '#2dd4bf', dark: true },
  },
  {
    id: 'forest',
    name: 'Forest',
    colors: { bg: '#0a120c', bg2: '#16261a', surface: '#121c14', text: '#e7f5e9', muted: '#90ab95', accent: '#4ade80', accent2: '#facc15', danger: '#f87171', warning: '#fb923c', success: '#22c55e', dark: true },
  },
  {
    id: 'synthwave',
    name: 'Synthwave',
    colors: { bg: '#12051f', bg2: '#2a0b3d', surface: '#1c0b2b', text: '#fbe8ff', muted: '#b48ec7', accent: '#f472b6', accent2: '#22d3ee', danger: '#fb7185', warning: '#fde047', success: '#5eead4', dark: true },
  },
  {
    id: 'sakura',
    name: 'Sakura',
    colors: { bg: '#fdf2f6', bg2: '#f6e3ff', surface: '#ffffff', text: '#2e1a26', muted: '#80606f', accent: '#db2777', accent2: '#7c3aed', danger: '#dc2626', warning: '#d97706', success: '#16a34a', dark: false },
  },
  {
    id: 'graphite',
    name: 'Graphite',
    colors: { bg: '#101112', bg2: '#1c1d20', surface: '#18191b', text: '#ececec', muted: '#9a9ca3', accent: '#e4e4e7', accent2: '#a1a1aa', danger: '#f87171', warning: '#fbbf24', success: '#4ade80', dark: true },
  },
  {
    id: 'paper',
    name: 'Paper',
    colors: { bg: '#f7f3ea', bg2: '#ede4d3', surface: '#fffdf8', text: '#2a241a', muted: '#7a6d58', accent: '#b45309', accent2: '#0f766e', danger: '#b91c1c', warning: '#c2410c', success: '#15803d', dark: false },
  },
  {
    id: 'glacier',
    name: 'Glacier',
    colors: { bg: '#1d2330', bg2: '#2a3243', surface: '#252c3b', text: '#eceff4', muted: '#a3adc2', accent: '#88c0d0', accent2: '#b48ead', danger: '#bf616a', warning: '#ebcb8b', success: '#a3be8c', dark: true },
  },
  {
    id: 'obsidian',
    name: 'Obsidian',
    colors: { bg: '#000000', bg2: '#07070a', surface: '#0c0c10', text: '#f5f5f5', muted: '#8b8b95', accent: '#a3e635', accent2: '#38bdf8', danger: '#f43f5e', warning: '#f59e0b', success: '#22c55e', dark: true },
  },
];

export const ACCENTS = ['#7c8cff', '#22d3ee', '#2dd4bf', '#4ade80', '#a3e635', '#facc15', '#fb923c', '#f43f5e', '#f472b6', '#c084fc', '#e4e4e7'];

export function presetById(id: string): ThemePreset {
  return PRESETS.find((p) => p.id === id) ?? PRESETS[0];
}

/** Parses #rgb / #rrggbb into [r, g, b]. */
export function hexToRgb(hex: string): [number, number, number] {
  let h = hex.trim().replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h.slice(0, 6), 16);
  if (Number.isNaN(n)) return [0, 0, 0];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** WCAG relative luminance (0..1). */
export function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

/** Text color that stays readable on top of the given color. */
export function readableOn(hex: string): string {
  return contrastRatio(hex, '#ffffff') >= contrastRatio(hex, '#0b0d17') ? '#ffffff' : '#0b0d17';
}

/** CSS custom properties for a theme (+ optional accent override). */
export function themeVars(c: ThemeColors, accentOverride?: string | null): Record<string, string> {
  const accent = accentOverride || c.accent;
  const rgb = (h: string) => hexToRgb(h).join(' ');
  return {
    '--bg': c.bg,
    '--bg2': c.bg2,
    '--surface': c.surface,
    '--surface-rgb': rgb(c.surface),
    '--text': c.text,
    '--text-rgb': rgb(c.text),
    '--muted': c.muted,
    '--accent': accent,
    '--accent-rgb': rgb(accent),
    '--accent-contrast': readableOn(accent),
    '--accent2': c.accent2,
    '--accent2-rgb': rgb(c.accent2),
    '--danger': c.danger,
    '--danger-rgb': rgb(c.danger),
    '--warning': c.warning,
    '--success': c.success,
    '--chart-cpu': accent,
    '--chart-mem': c.accent2,
    '--chart-disk': c.success,
    '--chart-net': c.warning,
    '--chart-gpu': c.danger,
    'color-scheme': c.dark ? 'dark' : 'light',
  };
}

export function applyTheme(el: HTMLElement, c: ThemeColors, accentOverride?: string | null) {
  for (const [k, v] of Object.entries(themeVars(c, accentOverride))) {
    el.style.setProperty(k, v);
  }
  el.dataset.scheme = c.dark ? 'dark' : 'light';
}
