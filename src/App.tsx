import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Background } from './components/Background';
import { Sidebar, TitleBar } from './components/Chrome';
import { ReplaceTip } from './components/ReplaceTip';
import { RunTaskDialog } from './components/RunTaskDialog';
import { ShortcutsDialog } from './components/ShortcutsDialog';
import type { PageId } from './lib/pages';
import { ToastProvider } from './components/Toast';
import { getBackend, type Backend } from './lib/api';
import { I18nContext, translator } from './lib/i18n';
import { effectiveAnimation } from './lib/settings';
import { SettingsProvider, useSettings } from './lib/settingsContext';
import { PAGE_ORDER, cyclePage, isTypingTarget, shortcutAction } from './lib/shortcuts';
import { liveStore } from './lib/store';
import type { ReplacementStatus } from './lib/types';
import { applyTheme, presetById } from './lib/themes';
import { AboutPage } from './pages/AboutPage';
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

function initialPage(): PageId {
  const h = window.location.hash.replace('#', '');
  return (PAGE_ORDER as string[]).includes(h) ? (h as PageId) : 'processes';
}

/** Page transition: slide in the direction of travel through the sidebar. */
const pageVariants = {
  enter: ({ dir, animation }: { dir: number; animation: string }) => ({ opacity: 0, x: animation === 'full' ? dir * 18 : 0, y: 0 }),
  center: { opacity: 1, x: 0, y: 0 },
  exit: ({ dir, animation }: { dir: number; animation: string }) => ({ opacity: 0, x: animation === 'full' ? dir * -10 : 0 }),
};

function MainWindow({ backend, animation }: { backend: Backend | null; animation: ReturnType<typeof effectiveAnimation> }) {
  const { settings } = useSettings();
  const [page, setPageState] = useState<PageId>(initialPage);
  const [dir, setDir] = useState(1);
  const [query, setQuery] = useState('');
  const [paused, setPaused] = useState(false);
  const [focusPid, setFocusPid] = useState<number | null>(null);
  const [settingsSection, setSettingsSection] = useState<string | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [runOpen, setRunOpen] = useState(false);
  const [replaceStatus, setReplaceStatus] = useState<ReplacementStatus | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const pageRef = useRef(page);
  const pausedRef = useRef(false);
  useEffect(() => {
    pageRef.current = page;
  }, [page]);

  const setPage = useCallback((next: PageId) => {
    const cur = pageRef.current;
    if (next === cur) return;
    setDir(PAGE_ORDER.indexOf(next) >= PAGE_ORDER.indexOf(cur) ? 1 : -1);
    pageRef.current = next;
    setPageState(next);
  }, []);

  const togglePause = useCallback(() => {
    const next = !pausedRef.current;
    pausedRef.current = next;
    setPaused(next);
    void backend?.setPaused(next);
  }, [backend]);

  useEffect(() => {
    if (!backend) return;
    let alive = true;
    backend
      .taskmgrStatus()
      .then((s) => alive && setReplaceStatus(s))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [backend]);

  const modalOpen = helpOpen || runOpen;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const action = shortcutAction(e, isTypingTarget(e.target));
      if (!action) return;
      // While a dialog is open only its own keys (Esc, Enter) apply.
      if (modalOpen && action.type !== 'help') return;
      e.preventDefault();
      switch (action.type) {
        case 'search':
          if (pageRef.current === 'settings' || pageRef.current === 'about' || pageRef.current === 'performance' || pageRef.current === 'users') setPage('processes');
          requestAnimationFrame(() => {
            searchRef.current?.focus();
            searchRef.current?.select();
          });
          break;
        case 'page':
          setPage(action.page);
          break;
        case 'cycle':
          setPage(cyclePage(pageRef.current, action.dir));
          break;
        case 'help':
          setRunOpen(false);
          setHelpOpen((o) => !o);
          break;
        case 'runTask':
          setRunOpen(true);
          break;
        case 'pause':
          togglePause();
          break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modalOpen, setPage, togglePause]);

  const openReplaceSettings = () => {
    setSettingsSection('replace');
    setPage('settings');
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
    settings: (
      <SettingsPage
        focusSection={settingsSection}
        onSectionShown={() => setSettingsSection(null)}
        onReplaceStatus={setReplaceStatus}
        onOpenAbout={() => setPage('about')}
      />
    ),
    about: <AboutPage onShortcuts={() => setHelpOpen(true)} />,
  };

  const themeKey = `${settings.theme}-${settings.accent}`;
  const t = translator(settings.language);
  return (
    <div className="app">
      <Background bg={settings.background} animation={animation} themeKey={themeKey} />
      <TitleBar
        ref={searchRef}
        backend={backend}
        query={query}
        onQuery={setQuery}
        paused={paused}
        onPause={togglePause}
        onRunTask={() => setRunOpen(true)}
        onShortcuts={() => setHelpOpen(true)}
      />
      <div className="app-body">
        <Sidebar page={page} onPage={setPage} />
        <main className="content">
          <AnimatePresence mode="popLayout" initial={false} custom={{ dir, animation }}>
            <motion.div
              key={page}
              className="page-wrap"
              custom={{ dir, animation }}
              variants={pageVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: animation === 'none' ? 0 : animation === 'subtle' ? 0.12 : 0.24, ease: [0.2, 0.8, 0.2, 1] }}
            >
              {bodies[page]}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
      {backend?.kind === 'mock' && <div className="demo-badge">{t('common.demo')}</div>}
      {paused && <div className="paused-badge">{t('title.resume')}…</div>}
      {page !== 'settings' && <ReplaceTip status={replaceStatus} onSetup={openReplaceSettings} />}
      <ShortcutsDialog open={helpOpen} onClose={() => setHelpOpen(false)} />
      <RunTaskDialog open={runOpen} onClose={() => setRunOpen(false)} />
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
