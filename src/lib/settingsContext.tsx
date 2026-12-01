// React context that holds the settings, persists them through the backend
// (debounced) and exposes an `update` helper.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { getBackend } from './api';
import { DEFAULT_SETTINGS, normalizeSettings, type Settings } from './settings';

interface Ctx {
  settings: Settings;
  loaded: boolean;
  update: (patch: Partial<Settings> | ((s: Settings) => Partial<Settings>)) => void;
  reset: () => void;
}

const SettingsContext = createContext<Ctx>({
  settings: DEFAULT_SETTINGS,
  loaded: false,
  update: () => {},
  reset: () => {},
});

export function SettingsProvider({ children, initial }: { children: ReactNode; initial?: Settings }) {
  const [settings, setSettings] = useState<Settings>(initial ?? DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(!!initial);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(settings);

  useEffect(() => {
    if (initial) return;
    let alive = true;
    getBackend()
      .then((b) => b.loadSettings())
      .then((raw) => {
        if (!alive) return;
        const s = normalizeSettings(raw);
        latest.current = s;
        setSettings(s);
      })
      .catch(() => {})
      .finally(() => alive && setLoaded(true));
    return () => {
      alive = false;
    };
  }, [initial]);

  const persist = useCallback((s: Settings) => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      getBackend()
        .then((b) => b.saveSettings(s as unknown as Record<string, unknown>))
        .catch(() => {});
    }, 250);
  }, []);

  const update = useCallback<Ctx['update']>(
    (patch) => {
      const next = { ...latest.current, ...(typeof patch === 'function' ? patch(latest.current) : patch) };
      latest.current = next;
      setSettings(next);
      persist(next);
    },
    [persist],
  );

  const reset = useCallback(() => {
    latest.current = DEFAULT_SETTINGS;
    setSettings(DEFAULT_SETTINGS);
    persist(DEFAULT_SETTINGS);
  }, [persist]);

  const value = useMemo(() => ({ settings, loaded, update, reset }), [settings, loaded, update, reset]);
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useSettings() {
  return useContext(SettingsContext);
}
