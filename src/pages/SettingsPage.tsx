import { motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { Icon, type IconName } from '../components/Icon';
import { Keys } from '../components/ShortcutsDialog';
import { useToast } from '../components/Toast';
import { Row, Segmented, Slider, Toggle } from '../components/controls';
import { errorMessage, getBackend } from '../lib/api';
import { useT, type MessageKey } from '../lib/i18n';
import {
  DETAILS_COLUMNS,
  PROCESS_COLUMNS,
  REFRESH_CHOICES,
  hotkeyFromEvent,
  type AnimationLevel,
  type BackgroundKind,
  type Density,
  type FontId,
  type Language,
} from '../lib/settings';
import { useSettings } from '../lib/settingsContext';
import { describeReplacement } from '../lib/replace';
import { ACCENTS, PRESETS, presetById, type ThemeColors } from '../lib/themes';
import type { ReplacementStatus, SystemInfo } from '../lib/types';

const FONTS: { id: FontId; label: string; family: string }[] = [
  { id: 'inter', label: 'Inter', family: "'Inter Variable'" },
  { id: 'manrope', label: 'Manrope', family: "'Manrope Variable'" },
  { id: 'grotesk', label: 'Space Grotesk', family: "'Space Grotesk Variable'" },
  { id: 'segoe', label: 'Segoe UI', family: "'Segoe UI Variable Text', 'Segoe UI'" },
  { id: 'mono', label: 'JetBrains Mono', family: "'JetBrains Mono Variable'" },
];

const BACKGROUNDS: { id: BackgroundKind; icon: IconName }[] = [
  { id: 'none', icon: 'maximize' },
  { id: 'gradient', icon: 'palette' },
  { id: 'aurora', icon: 'sparkles' },
  { id: 'mesh', icon: 'layers' },
  { id: 'particles', icon: 'globe' },
  { id: 'image', icon: 'image' },
];

const COLOR_KEYS: (keyof Omit<ThemeColors, 'dark'>)[] = ['bg', 'bg2', 'surface', 'text', 'muted', 'accent', 'accent2', 'danger', 'warning', 'success'];

/** Reads an image file and downscales it so settings stay small. */
async function loadImage(file: File, maxSide = 1920): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej(new Error('Not an image'));
      img.src = url;
    });
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function Section({ id, icon, title, flash, children }: { id: string; icon: IconName; title: string; flash?: boolean; children: React.ReactNode }) {
  return (
    <section id={id} className={`card set-section${flash ? ' flash' : ''}`}>
      <h2>
        <span className="set-icon">
          <Icon name={icon} size={16} />
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}

function ThemeCard({ id, name, colors, active, onClick }: { id: string; name: string; colors: ThemeColors; active: boolean; onClick: () => void }) {
  return (
    <button className={`theme-card${active ? ' active' : ''}`} onClick={onClick} aria-pressed={active} data-theme-id={id}>
      <span className="theme-preview" style={{ background: `linear-gradient(135deg, ${colors.bg}, ${colors.bg2})` }}>
        <span className="tp-panel" style={{ background: colors.surface }}>
          <span className="tp-line" style={{ background: colors.text }} />
          <span className="tp-line short" style={{ background: colors.muted }} />
          <span className="tp-bars">
            <i style={{ background: colors.accent, height: '70%' }} />
            <i style={{ background: colors.accent2, height: '45%' }} />
            <i style={{ background: colors.accent, height: '90%' }} />
            <i style={{ background: colors.success, height: '35%' }} />
          </span>
        </span>
      </span>
      <span className="theme-name">
        {active && <Icon name="check" size={13} />} {name}
      </span>
    </button>
  );
}

function HotkeyInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useT();
  const [recording, setRecording] = useState(false);
  return (
    <div className="hotkey">
      <button
        className={`kbd-input${recording ? ' recording' : ''}`}
        onClick={() => setRecording(true)}
        onBlur={() => setRecording(false)}
        onKeyDown={(e) => {
          if (!recording) return;
          e.preventDefault();
          if (e.key === 'Escape') return setRecording(false);
          if (e.key === 'Backspace' || e.key === 'Delete') {
            onChange('');
            return setRecording(false);
          }
          const hk = hotkeyFromEvent(e);
          if (hk) {
            onChange(hk);
            setRecording(false);
          }
        }}
      >
        <Icon name="keyboard" size={15} />
        {recording ? t('set.hotkeyRecording') : value ? value.split('+').map((k) => <kbd key={k}>{k}</kbd>) : t('set.hotkeyNone')}
      </button>
      {value && (
        <button className="icon-btn" aria-label={t('set.hotkeyNone')} onClick={() => onChange('')}>
          <Icon name="close" size={14} />
        </button>
      )}
    </div>
  );
}

