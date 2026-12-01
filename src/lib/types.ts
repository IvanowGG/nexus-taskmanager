// Shapes of the data sent by the Rust backend (serde camelCase).

export interface CpuSample {
  total: number;
  cores: number[];
  freqMhz: number;
}

export interface MemorySample {
  total: number;
  used: number;
  available: number;
  swapTotal: number;
  swapUsed: number;
}

export interface DiskSample {
  id: string;
  index: number;
  letters: string[];
  active: number;
  readBps: number;
  writeBps: number;
}

export interface NetSample {
  name: string;
  rxBps: number;
  txBps: number;
  rxTotal: number;
  txTotal: number;
  linkSpeed: number | null;
  ips: string[];
}

export interface GpuSample {
  name: string;
  vendor: string | null;
  usage: number | null;
  memUsed: number | null;
  memTotal: number | null;
}

export type ProcessKind = 'app' | 'windows' | 'background';
export type ProcessStatus = 'running' | 'notResponding';

export interface ProcessRow {
  pid: number;
  ppid: number | null;
  name: string;
  exe: string | null;
  cmd: string;
  cpu: number;
  memory: number;
  virtualMemory: number;
  diskReadBps: number;
  diskWriteBps: number;
  gpu: number | null;
  gpuMemory: number | null;
  connections: number;
  status: ProcessStatus;
  user: string | null;
  session: number | null;
  startTime: number;
  runTime: number;
  windowTitle: string | null;
  kind: ProcessKind;
}

export interface Snapshot {
  ts: number;
  elapsedMs: number;
  cpu: CpuSample;
  memory: MemorySample;
  disks: DiskSample[];
  network: NetSample[];
  gpus: GpuSample[];
  processCount: number;
  threadCount: number;
  handleCount: number;
  uptimeSecs: number;
  processes: ProcessRow[] | null;
}

export interface VolumeInfo {
  mount: string;
  label: string;
  fileSystem: string;
  total: number;
  available: number;
  kind: string;
  removable: boolean;
}

export interface SystemInfo {
  cpuBrand: string;
  cpuVendor: string;
  physicalCores: number;
  logicalCores: number;
  baseMhz: number;
  osName: string;
  osVersion: string;
  kernel: string;
  hostName: string;
  arch: string;
  totalMemory: number;
  bootTime: number;
  gpus: string[];
  volumes: VolumeInfo[];
  elevated: boolean;
  exePath: string;
  appVersion: string;
}

export interface FileMeta {
  icon: string | null;
  description: string | null;
  company: string | null;
  version: string | null;
}

export type StartupSource = 'userRun' | 'machineRun' | 'machineRun32' | 'userFolder' | 'machineFolder';

export interface StartupItem {
  name: string;
  command: string;
  exe: string;
  source: StartupSource;
  enabled: boolean;
  needsAdmin: boolean;
}

export type ServiceStatus =
  | 'stopped'
  | 'startPending'
  | 'stopPending'
  | 'running'
  | 'continuePending'
  | 'pausePending'
  | 'paused'
  | 'unknown';

export interface ServiceInfo {
  name: string;
  displayName: string;
  description: string;
  status: ServiceStatus;
  startType: 'boot' | 'system' | 'automatic' | 'manual' | 'disabled' | 'unknown';
  pid: number;
}

export interface SessionInfo {
  id: number;
  station: string;
  user: string;
  domain: string;
  state: string;
  current: boolean;
}

export type Priority = 'idle' | 'belowNormal' | 'normal' | 'aboveNormal' | 'high' | 'realtime';

export type ReplacementStatus =
  | { state: 'windows' }
  /** `thisCopy` is false when another copy of Nexus (e.g. a dev build) is registered. */
  | { state: 'nexus'; path: string; thisCopy: boolean }
  /** `name` is a friendly name for the other tool, e.g. "Process Explorer". */
  | { state: 'other'; command: string; name: string };

export interface KillResult {
  killed: number[];
  failed: { pid: number; message: string; accessDenied: boolean }[];
}

export interface OpError {
  message: string;
  accessDenied: boolean;
}
