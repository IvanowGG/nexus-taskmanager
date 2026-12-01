// A believable, deterministic-ish fake system used when the UI runs outside
// Tauri (browser preview, theme screenshots, component tests). App names are
// fictional; system process names mirror a typical Windows install.

import type { Backend } from './api';
import type {
  FileMeta,
  ProcessKind,
  ProcessRow,
  ReplacementStatus,
  ServiceInfo,
  Snapshot,
  StartupItem,
  StartupSource,
  SystemInfo,
} from './types';

const GB = 1024 ** 3;
const MB = 1024 ** 2;

interface Proto {
  name: string;
  exe: string;
  desc: string;
  kind: ProcessKind;
  user: string;
  count: number;
  cpu: number;
  mem: number;
  title?: string;
  net?: number;
  gpu?: number;
}

const PROTOS: Proto[] = [
  { name: 'lumen.exe', exe: 'C:\\Program Files\\Lumen\\lumen.exe', desc: 'Lumen Browser', kind: 'app', user: 'alex', count: 9, cpu: 6, mem: 380 * MB, title: 'Lumen — Weather radar', net: 14, gpu: 4 },
  { name: 'codeforge.exe', exe: 'C:\\Users\\alex\\AppData\\Local\\Programs\\Codeforge\\codeforge.exe', desc: 'Codeforge Editor', kind: 'app', user: 'alex', count: 6, cpu: 4, mem: 290 * MB, title: 'nexus-taskmanager — Codeforge', net: 3 },
  { name: 'orbitchat.exe', exe: 'C:\\Users\\alex\\AppData\\Local\\Orbit\\orbitchat.exe', desc: 'Orbit Chat', kind: 'app', user: 'alex', count: 4, cpu: 1.5, mem: 210 * MB, title: 'Orbit Chat', net: 6 },
  { name: 'tunebox.exe', exe: 'C:\\Program Files\\Tunebox\\tunebox.exe', desc: 'Tunebox Music', kind: 'app', user: 'alex', count: 3, cpu: 1.2, mem: 160 * MB, title: 'Tunebox — Night Drive', net: 2 },
  { name: 'pixelstudio.exe', exe: 'C:\\Program Files\\Pixel Studio\\pixelstudio.exe', desc: 'Pixel Studio', kind: 'app', user: 'alex', count: 1, cpu: 9, mem: 720 * MB, title: 'poster-final.pxs', gpu: 18 },
  { name: 'nexus-taskmanager.exe', exe: 'C:\\Users\\alex\\AppData\\Local\\Nexus Task Manager\\nexus-taskmanager.exe', desc: 'Nexus Task Manager', kind: 'app', user: 'alex', count: 1, cpu: 0.8, mem: 64 * MB, title: 'Nexus Task Manager' },
  { name: 'explorer.exe', exe: 'C:\\Windows\\explorer.exe', desc: 'Windows Explorer', kind: 'app', user: 'alex', count: 1, cpu: 0.4, mem: 140 * MB, title: 'Downloads' },
  { name: 'terminal.exe', exe: 'C:\\Program Files\\Terminal\\terminal.exe', desc: 'Terminal', kind: 'app', user: 'alex', count: 2, cpu: 0.3, mem: 72 * MB, title: 'pwsh' },
  { name: 'cloudsync.exe', exe: 'C:\\Program Files\\CloudSync\\cloudsync.exe', desc: 'CloudSync', kind: 'background', user: 'alex', count: 1, cpu: 0.4, mem: 88 * MB, net: 5 },
  { name: 'containerd-desktop.exe', exe: 'C:\\Program Files\\Containers\\containerd-desktop.exe', desc: 'Container Desktop', kind: 'background', user: 'alex', count: 3, cpu: 1.1, mem: 260 * MB, net: 4 },
  { name: 'audioservice.exe', exe: 'C:\\Program Files\\Audio\\audioservice.exe', desc: 'Audio Control Service', kind: 'background', user: 'alex', count: 1, cpu: 0.1, mem: 12 * MB },
  { name: 'gpuhelper.exe', exe: 'C:\\Program Files\\GPU Tools\\gpuhelper.exe', desc: 'GPU Helper', kind: 'background', user: 'SYSTEM', count: 2, cpu: 0.2, mem: 40 * MB, gpu: 1 },
  { name: 'updater.exe', exe: 'C:\\Program Files (x86)\\Updater\\updater.exe', desc: 'Update Service', kind: 'background', user: 'SYSTEM', count: 1, cpu: 0, mem: 8 * MB },
  { name: 'svchost.exe', exe: 'C:\\Windows\\System32\\svchost.exe', desc: 'Host Process for Windows Services', kind: 'windows', user: 'SYSTEM', count: 22, cpu: 0.15, mem: 18 * MB, net: 1 },
  { name: 'dwm.exe', exe: 'C:\\Windows\\System32\\dwm.exe', desc: 'Desktop Window Manager', kind: 'windows', user: 'DWM-1', count: 1, cpu: 1.6, mem: 120 * MB, gpu: 6 },
  { name: 'csrss.exe', exe: 'C:\\Windows\\System32\\csrss.exe', desc: 'Client Server Runtime Process', kind: 'windows', user: 'SYSTEM', count: 2, cpu: 0.2, mem: 6 * MB },
  { name: 'lsass.exe', exe: 'C:\\Windows\\System32\\lsass.exe', desc: 'Local Security Authority Process', kind: 'windows', user: 'SYSTEM', count: 1, cpu: 0.1, mem: 14 * MB },
  { name: 'services.exe', exe: 'C:\\Windows\\System32\\services.exe', desc: 'Services and Controller app', kind: 'windows', user: 'SYSTEM', count: 1, cpu: 0.1, mem: 9 * MB },
  { name: 'winlogon.exe', exe: 'C:\\Windows\\System32\\winlogon.exe', desc: 'Windows Logon Application', kind: 'windows', user: 'SYSTEM', count: 1, cpu: 0, mem: 7 * MB },
  { name: 'SearchHost.exe', exe: 'C:\\Windows\\SystemApps\\SearchHost.exe', desc: 'Search', kind: 'windows', user: 'alex', count: 1, cpu: 0.1, mem: 95 * MB },
  { name: 'fontdrvhost.exe', exe: 'C:\\Windows\\System32\\fontdrvhost.exe', desc: 'Usermode Font Driver Host', kind: 'windows', user: 'UMFD-0', count: 2, cpu: 0, mem: 4 * MB },
  { name: 'Registry', exe: '', desc: 'Registry', kind: 'windows', user: 'SYSTEM', count: 1, cpu: 0, mem: 60 * MB },
  { name: 'System', exe: '', desc: 'System', kind: 'windows', user: 'SYSTEM', count: 1, cpu: 0.6, mem: 0.1 * MB },
];