function ReplaceCard({ info, onStatus }: { info: SystemInfo | null; onStatus?: (s: ReplacementStatus) => void }) {
  const { t } = useT();
  const toast = useToast();
  const { update } = useSettings();
  const [status, setStatus] = useState<ReplacementStatus | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    getBackend()
      .then((b) => b.taskmgrStatus())
      .then(setStatus)
      .catch((e) => toast(errorMessage(e), 'error'));
  }, [toast]);

  const set = async (replace: boolean) => {
    setBusy(true);
    try {
      const b = await getBackend();
      const s = await b.taskmgrSet(replace);
      setStatus(s);
      onStatus?.(s);
      if (replace) update({ replaceTipDismissed: true });
      toast(replace ? t('set.replaceDone') : t('set.restoreDone'), 'success');
    } catch (e) {
      const msg = errorMessage(e);
      toast(msg.includes('cancel') ? t('err.cancelled') : msg, 'error');
    } finally {
      setBusy(false);
    }
  };

  const view = describeReplacement(status);
  return (
    <>
      <p className="muted">{t('set.replaceHint')}</p>
      <motion.div key={view.tone} className={`replace-status tone-${view.tone}`} role="status" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }}>
        <span className="replace-keys" aria-hidden="true">
          <Keys combo={['Ctrl', 'Shift', 'Esc']} />
        </span>
        <div className="replace-text">
          <span className="replace-badge">
            <span className="pulse-dot" />
            {t(view.badge)}
            {status?.state === 'other' && <b className="replace-tool">{status.name}</b>}
          </span>
          <span className="muted small">{t(view.detail, view.vars)}</span>
          {status?.state === 'other' && (
            <code className="replace-cmd" title={t('set.replace.command')}>
              {status.command}
            </code>
          )}
        </div>
      </motion.div>
      <div className="replace-actions">
        <button className="btn btn-primary" disabled={busy || !view.canReplace} onClick={() => void set(true)}>
          <Icon name="shield" size={15} /> {t(view.replaceLabel, view.vars)}
        </button>
        <button className="btn" disabled={busy || !view.canRestore} onClick={() => void set(false)}>
          <Icon name="refresh" size={15} /> {t('set.restoreBtn')}
        </button>
      </div>
      {!info?.elevated && (
        <p className="muted small replace-uac">
          <Icon name="shield" size={13} /> {t('set.replaceUac')}
        </p>
      )}
      <details className="how">
        <summary>{t('set.replaceHow')}</summary>
        <p className="muted small">{t('set.replaceHowBody')}</p>
        <p className="muted small">{t('set.manualRevert')}</p>
        <pre>reg delete "HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Image File Execution Options\taskmgr.exe" /v Debugger /f</pre>
      </details>
    </>
  );
}

export interface SettingsPageProps {
  /** Section to scroll to when the page opens (e.g. "replace" from the first-run tip). */
  focusSection?: string | null;
  onSectionShown?: () => void;
  onReplaceStatus?: (s: ReplacementStatus) => void;
  onOpenAbout?: () => void;
}

