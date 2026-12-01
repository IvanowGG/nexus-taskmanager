// The data source used by the UI. Inside the Tauri app it talks to the Rust
// backend; in a plain browser (dev preview, screenshots, tests) it falls
// back to a realistic mock so the UI can be explored without Windows APIs.

import type {
  FileMeta,
  KillResult,
  Priority,
  ReplacementStatus,
  ServiceInfo,
  SessionInfo,
  Snapshot,
  StartupItem,
  StartupSource,
  SystemInfo,
} from './types';

export interface Backend {
  readonly kind: 'tauri' | 'mock';
  onSnapshot(cb: (s: Snapshot) => void): () => void;
  latestSnapshot(): Promise<Snapshot | null>;
  systemInfo(): Promise<SystemInfo>;
  loadSettings(): Promise<Record<string, unknown>>;
  saveSettings(value: Record<string, unknown>): Promise<void>;
  setPaused(paused: boolean): Promise<void>;
  endProcess(pid: number, tree: boolean): Promise<KillResult>;
  endProcessElevated(pids: number[]): Promise<void>;
  getPriority(pid: number): Promise<Priority | null>;
  setPriority(pid: number, priority: Priority, elevate: boolean): Promise<void>;
  openFileLocation(path: string): Promise<void>;
  showProperties(path: string): Promise<void>;
  fileMeta(paths: string[]): Promise<Record<string, FileMeta>>;
  listStartup(): Promise<StartupItem[]>;
  setStartupEnabled(source: StartupSource, name: string, enabled: boolean): Promise<void>;
  listServices(): Promise<ServiceInfo[]>;
  controlService(name: string, start: boolean): Promise<void>;
  listSessions(): Promise<SessionInfo[]>;
  taskmgrStatus(): Promise<ReplacementStatus>;
  taskmgrSet(replace: boolean): Promise<ReplacementStatus>;
  /** "Run new task": a program, folder, document or URL, optionally as administrator. */
  runTask(command: string, admin: boolean): Promise<void>;
  /** Opens one of the project's GitHub pages in the default browser. */
  openUrl(url: string): Promise<void>;
  showMain(): Promise<void>;
  hideMini(): Promise<void>;
  quit(): Promise<void>;
  window: WindowControls;
}

export interface WindowControls {
  minimize(): Promise<void>;
  toggleMaximize(): Promise<void>;
  close(): Promise<void>;
  isMaximized(): Promise<boolean>;
  onResized(cb: () => void): () => void;
}

export function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

/** Errors from Tauri commands arrive as strings or `{ message }` objects. */
export function errorMessage(e: unknown): string {
  if (typeof e === 'string') return e;
  if (e && typeof e === 'object' && 'message' in e) return String((e as { message: unknown }).message);
  return String(e);
}

async function createTauriBackend(): Promise<Backend> {
  const { invoke } = await import('@tauri-apps/api/core');
  const { listen } = await import('@tauri-apps/api/event');
  const { getCurrentWindow } = await import('@tauri-apps/api/window');
  const win = getCurrentWindow();
  return {
    kind: 'tauri',
    onSnapshot(cb) {
      let unlisten: (() => void) | null = null;
      let cancelled = false;
      listen<Snapshot>('snapshot', (e) => cb(e.payload)).then((u) => {
        if (cancelled) u();
        else unlisten = u;
      });
      return () => {
        cancelled = true;
        unlisten?.();
      };
    },
    latestSnapshot: () => invoke('latest_snapshot'),
    systemInfo: () => invoke('system_info'),
    loadSettings: () => invoke('load_settings'),
    saveSettings: (value) => invoke('save_settings', { value }),
    setPaused: (paused) => invoke('set_paused', { paused }),
    endProcess: (pid, tree) => invoke('end_process', { pid, tree }),
    endProcessElevated: (pids) => invoke('end_process_elevated', { pids }),
    getPriority: (pid) => invoke('get_priority', { pid }),
    setPriority: (pid, priority, elevate) => invoke('set_priority', { pid, priority, elevate }),
    openFileLocation: (path) => invoke('open_file_location', { path }),
    showProperties: (path) => invoke('show_properties', { path }),
    fileMeta: (paths) => invoke('file_meta', { paths }),
    listStartup: () => invoke('list_startup'),
    setStartupEnabled: (source, name, enabled) => invoke('set_startup_enabled', { source, name, enabled }),
    listServices: () => invoke('list_services'),
    controlService: (name, start) => invoke('control_service', { name, start }),
    listSessions: () => invoke('list_sessions'),
    taskmgrStatus: () => invoke('taskmgr_status'),
    taskmgrSet: (replace) => invoke('taskmgr_set', { replace }),
    runTask: (command, admin) => invoke('run_task', { command, admin }),
    openUrl: (url) => invoke('open_url', { url }),
    showMain: () => invoke('show_main'),
    hideMini: () => invoke('hide_mini'),
    quit: () => invoke('quit_app'),
    window: {
      minimize: () => win.minimize(),
      toggleMaximize: () => win.toggleMaximize(),
      close: () => win.close(),
      isMaximized: () => win.isMaximized(),
      onResized(cb) {
        let un: (() => void) | null = null;
        win.onResized(() => cb()).then((u) => (un = u));
        return () => un?.();
      },
    },
  };
}

let backendPromise: Promise<Backend> | null = null;

export function getBackend(): Promise<Backend> {
  if (!backendPromise) {
    backendPromise = isTauri()
      ? createTauriBackend()
      : import('./mock').then((m) => m.createMockBackend());
  }
  return backendPromise;
}

/** For tests: replace the backend. */
export function setBackend(b: Backend) {
  backendPromise = Promise.resolve(b);
}