function rand(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

const CORES = 16;

export function makeMockProcesses(): ProcessRow[] {
  const r = rand(7);
  const rows: ProcessRow[] = [];
  let pid = 400;
  const now = Math.floor(Date.now() / 1000);
  for (const p of PROTOS) {
    let parent: number | null = p.kind === 'windows' ? 4 : 3120;
    for (let i = 0; i < p.count; i++) {
      pid += 4 + Math.floor(r() * 300);
      const run = 600 + Math.floor(r() * 50000);
      rows.push({
        pid: p.name === 'System' ? 4 : pid,
        ppid: p.name === 'System' ? null : parent,
        name: p.name,
        exe: p.exe || null,
        cmd: p.exe ? `"${p.exe}"${i > 0 ? ` --type=worker --id=${i}` : ''}` : '',
        cpu: p.cpu * (i === 0 ? 1 : 0.35),
        memory: Math.round(p.mem * (i === 0 ? 1 : 0.4 + r() * 0.4)),
        virtualMemory: Math.round(p.mem * 2.4),
        diskReadBps: 0,
        diskWriteBps: 0,
        gpu: p.gpu ? p.gpu * (i === 0 ? 1 : 0.2) : 0,
        gpuMemory: p.gpu ? 180 * MB : null,
        connections: p.net ? Math.round(p.net * (i === 0 ? 1 : 0.3)) : 0,
        status: 'running',
        user: p.user,
        session: p.user === 'SYSTEM' ? 0 : 1,
        startTime: now - run,
        runTime: run,
        windowTitle: i === 0 && p.title ? p.title : null,
        kind: i === 0 ? p.kind : p.kind === 'app' ? 'background' : p.kind,
      });
      if (i === 0 && p.count > 1 && p.kind !== 'windows') parent = rows[rows.length - 1].pid;
    }
  }
  // the shell everything hangs off
  const explorer = rows.find((x) => x.name === 'explorer.exe');
  if (explorer) {
    explorer.pid = 3120;
    explorer.ppid = 2990;
  }
  return rows;
}

function wave(t: number, period: number, phase = 0) {
  return (Math.sin((t / period) * Math.PI * 2 + phase) + 1) / 2;
}

export function makeMockSnapshot(tick: number, base: ProcessRow[], elapsedMs = 1000): Snapshot {
  const t = tick;
  const r = rand(tick * 31 + 11);
  const cores = Array.from({ length: CORES }, (_, i) =>
    Math.min(100, 4 + 38 * wave(t + i * 3, 23 + i, i) * wave(t, 61) + r() * 14 + (i % 5 === 0 ? 18 * wave(t, 9) : 0)),
  );
  const total = cores.reduce((a, b) => a + b, 0) / CORES;
  const memTotal = 32 * GB;
  const memUsed = 14.2 * GB + 2.1 * GB * wave(t, 140) + r() * 0.1 * GB;
  const processes = base.map((p, i) => {
    const jitter = r();
    const cpu = Math.max(0, p.cpu * (0.4 + 1.4 * wave(t + i * 7, 17 + (i % 9))) + (jitter > 0.97 ? 6 * jitter : 0));
    const io = p.kind === 'windows' ? 0.2 : 1;
    return {
      ...p,
      cpu: Math.min(100, cpu),
      memory: Math.round(p.memory * (0.97 + 0.06 * wave(t + i, 40))),
      diskReadBps: jitter > 0.8 ? Math.round(jitter * 2.4 * MB * io) : 0,
      diskWriteBps: jitter > 0.85 ? Math.round(jitter * 1.1 * MB * io) : 0,
      gpu: p.gpu ? Math.min(100, p.gpu * (0.5 + wave(t + i, 13))) : p.gpu,
      runTime: p.runTime + t,
    };
  });
  return {
    ts: Date.now(),
    elapsedMs,
    cpu: { total, cores, freqMhz: 4200 + Math.round(600 * wave(t, 19)) },
    memory: { total: memTotal, used: memUsed, available: memTotal - memUsed, swapTotal: 8 * GB, swapUsed: 1.3 * GB },
    disks: [
      { id: '0 C:', index: 0, letters: ['C:'], active: 3 + 28 * wave(t, 21) * wave(t, 7), readBps: 18 * MB * wave(t, 11), writeBps: 6 * MB * wave(t, 15, 1) },
      { id: '1 D:', index: 1, letters: ['D:'], active: 1 + 6 * wave(t, 33), readBps: 2 * MB * wave(t, 29), writeBps: 0.4 * MB * wave(t, 37) },
    ],
    network: [
      { name: 'Ethernet', rxBps: 3.2 * MB * wave(t, 13) * wave(t, 5) + 40000, txBps: 0.6 * MB * wave(t, 17, 2) + 12000, rxTotal: 48 * GB, txTotal: 6 * GB, linkSpeed: 1_000_000_000, ips: ['192.168.1.24'] },
      { name: 'Wi-Fi', rxBps: 22000 * wave(t, 9), txBps: 8000 * wave(t, 11), rxTotal: 2 * GB, txTotal: 0.4 * GB, linkSpeed: 866_000_000, ips: [] },
    ],
    gpus: [{ name: 'Graphics Adapter RX 9000', vendor: 'Example', usage: 6 + 30 * wave(t, 27) * wave(t, 8), memUsed: 3.1 * GB + 0.4 * GB * wave(t, 50), memTotal: 16 * GB }],
    processCount: processes.length,
    threadCount: 4180 + Math.round(60 * wave(t, 30)),
    handleCount: 162_000 + Math.round(900 * wave(t, 44)),
    uptimeSecs: 3 * 86400 + 4 * 3600 + 17 * 60 + t,
    processes,
  };
}

const MOCK_INFO: SystemInfo = {
  cpuBrand: 'Example 16-Core Processor @ 4.20 GHz',
  cpuVendor: 'ExampleCPU',
  physicalCores: 8,
  logicalCores: CORES,
  baseMhz: 4200,
  osName: 'Windows 11 Pro 25H2',
  osVersion: '11 (26300)',
  kernel: '26300',
  hostName: 'DEMO-PC',
  arch: 'x86_64',
  totalMemory: 32 * GB,
  bootTime: Math.floor(Date.now() / 1000) - 3 * 86400,
  gpus: ['Graphics Adapter RX 9000'],
  volumes: [
    { mount: 'C:\\', label: 'System', fileSystem: 'NTFS', total: 1000 * GB, available: 412 * GB, kind: 'SSD', removable: false },
    { mount: 'D:\\', label: 'Data', fileSystem: 'NTFS', total: 2000 * GB, available: 1310 * GB, kind: 'HDD', removable: false },
  ],
  elevated: false,
  exePath: 'C:\\Users\\alex\\AppData\\Local\\Nexus Task Manager\\nexus-taskmanager.exe',
  appVersion: __APP_VERSION__,
};

const MOCK_STARTUP: StartupItem[] = [
  { name: 'CloudSync', command: '"C:\\Program Files\\CloudSync\\cloudsync.exe" /background', exe: 'C:\\Program Files\\CloudSync\\cloudsync.exe', source: 'userRun', enabled: true, needsAdmin: false },
  { name: 'Orbit Chat', command: '"C:\\Users\\alex\\AppData\\Local\\Orbit\\orbitchat.exe" --hidden', exe: 'C:\\Users\\alex\\AppData\\Local\\Orbit\\orbitchat.exe', source: 'userRun', enabled: false, needsAdmin: false },
  { name: 'Audio Control', command: '"C:\\Program Files\\Audio\\audioservice.exe" -tray', exe: 'C:\\Program Files\\Audio\\audioservice.exe', source: 'machineRun', enabled: true, needsAdmin: true },
  { name: 'Container Desktop', command: '"C:\\Program Files\\Containers\\containerd-desktop.exe" -Autostart', exe: 'C:\\Program Files\\Containers\\containerd-desktop.exe', source: 'userRun', enabled: true, needsAdmin: false },
  { name: 'Updater', command: 'C:\\Program Files (x86)\\Updater\\updater.exe /silent', exe: 'C:\\Program Files (x86)\\Updater\\updater.exe', source: 'machineRun32', enabled: false, needsAdmin: true },
  { name: 'Tunebox.lnk', command: 'C:\\Users\\alex\\AppData\\Roaming\\Microsoft\\Windows\\Start Menu\\Programs\\Startup\\Tunebox.lnk', exe: 'C:\\Users\\alex\\AppData\\Roaming\\Microsoft\\Windows\\Start Menu\\Programs\\Startup\\Tunebox.lnk', source: 'userFolder', enabled: true, needsAdmin: false },
];

const SERVICE_NAMES: [string, string, string][] = [
  ['AudioSrv', 'Windows Audio', 'Manages audio for Windows-based programs.'],
  ['BITS', 'Background Intelligent Transfer Service', 'Transfers files in the background using idle network bandwidth.'],
  ['Dhcp', 'DHCP Client', 'Registers and updates IP addresses and DNS records for this computer.'],
  ['Dnscache', 'DNS Client', 'Caches Domain Name System (DNS) names.'],
  ['EventLog', 'Windows Event Log', 'Manages events and event logs.'],
  ['LanmanServer', 'Server', 'Supports file, print, and named-pipe sharing over the network.'],
  ['Spooler', 'Print Spooler', 'Spools print jobs and handles interaction with the printer.'],
  ['RpcSs', 'Remote Procedure Call (RPC)', 'The RPCSS service is the Service Control Manager for COM and DCOM servers.'],
  ['Schedule', 'Task Scheduler', 'Enables a user to configure and schedule automated tasks.'],
  ['W32Time', 'Windows Time', 'Maintains date and time synchronization.'],
  ['WSearch', 'Windows Search', 'Provides content indexing and property caching.'],
  ['wuauserv', 'Windows Update', 'Enables the detection, download, and installation of updates.'],
  ['Themes', 'Themes', 'Provides user experience theme management.'],
  ['WlanSvc', 'WLAN AutoConfig', 'Provides the logic required to configure wireless networks.'],
  ['CloudSyncSvc', 'CloudSync Updater', 'Keeps CloudSync up to date.'],
  ['ContainerSvc', 'Container Desktop Service', 'Runs the container engine.'],
];

function mockServices(): ServiceInfo[] {
  return SERVICE_NAMES.map(([name, displayName, description], i) => {
    const running = i % 4 !== 1;
    return {
      name,
      displayName,
      description,
      status: running ? 'running' : 'stopped',
      startType: i % 5 === 0 ? 'manual' : i % 7 === 3 ? 'disabled' : 'automatic',
      pid: running ? 1000 + i * 52 : 0,
    } as ServiceInfo;
  }).sort((a, b) => a.displayName.localeCompare(b.displayName));
}

/**
 * Demo startup entries. `?startup=N` in the page URL pads the list to N
 * entries (capped at 500) so long lists, scrolling and layout can be checked.
 */
export function mockStartup(search = typeof window !== 'undefined' ? window.location.search : ''): StartupItem[] {
  const items = MOCK_STARTUP.map((s) => ({ ...s }));
  const want = Math.min(500, Math.floor(Number(new URLSearchParams(search).get('startup')) || 0));
  const sources: StartupSource[] = ['userRun', 'machineRun', 'machineRun32', 'userFolder', 'machineFolder'];
  for (let i = items.length; i < want; i++) {
    const n = String(i + 1).padStart(3, '0');
    const source = sources[i % sources.length];
    const exe = String.raw`C:\Program Files\Demo App ${n}\demo-app-${n}.exe`;
    items.push({ name: `Demo App ${n}`, command: `"${exe}" --startup`, exe, source, enabled: i % 3 !== 0, needsAdmin: source.startsWith('machine') });
  }
  return items;
}

/**
 * Demo replacement state. `?replace=other|nexus|stale` in the page URL picks a
 * starting state so every variant of the Settings card can be previewed.
 */
export function initialReplacement(search = typeof window !== 'undefined' ? window.location.search : ''): ReplacementStatus {
  const mode = new URLSearchParams(search).get('replace');
  if (mode === 'other') return { state: 'other', command: String.raw`"C:\Program Files\Task Manager Beta\TaskManagerBeta.exe"`, name: 'Task Manager Beta' };
  if (mode === 'nexus') return { state: 'nexus', path: MOCK_INFO.exePath, thisCopy: true };
  if (mode === 'stale') return { state: 'nexus', path: String.raw`D:\dev\nexus-taskmanager\target\debug\nexus-taskmanager.exe`, thisCopy: false };
  return { state: 'windows' };
}

export function createMockBackend(): Backend {
  const base = makeMockProcesses();
  let tick = 0;
  let paused = false;
  let settings: Record<string, unknown> = {};
  try {
    settings = JSON.parse(localStorage.getItem('nexus-mock-settings') ?? '{}');
  } catch {
    settings = {};
  }
  let last: Snapshot | null = null;
  const startup = mockStartup();
  const services = mockServices();
  let replacement = initialReplacement();
  const descs = new Map(PROTOS.map((p) => [p.exe, p]));

  return {
    kind: 'mock',
    onSnapshot(cb) {
      const intervalMs = () => Number((settings as { refreshMs?: number }).refreshMs ?? 1000);
      let timer: ReturnType<typeof setTimeout>;
      const loop = () => {
        if (!paused) {
          tick += 1;
          last = makeMockSnapshot(tick, base, intervalMs());
          cb(last);
        }
        timer = setTimeout(loop, intervalMs());
      };
      // pre-fill some history so charts are not empty on first paint
      for (let i = 0; i < 90; i++) {
        tick += 1;
        cb(makeMockSnapshot(tick, base, 1000));
      }
      loop();
      return () => clearTimeout(timer);
    },
    latestSnapshot: async () => last,
    systemInfo: async () => MOCK_INFO,
    loadSettings: async () => settings,
    saveSettings: async (value) => {
      settings = value;
      try {
        localStorage.setItem('nexus-mock-settings', JSON.stringify(value));
      } catch {
        /* storage unavailable */
      }
    },
    setPaused: async (p) => {
      paused = p;
    },
    endProcess: async (pid) => {
      const i = base.findIndex((p) => p.pid === pid);
      if (i >= 0) base.splice(i, 1);
      return { killed: [pid], failed: [] };
    },
    endProcessElevated: async () => {},
    getPriority: async () => 'normal',
    setPriority: async () => {},
    openFileLocation: async () => {},
    showProperties: async () => {},
    fileMeta: async (paths) => {
      const out: Record<string, FileMeta> = {};
      for (const p of paths) {
        const proto = descs.get(p);
        out[p] = { icon: null, description: proto?.desc ?? null, company: proto ? 'Example Software' : null, version: '1.0.0' };
      }
      return out;
    },
    listStartup: async () => startup.map((s) => ({ ...s })),
    setStartupEnabled: async (source, name, enabled) => {
      const item = startup.find((s) => s.source === source && s.name === name);
      if (item) item.enabled = enabled;
    },
    listServices: async () => services.map((s) => ({ ...s })),
    controlService: async (name, start) => {
      const s = services.find((x) => x.name === name);
      if (s) {
        s.status = start ? 'running' : 'stopped';
        s.pid = start ? 4242 : 0;
      }
    },
    listSessions: async () => [
      { id: 1, station: 'Console', user: 'alex', domain: 'DEMO-PC', state: 'active', current: true },
    ],
    taskmgrStatus: async () => replacement,
    taskmgrSet: async (replace) => {
      replacement = replace ? { state: 'nexus', path: MOCK_INFO.exePath, thisCopy: true } : { state: 'windows' };
      return replacement;
    },
    runTask: async (command) => {
      if (!command.trim()) throw new Error('Type the name of a program, folder, document or website.');
    },
    openUrl: async (url) => {
      window.open(url, '_blank', 'noopener');
    },
    showMain: async () => {},
    hideMini: async () => {},
    quit: async () => {},
    window: {
      minimize: async () => {},
      toggleMaximize: async () => {},
      close: async () => {},
      isMaximized: async () => false,
      onResized: () => () => {},
    },
  };
}