export function SettingsPage({ focusSection, onSectionShown, onReplaceStatus, onOpenAbout }: SettingsPageProps = {}) {
  const { t } = useT();
  const toast = useToast();
  const { settings, update, reset } = useSettings();
  const [info, setInfo] = useState<SystemInfo | null>(null);
  const [activeSection, setActiveSection] = useState('appearance');
  const [flash, setFlash] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  useEffect(() => {
    getBackend()
      .then((b) => b.systemInfo())
      .then(setInfo)
      .catch(() => {});
  }, []);

  // Jump to a requested section (and briefly highlight it).
  useEffect(() => {
    if (!focusSection) return;
    const id = setTimeout(() => {
      document.getElementById(focusSection)?.scrollIntoView({ behavior: 'auto', block: 'start' });
      setFlash(focusSection);
      onSectionShown?.();
    }, 80);
    return () => clearTimeout(id);
  }, [focusSection, onSectionShown]);
  useEffect(() => {
    if (!flash) return;
    const off = setTimeout(() => setFlash(null), 1800);
    return () => clearTimeout(off);
  }, [flash]);

  // Highlight the section in view in the side navigation: the last section
  // whose top has scrolled past the upper third of the page (or the last one
  // when scrolled to the bottom).
  useEffect(() => {
    const root = pageRef.current;
    if (!root) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const sections = Array.from(root.querySelectorAll<HTMLElement>('section.set-section'));
      if (!sections.length) return;
      const top = root.getBoundingClientRect().top + root.clientHeight / 3;
      const atBottom = root.scrollTop + root.clientHeight >= root.scrollHeight - 4;
      let current = sections[0].id;
      for (const s of sections) if (s.getBoundingClientRect().top <= top) current = s.id;
      setActiveSection(atBottom && root.scrollTop > 0 ? sections[sections.length - 1].id : current);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    root.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      root.removeEventListener('scroll', onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  const current = settings.theme === 'custom' ? settings.customTheme : presetById(settings.theme).colors;
  const bg = settings.background;
  const setBg = (patch: Partial<typeof bg>) => update((s) => ({ background: { ...s.background, ...patch } }));
  const refreshLabel: Record<number, MessageKey> = { 500: 'set.refresh.fast', 1000: 'set.refresh.normal', 2000: 'set.refresh.slow', 5000: 'set.refresh.veryslow' };
  const nav: [string, IconName, MessageKey][] = [
    ['appearance', 'palette', 'set.appearance'],
    ['background', 'image', 'set.background'],
    ['motion', 'sparkles', 'set.motion'],
    ['behavior', 'settings', 'set.behavior'],
    ['columns', 'columns', 'set.columns'],
    ['replace', 'shield', 'set.replace'],
    ['maintenance', 'refresh', 'set.maintenance'],
  ];

  return (
    <div className="page page-settings" ref={pageRef}>
      <header className="page-head">
        <div>
          <h1>{t('set.title')}</h1>
          <p className="muted">{info ? t('set.version', { v: info.appVersion }) : ''}</p>
        </div>
      </header>
      <div className="settings-layout">
        <nav className="settings-nav">
          {nav.map(([id, icon, key]) => (
            <a key={id} href={`#${id}`} className={activeSection === id ? 'active' : undefined} aria-current={activeSection === id ? 'true' : undefined} onClick={(e) => {
              e.preventDefault();
              setActiveSection(id);
              document.getElementById(id)?.scrollIntoView({ behavior: settings.animation === 'none' ? 'auto' : 'smooth', block: 'start' });
            }}>
              <Icon name={icon} size={15} /> {t(key)}
            </a>
          ))}
        </nav>
        <div className="settings-body">
          <Section id="appearance" icon="palette" title={t('set.appearance')}>
            <h3 className="set-sub">{t('set.theme')}</h3>
            <div className="theme-grid">
              {PRESETS.map((p) => (
                <ThemeCard key={p.id} id={p.id} name={p.name} colors={p.colors} active={settings.theme === p.id} onClick={() => update({ theme: p.id })} />
              ))}
              <ThemeCard id="custom" name={t('set.custom')} colors={settings.customTheme} active={settings.theme === 'custom'} onClick={() => update({ theme: 'custom' })} />
            </div>
            {settings.theme === 'custom' && (
              <motion.div className="custom-builder" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }}>
                <div className="builder-head">
                  <div>
                    <b>{t('set.customBuilder')}</b>
                    <p className="muted small">{t('set.customHint')}</p>
                  </div>
                  <select
                    className="select"
                    value=""
                    aria-label={t('set.copyCurrent')}
                    onChange={(e) => e.target.value && update({ customTheme: { ...presetById(e.target.value).colors } })}
                  >
                    <option value="">{t('set.copyCurrent')}…</option>
                    {PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="color-grid">
                  {COLOR_KEYS.map((k) => (
                    <label key={k} className="color-field">
                      <input
                        type="color"
                        value={settings.customTheme[k]}
                        onChange={(e) => update((s) => ({ customTheme: { ...s.customTheme, [k]: e.target.value } }))}
                      />
                      <span>
                        {t(`set.color.${k}` as MessageKey)}
                        <code>{settings.customTheme[k]}</code>
                      </span>
                    </label>
                  ))}
                </div>
                <Row title={t('set.darkScheme')}>
                  <Toggle checked={settings.customTheme.dark} label={t('set.darkScheme')} onChange={(v) => update((s) => ({ customTheme: { ...s.customTheme, dark: v } }))} />
                </Row>
              </motion.div>
            )}
            <Row title={t('set.accent')}>
              <div className="swatches">
                <button className={`swatch theme-swatch${settings.accent == null ? ' active' : ''}`} style={{ background: current.accent }} title={t('set.accentTheme')} aria-label={t('set.accentTheme')} onClick={() => update({ accent: null })}>
                  <Icon name="palette" size={12} />
                </button>
                {ACCENTS.map((a) => (
                  <button key={a} className={`swatch${settings.accent === a ? ' active' : ''}`} style={{ background: a }} aria-label={a} onClick={() => update({ accent: a })} />
                ))}
                <label className="swatch custom-swatch" title="Custom">
                  <input type="color" value={settings.accent ?? current.accent} onChange={(e) => update({ accent: e.target.value })} aria-label="Custom accent" />
                </label>
              </div>
            </Row>
            <Row title={t('set.font')}>
              <div className="font-list">
                {FONTS.map((f) => (
                  <button key={f.id} className={`font-chip${settings.font === f.id ? ' active' : ''}`} style={{ fontFamily: f.family }} onClick={() => update({ font: f.id })}>
                    {f.label}
                  </button>
                ))}
              </div>
            </Row>
            <Row title={t('set.fontScale')}>
              <Slider value={settings.fontScale} min={0.85} max={1.2} step={0.05} label={t('set.fontScale')} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => update({ fontScale: v })} />
            </Row>
            <Row title={t('set.density')}>
              <Segmented<Density>
                label={t('set.density')}
                layoutId="density"
                value={settings.density}
                onChange={(v) => update({ density: v })}
                options={(['compact', 'comfortable', 'spacious'] as Density[]).map((d) => ({ value: d, label: t(`set.density.${d}`) }))}
              />
            </Row>
            <Row title={t('set.radius')}>
              <Slider value={settings.radius} min={0} max={24} step={1} label={t('set.radius')} format={(v) => `${v}px`} onChange={(v) => update({ radius: v })} />
            </Row>
            <Row title={t('set.glass')} hint={t('set.glassHint')}>
              <Toggle checked={settings.glass} label={t('set.glass')} onChange={(v) => update({ glass: v })} />
            </Row>
            {settings.glass && (
              <Row title={t('set.glassOpacity')}>
                <Slider value={settings.glassOpacity} min={0.2} max={1} step={0.02} label={t('set.glassOpacity')} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => update({ glassOpacity: v })} />
              </Row>
            )}
            <Row title={t('set.language')}>
              <Segmented<Language>
                label={t('set.language')}
                layoutId="lang"
                value={settings.language}
                onChange={(v) => update({ language: v })}
                options={[
                  { value: 'en', label: 'English' },
                  { value: 'bg', label: 'Български' },
                ]}
              />
            </Row>
          </Section>

          <Section id="background" icon="image" title={t('set.background')}>
            <div className="bg-grid">
              {BACKGROUNDS.map((b) => (
                <button key={b.id} className={`bg-tile bg-tile-${b.id}${bg.kind === b.id ? ' active' : ''}`} onClick={() => (b.id === 'image' && !bg.image ? fileRef.current?.click() : setBg({ kind: b.id }))}>
                  <span className="bg-tile-preview">
                    <Icon name={b.icon} size={18} />
                  </span>
                  {t(`set.bg.${b.id}` as MessageKey)}
                </button>
              ))}
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              hidden
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                try {
                  setBg({ kind: 'image', image: await loadImage(f) });
                } catch (err) {
                  toast(errorMessage(err), 'error');
                }
              }}
            />
            {bg.kind === 'image' && (
              <>
                <Row title={t('set.bg.image')}>
                  <button className="btn" onClick={() => fileRef.current?.click()}>
                    <Icon name="folder" size={15} /> {t('set.bg.choose')}
                  </button>
                </Row>
                <Row title={t('set.bg.blur')}>
                  <Slider value={bg.blur} min={0} max={40} step={1} label={t('set.bg.blur')} format={(v) => `${v}px`} onChange={(v) => setBg({ blur: v })} />
                </Row>
                <Row title={t('set.bg.dim')}>
                  <Slider value={bg.dim} min={0} max={0.9} step={0.05} label={t('set.bg.dim')} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => setBg({ dim: v })} />
                </Row>
              </>
            )}
            {['aurora', 'mesh', 'particles', 'gradient'].includes(bg.kind) && (
              <Row title={t('set.bg.intensity')}>
                <Slider value={bg.intensity} min={0} max={1} step={0.05} label={t('set.bg.intensity')} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => setBg({ intensity: v })} />
              </Row>
            )}
          </Section>

          <Section id="motion" icon="sparkles" title={t('set.motion')}>
            <Row title={t('set.anim')} hint={reduced ? t('set.reducedMotion') : undefined}>
              <Segmented<AnimationLevel>
                label={t('set.anim')}
                layoutId="anim"
                value={settings.animation}
                onChange={(v) => update({ animation: v })}
                options={(['none', 'subtle', 'full'] as AnimationLevel[]).map((a) => ({ value: a, label: t(`set.anim.${a}`) }))}
              />
            </Row>
            <Row title={t('set.history')}>
              <Segmented<number>
                label={t('set.history')}
                layoutId="hist"
                value={settings.historySeconds}
                onChange={(v) => update({ historySeconds: v })}
                options={[30, 60, 120, 300, 600].map((s) => ({ value: s, label: s < 60 ? t('perf.secondsShort', { n: s }) : t('perf.minutesShort', { n: s / 60 }) }))}
              />
            </Row>
          </Section>

          <Section id="behavior" icon="settings" title={t('set.behavior')}>
            <Row title={t('set.refresh')}>
              <Segmented<number>
                label={t('set.refresh')}
                layoutId="refresh"
                value={settings.refreshMs}
                onChange={(v) => update({ refreshMs: v })}
                options={REFRESH_CHOICES.map((ms) => ({ value: ms, label: `${t(refreshLabel[ms])} · ${ms / 1000}s` }))}
              />
            </Row>
            <Row title={t('set.hotkey')} hint={t('set.hotkeyHint')}>
              <HotkeyInput value={settings.hotkey} onChange={(v) => update({ hotkey: v })} />
            </Row>
            {(
              [
                ['alwaysOnTop', 'set.alwaysOnTop'],
                ['startMinimized', 'set.startMinimized'],
                ['closeToTray', 'set.closeToTray'],
                ['launchAtLogin', 'set.launchAtLogin'],
                ['confirmEndTask', 'set.confirmEnd'],
                ['heatmap', 'set.heatmap'],
              ] as const
            ).map(([k, label]) => (
              <Row key={k} title={t(label)}>
                <Toggle checked={settings[k]} label={t(label)} onChange={(v) => update({ [k]: v })} />
              </Row>
            ))}
          </Section>

          <Section id="columns" icon="columns" title={t('set.columns')}>
            <div className="chips">
              {PROCESS_COLUMNS.map((c) => {
                const on = settings.columns.includes(c);
                return (
                  <button
                    key={c}
                    className={`chip${on ? ' on' : ''}`}
                    aria-pressed={on}
                    onClick={() => update((s) => ({ columns: on ? s.columns.filter((x) => x !== c) : PROCESS_COLUMNS.filter((x) => x === c || s.columns.includes(x)) }))}
                  >
                    {on && <Icon name="check" size={13} />} {t(`col.${c}`)}
                  </button>
                );
              })}
            </div>
            <h3 className="set-sub">{t('set.detailsColumns')}</h3>
            <div className="chips">
              {DETAILS_COLUMNS.map((c) => {
                const on = settings.detailsColumns.includes(c);
                return (
                  <button
                    key={c}
                    className={`chip${on ? ' on' : ''}`}
                    aria-pressed={on}
                    onClick={() =>
                      update((s) => ({ detailsColumns: on ? s.detailsColumns.filter((x) => x !== c) : DETAILS_COLUMNS.filter((x) => x === c || s.detailsColumns.includes(x)) }))
                    }
                  >
                    {on && <Icon name="check" size={13} />} {t(`col.${c}`)}
                  </button>
                );
              })}
            </div>
          </Section>

          <Section id="replace" icon="shield" title={t('set.replace')} flash={flash === 'replace'}>
            <ReplaceCard info={info} onStatus={onReplaceStatus} />
          </Section>

          <Section id="maintenance" icon="refresh" title={t('set.maintenance')}>
            <div className="maintenance">
              <button
                className="btn danger-soft"
                onClick={() => {
                  reset();
                  toast(t('set.resetDone'), 'success');
                }}
              >
                <Icon name="refresh" size={15} /> {t('set.reset')}
              </button>
              {onOpenAbout && (
                <button className="btn" onClick={onOpenAbout}>
                  <Icon name="info" size={15} /> {t('set.openAbout')}
                </button>
              )}
            </div>
          </Section>
        </div>
      </div>
    </div>
  );
}
