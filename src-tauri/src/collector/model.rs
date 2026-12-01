//! Serializable data sent to the UI on every tick.

use serde::Serialize;

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    /// Unix time in milliseconds.
    pub ts: u64,
    /// Milliseconds since the previous sample (rates are per second).
    pub elapsed_ms: u64,
    pub cpu: CpuSample,
    pub memory: MemorySample,
    pub disks: Vec<DiskSample>,
    pub network: Vec<NetSample>,
    pub gpus: Vec<GpuSample>,
    pub process_count: usize,
    pub thread_count: u64,
    pub handle_count: u64,
    pub uptime_secs: u64,
    /// `None` on light samples (window hidden): the UI keeps its last list.
    pub processes: Option<Vec<ProcessRow>>,
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CpuSample {
    pub total: f32,
    pub cores: Vec<f32>,
    pub freq_mhz: u64,
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct MemorySample {
    pub total: u64,
    pub used: u64,
    pub available: u64,
    pub swap_total: u64,
    pub swap_used: u64,
}

#[derive(Debug, Clone, Serialize, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DiskSample {
    pub id: String,
    pub index: u32,
    pub letters: Vec<String>,
    pub active: f32,
    pub read_bps: u64,
    pub write_bps: u64,
}

#[derive(Debug, Clone, Serialize, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct NetSample {
    pub name: String,
    pub rx_bps: u64,
    pub tx_bps: u64,
    pub rx_total: u64,
    pub tx_total: u64,
    pub link_speed: Option<u64>,
    pub ips: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct GpuSample {
    pub name: String,
    pub vendor: Option<String>,
    pub usage: Option<f32>,
    pub mem_used: Option<u64>,
    pub mem_total: Option<u64>,
}

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum ProcessKind {
    /// Owns a visible top-level window.
    App,
    /// Runs as a service account or from the Windows directory.
    Windows,
    Background,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessRow {
    pub pid: u32,
    pub ppid: Option<u32>,
    pub name: String,
    pub exe: Option<String>,
    pub cmd: String,
    /// Percent of total CPU capacity (0..=100).
    pub cpu: f32,
    /// Working set in bytes.
    pub memory: u64,
    pub virtual_memory: u64,
    pub disk_read_bps: u64,
    pub disk_write_bps: u64,
    pub gpu: Option<f32>,
    pub gpu_memory: Option<u64>,
    pub connections: u32,
    pub status: &'static str,
    pub user: Option<String>,
    pub session: Option<u32>,
    pub start_time: u64,
    pub run_time: u64,
    pub window_title: Option<String>,
    pub kind: ProcessKind,
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct SystemInfo {
    pub cpu_brand: String,
    pub cpu_vendor: String,
    pub physical_cores: usize,
    pub logical_cores: usize,
    pub base_mhz: u64,
    pub os_name: String,
    pub os_version: String,
    pub kernel: String,
    pub host_name: String,
    pub arch: String,
    pub total_memory: u64,
    pub boot_time: u64,
    pub gpus: Vec<String>,
    pub volumes: Vec<VolumeInfo>,
    pub elevated: bool,
    pub exe_path: String,
    pub app_version: String,
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct VolumeInfo {
    pub mount: String,
    pub label: String,
    pub file_system: String,
    pub total: u64,
    pub available: u64,
    pub kind: String,
    pub removable: bool,
}
