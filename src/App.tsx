import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Background } from './components/Background';
import { Sidebar, TitleBar } from './components/Chrome';
import { PAGES, type PageId } from './lib/pages';
import { ToastProvider } from './components/Toast';
import { getBackend, type Backend } from './lib/api';
import { I18nContext, translator } from './lib/i18n';
import { effectiveAnimation } from './lib/settings';
import { SettingsProvider, useSettings } from './lib/settingsContext';
import { liveStore } from './lib/store';
import { applyTheme, presetById } from './lib/themes';
import { DetailsPage } from './pages/DetailsPage';
import { MiniView } from './pages/MiniView';
import { PerformancePage } from './pages/PerformancePage';
import { ProcessesPage } from './pages/ProcessesPage';
import { ServicesPage } from './pages/ServicesPage';
import { SettingsPage } from './pages/SettingsPage';
import { StartupPage } from './pages/StartupPage';
import { UsersPage } from './pages/UsersPage';

const FONT_FAMILIES: Record<string, string> = {
  inter: "'Inter Variable', 'Segoe UI Variable Text', 'Segoe UI', system-ui, sans-serif",
  manrope: "'Manrope Variable', 'Segoe UI', system-ui, sans-serif",
  grotesk: "'Space Grotesk Variable', 'Segoe UI', system-ui, sans-serif",
  segoe: "'Segoe UI Variable Text', 'Segoe UI', system-ui, sans-serif",
  mono: "'JetBrains Mono Variable', Consolas, monospace",
};

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!mq) return;
    const on = () => setReduced(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return reduced;
}

/** Applies theme/appearance settings to <html> and provides i18n + motion config. */
function Shell({ children }: { children: (backend: Backend | null, animation: ReturnType<typeof effectiveAnimation>) => ReactNode }) {
  const { settings } = useSettings();
  const reduced = usePrefersReducedMotion();
  const animation = effectiveAnimation(settings.animation, reduced);
  const [backend, setBackend] = useState<Backend | null>(null);

  useEffect(() => {
    let off: (() => void) | undefined;
    let alive = true;
    void getBackend().then((b) => {
      if (!alive) return;
      setBackend(b);
      void b.latestSnapshot().then((s) => s && liveStore.get().tick === 0 && liveStore.push(s));
      off = b.onSnapshot((s) => liveStore.push(s));
    });
    return () => {
      alive = false;
      off?.();
    };
  }, []);

  const colors = settings.theme === 'custom' ? settings.customTheme : presetById(settings.theme).colors;
  useEffect(() => {
    const root = document.documentElement;
    applyTheme(root, colors, settings.accent);
    root.style.setProperty('--radius', `${settings.radius}px`);
    root.style.setProperty('--font', FONT_FAMILIES[settings.font]);
    root.style.setProperty('--font-scale', String(settings.fontScale));
    root.style.setProperty('--glass-alpha', String(settings.glass ? settings.glassOpacity : 1));
    root.style.setProperty('--fx', String(settings.background.intensity));
    root.dataset.density = settings.density;
    root.dataset.motion = animation;
    root.dataset.glass = String(settings.glass);
    root.lang = settings.language;
  }, [colors, settings.accent, settings.radius, settings.font, settings.fontScale, settings.glass, settings.glassOpacity, settings.density, settings.background.intensity, settings.language, animation]);

  const i18n = useMemo(() => ({ t: translator(settings.language), lang: settings.language }), [settings.language]);
  return (
    <I18nContext.Provider value={i18n}>
      <MotionConfig reducedMotion={animation === 'none' ? 'always' : 'never'} transition={animation === 'subtle' ? { duration: 0.15 } : undefined}>
        <ToastProvider>{children(backend, animation)}</ToastProvider>
      </MotionConfig>
    </I18nContext.Provider>
  );
}

function MainWindow({ backend, animation }: { backend: Backend | null; animation: ReturnType<typeof effectiveAnimation> }) {
  const { settings } = useSettings();
  const initial = (() => {
    const h = window.location.hash.replace('#', '');
    return (PAGES.some((p) => p.id === h) || h === 'settings' ? h : 'processes') as PageId;
  })();
  const [page, setPage] = useState<PageId>(initial);
  const [query, setQuery] = useState('');
  const [paused, setPaused] = useState(false);
  const [focusPid, setFocusPid] = useState<number | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      } else if (e.ctrlKey && /^[1-6]$/.test(e.key)) {
        e.preventDefault();
        setPage(PAGES[Number(e.key) - 1].id);
      } else if (e.ctrlKey && e.key === ',') {
        e.preventDefault();
        setPage('settings');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const togglePause = () => {
    const next = !paused;
    setPaused(next);
    void backend?.setPaused(next);
  };

  const bodies: Record<PageId, ReactNode> = {
    processes: (
      <ProcessesPage
        query={query}
        onGoDetails={(pid) => {
          setFocusPid(pid);
          setQuery('');
          setPage('details');
        }}
      />
    ),
    performance: <PerformancePage />,
    startup: <StartupPage query={query} />,
    services: <ServicesPage query={query} />,
    users: <UsersPage />,
    details: <DetailsPage key={focusPid ?? 'none'} query={query} focusPid={focusPid} />,
    settings: <SettingsPage />,
  };

  const themeKey = `${settings.theme}-${settings.accent}`;
  return (
    <div className="app">
      <Background bg={settings.background} animation={animation} themeKey={themeKey} />
      <TitleBar ref={searchRef} backend={backend} query={query} onQuery={setQuery} paused={paused} onPause={togglePause} />
      <div className="app-body">
        <Sidebar page={page} onPage={setPage} />
        <main className="content">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={page}
              className="page-wrap"
              initial={{ opacity: 0, y: animation === 'full' ? 10 : 0 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: animation === 'full' ? -6 : 0 }}
              transition={{ duration: animation === 'none' ? 0 : animation === 'subtle' ? 0.12 : 0.22, ease: [0.2, 0.8, 0.2, 1] }}
            >
              {bodies[page]}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
      {backend?.kind === 'mock' && <div className="demo-badge">{translator(settings.language)('common.demo')}</div>}
      {paused && <div className="paused-badge">{translator(settings.language)('title.resume')}…</div>}
    </div>
  );
}

export default function App() {
  const mini = window.location.hash === '#mini';
  useEffect(() => {
    document.body.classList.toggle('is-mini', mini);
  }, [mini]);
  return (
    <SettingsProvider>
      <Shell>{(backend, animation) => (mini ? <MiniView /> : <MainWindow backend={backend} animation={animation} />)}</Shell>
    </SettingsProvider>
  );
}
