//! Samples the system once per tick and turns the raw counters into the
//! [`Snapshot`] the UI renders. Everything that is pure arithmetic or
//! classification lives in small functions so it can be unit tested.

pub mod model;
pub mod tree;

use crate::win::{accounts, net, pdh, sessions, windows_list};
use model::*;
use std::collections::HashMap;
use std::time::{Instant, SystemTime, UNIX_EPOCH};
use sysinfo::{
    CpuRefreshKind, Gpus, MemoryRefreshKind, Networks, ProcessRefreshKind, ProcessesToUpdate,
    System, UpdateKind,
};

/// Converts a byte delta measured over `elapsed_ms` into bytes per second.
pub fn per_second(bytes: u64, elapsed_ms: u64) -> u64 {
    if elapsed_ms == 0 {
        return 0;
    }
    ((bytes as u128 * 1000) / elapsed_ms as u128) as u64
}

/// Normalises sysinfo's per-core process CPU (0..=100*cores) to 0..=100.
pub fn normalize_cpu(raw: f32, cores: usize) -> f32 {
    if cores == 0 || !raw.is_finite() {
        return 0.0;
    }
    (raw / cores as f32).clamp(0.0, 100.0)
}

/// Groups a process the way users think about them.
pub fn classify(has_window: bool, user: Option<&str>, exe: Option<&str>) -> ProcessKind {
    if has_window {
        return ProcessKind::App;
    }
    let system_user = user.is_some_and(accounts::is_system_account);
    let in_windows_dir = exe.is_some_and(|e| {
        let e = e.to_ascii_lowercase();
        e.starts_with(r"c:\windows\") || e.contains(r"\windows\system32\")
    });
    if system_user || in_windows_dir || exe.is_none() {
        ProcessKind::Windows
    } else {
        ProcessKind::Background
    }
}

/// Keeps physical-looking network adapters: ones that moved data at some
/// point, are not loopback and are not obvious filter/virtual duplicates.
pub fn interesting_interface(name: &str, rx_total: u64, tx_total: u64) -> bool {
    let lower = name.to_ascii_lowercase();
    let noise = [
        "loopback",
        "isatap",
        "teredo",
        "-wfp ",
        "qos packet",
        "lightweight filter",
        "kernel debug",
        "6to4",
        "pseudo",
        "npcap",
        "-0000",
    ];
    rx_total + tx_total > 0 && !noise.iter().any(|n| lower.contains(n))
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or_default()
}

pub struct Collector {
    sys: System,
    networks: Networks,
    gpus: Option<Gpus>,
    pdh: Option<pdh::PdhCollector>,
    accounts: accounts::AccountCache,
    sessions: HashMap<u32, Option<u32>>,
    last: Instant,
    gpu_tick: u32,
}

impl Collector {
    pub fn new() -> Self {
        let mut sys = System::new().expect("sysinfo unavailable");
        sys.refresh_cpu_all();
        sys.refresh_memory();
        let networks = Networks::new_with_refreshed_list()
            .or_else(|_| Networks::new())
            .expect("sysinfo networks unavailable");
        Self {
            sys,
            networks,
            gpus: Gpus::new_with_refreshed_list().ok(),
            pdh: pdh::PdhCollector::new(),
            accounts: accounts::AccountCache::default(),
            sessions: HashMap::new(),
            last: Instant::now(),
            gpu_tick: 0,
        }
    }

    /// Takes a sample. `with_processes` = false skips the (more expensive)
    /// per-process work while the main window is hidden.
    pub fn sample(&mut self, with_processes: bool) -> Snapshot {
        let elapsed_ms = (self.last.elapsed().as_millis() as u64).max(1);
        self.last = Instant::now();

        self.sys
            .refresh_cpu_specifics(CpuRefreshKind::nothing().with_usage().with_frequency());
        self.sys
            .refresh_memory_specifics(MemoryRefreshKind::nothing().with_ram().with_swap());
        self.networks.refresh(true);
        self.gpu_tick = self.gpu_tick.wrapping_add(1);
        if let Some(g) = self.gpus.as_mut() {
            g.refresh(true);
        }
        let mut pdh = self.pdh.as_mut().map(|p| p.sample()).unwrap_or_default();

        let cpus = self.sys.cpus();
        let cpu = CpuSample {
            total: self.sys.global_cpu_usage().clamp(0.0, 100.0),
            cores: cpus.iter().map(|c| c.usage().clamp(0.0, 100.0)).collect(),
            freq_mhz: cpus.iter().map(|c| c.frequency()).max().unwrap_or(0),
        };
        let memory = MemorySample {
            total: self.sys.total_memory(),
            used: self.sys.used_memory(),
            available: self.sys.available_memory(),
            swap_total: self.sys.total_swap(),
            swap_used: self.sys.used_swap(),
        };
        let mut network: Vec<NetSample> = self
            .networks
            .iter()
            .filter(|(name, d)| {
                interesting_interface(
                    &name.to_string_lossy(),
                    d.total_received(),
                    d.total_transmitted(),
                )
            })
            .map(|(name, d)| NetSample {
                name: name.to_string_lossy().into_owned(),
                rx_bps: per_second(d.received(), elapsed_ms),
                tx_bps: per_second(d.transmitted(), elapsed_ms),
                rx_total: d.total_received(),
                tx_total: d.total_transmitted(),
                link_speed: d.receive_link_speed(),
                ips: d
                    .ip_networks()
                    .iter()
                    .filter(|ip| ip.addr.is_ipv4())
                    .map(|ip| ip.addr.to_string())
                    .collect(),
            })
            .collect();
        network.sort_by_key(|n| std::cmp::Reverse(n.rx_total + n.tx_total));

        let disks = pdh
            .disks
            .iter()
            .map(|d| DiskSample {
                id: d.instance.clone(),
                index: pdh::disk_index(&d.instance),
                letters: pdh::disk_letters(&d.instance),
                active: d.active as f32,
                read_bps: d.read_bps as u64,
                write_bps: d.write_bps as u64,
            })
            .collect();

        let gpus: Vec<GpuSample> = self
            .gpus
            .as_ref()
            .map(|g| {
                g.iter()
                    .map(|gpu| GpuSample {
                        name: gpu.model().unwrap_or("GPU").to_string(),
                        vendor: gpu.vendor().map(str::to_string),
                        usage: gpu.usage().map(|u| u.clamp(0.0, 100.0)),
                        mem_used: gpu.used_memory(),
                        mem_total: gpu.total_memory(),
                    })
                    .filter(|g| !g.name.contains("Basic Render"))
                    .collect()
            })
            .unwrap_or_default();

        let gpu_by_pid = std::mem::take(&mut pdh.gpu_by_pid);
        let gpu_mem_by_pid = std::mem::take(&mut pdh.gpu_mem_by_pid);
        let has_gpu = !gpus.is_empty();
        let processes = with_processes
            .then(|| self.processes(elapsed_ms, has_gpu, &gpu_by_pid, &gpu_mem_by_pid));
        let process_count = processes
            .as_ref()
            .map(Vec::len)
            .unwrap_or_else(|| self.sys.processes().len());

        Snapshot {
            ts: now_ms(),
            elapsed_ms,
            cpu,
            memory,
            disks,
            network,
            gpus,
            process_count,
            thread_count: pdh.threads,
            handle_count: pdh.handles,
            uptime_secs: System::uptime().unwrap_or(0),
            processes,
        }
    }

    fn processes(
        &mut self,
        elapsed_ms: u64,
        has_gpu: bool,
        gpu_by_pid: &HashMap<u32, f32>,
        gpu_mem_by_pid: &HashMap<u32, u64>,
    ) -> Vec<ProcessRow> {
        let kind = ProcessRefreshKind::nothing()
            .with_cpu()
            .with_memory()
            .with_disk_usage()
            .with_exe(UpdateKind::OnlyIfNotSet)
            .with_cmd(UpdateKind::OnlyIfNotSet)
            .with_user(UpdateKind::OnlyIfNotSet);
        self.sys
            .refresh_processes_specifics(ProcessesToUpdate::All, true, kind);
        let cores = self.sys.cpus().len().max(1);
        let windows = windows_list::app_windows();
        let connections = net::connection_counts();
        let alive: std::collections::HashSet<u32> =
            self.sys.processes().keys().map(|p| p.as_u32()).collect();
        self.sessions.retain(|pid, _| alive.contains(pid));

        let mut rows = Vec::with_capacity(self.sys.processes().len());
        for (pid, p) in self.sys.processes() {
            let pid = pid.as_u32();
            if pid == 0 {
                continue;
            }
            let user = p
                .user_id()
                .and_then(|uid| self.accounts.name(&uid.to_string()));
            let exe = p
                .exe()
                .map(|e| e.to_string_lossy().into_owned())
                .filter(|e| !e.is_empty());
            let window = windows.get(&pid);
            let disk = p.disk_usage();
            let session = *self
                .sessions
                .entry(pid)
                .or_insert_with(|| sessions::session_of(pid));
            let cmd = p
                .cmd()
                .iter()
                .map(|s| s.to_string_lossy())
                .collect::<Vec<_>>()
                .join(" ");
            rows.push(ProcessRow {
                pid,
                ppid: p.parent().map(|pp| pp.as_u32()),
                name: p.name().to_string_lossy().into_owned(),
                kind: classify(window.is_some(), user.as_deref(), exe.as_deref()),
                exe,
                cmd,
                cpu: normalize_cpu(p.cpu_usage(), cores),
                memory: p.memory(),
                virtual_memory: p.virtual_memory(),
                disk_read_bps: per_second(disk.read_bytes, elapsed_ms),
                disk_write_bps: per_second(disk.written_bytes, elapsed_ms),
                gpu: has_gpu.then(|| gpu_by_pid.get(&pid).copied().unwrap_or(0.0)),
                gpu_memory: gpu_mem_by_pid.get(&pid).copied(),
                connections: connections.get(&pid).copied().unwrap_or(0),
                status: if window.is_some_and(|w| w.hung) {
                    "notResponding"
                } else {
                    "running"
                },
                user,
                session,
                start_time: p.start_time(),
                run_time: p.run_time(),
                window_title: window.map(|w| w.title.clone()),
            });
        }
        rows
    }

    pub fn system_info(&mut self) -> SystemInfo {
        self.sys.refresh_cpu_all();
        let cpus = self.sys.cpus();
        let disks = sysinfo::Disks::new_with_refreshed_list().ok();
        SystemInfo {
            cpu_brand: cpus
                .first()
                .map(|c| c.brand().trim().to_string())
                .unwrap_or_default(),
            cpu_vendor: cpus
                .first()
                .map(|c| c.vendor_id().to_string())
                .unwrap_or_default(),
            physical_cores: System::physical_core_count().unwrap_or(cpus.len()),
            logical_cores: cpus.len(),
            base_mhz: cpus.first().map(|c| c.frequency()).unwrap_or(0),
            os_name: System::long_os_version().unwrap_or_else(|_| "Windows".into()),
            os_version: System::os_version().unwrap_or_default(),
            kernel: System::kernel_long_version().unwrap_or_default(),
            host_name: System::host_name().unwrap_or_default(),
            arch: System::cpu_arch(),
            total_memory: self.sys.total_memory(),
            boot_time: System::boot_time().unwrap_or(0),
            gpus: self
                .gpus
                .as_ref()
                .map(|g| {
                    g.iter()
                        .filter_map(|x| x.model().map(str::to_string))
                        .collect()
                })
                .unwrap_or_default(),
            volumes: disks
                .map(|d| {
                    d.iter()
                        .map(|v| VolumeInfo {
                            mount: v.mount_point().to_string_lossy().into_owned(),
                            label: v.name().to_string_lossy().into_owned(),
                            file_system: v.file_system().to_string_lossy().into_owned(),
                            total: v.total_space(),
                            available: v.available_space(),
                            kind: format!("{:?}", v.kind()),
                            removable: v.is_removable(),
                        })
                        .collect()
                })
                .unwrap_or_default(),
            elevated: crate::win::elevation::is_elevated(),
            exe_path: std::env::current_exe()
                .map(|p| p.to_string_lossy().into_owned())
                .unwrap_or_default(),
            app_version: env!("CARGO_PKG_VERSION").to_string(),
        }
    }
}

// SAFETY: sysinfo's Windows GPU state holds PDH/DXGI handles that are not
// thread-affine; the collector is only ever used behind a Mutex, so it is
// never accessed from two threads at once.
unsafe impl Send for Collector {}

impl Default for Collector {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn per_second_scales_by_elapsed_time() {
        assert_eq!(per_second(1000, 1000), 1000);
        assert_eq!(per_second(1000, 500), 2000);
        assert_eq!(per_second(1000, 0), 0);
        assert_eq!(per_second(u64::MAX, 1000), u64::MAX);
    }

    #[test]
    fn normalizes_process_cpu() {
        assert_eq!(normalize_cpu(400.0, 8), 50.0);
        assert_eq!(normalize_cpu(900.0, 8), 100.0);
        assert_eq!(normalize_cpu(f32::NAN, 8), 0.0);
        assert_eq!(normalize_cpu(10.0, 0), 0.0);
    }

    #[test]
    fn classifies_processes() {
        assert_eq!(classify(true, Some("SYSTEM"), None), ProcessKind::App);
        assert_eq!(
            classify(false, Some("SYSTEM"), Some(r"C:\x\y.exe")),
            ProcessKind::Windows
        );
        assert_eq!(
            classify(
                false,
                Some("alice"),
                Some(r"C:\Windows\System32\svchost.exe")
            ),
            ProcessKind::Windows
        );
        assert_eq!(
            classify(false, Some("alice"), Some(r"C:\Program Files\App\app.exe")),
            ProcessKind::Background
        );
        assert_eq!(classify(false, None, None), ProcessKind::Windows);
    }

    #[test]
    fn filters_network_interfaces() {
        assert!(interesting_interface("Ethernet", 10, 0));
        assert!(!interesting_interface("Ethernet", 0, 0));
        assert!(!interesting_interface("Loopback Pseudo-Interface 1", 5, 5));
        assert!(!interesting_interface(
            "Ethernet-Npcap Packet Driver (NPCAP)-0000",
            5,
            5
        ));
        assert!(!interesting_interface(
            "Wi-Fi-WFP Native MAC Layer LightWeight Filter-0000",
            5,
            5
        ));
    }

    #[test]
    fn live_sample_contains_this_process() {
        let mut c = Collector::new();
        std::thread::sleep(std::time::Duration::from_millis(250));
        let s = c.sample(true);
        assert!(s.memory.total > 0 && s.memory.used <= s.memory.total);
        assert!(!s.cpu.cores.is_empty());
        let procs = s.processes.expect("full sample");
        let me = procs
            .iter()
            .find(|p| p.pid == std::process::id())
            .expect("own pid");
        assert!(me.memory > 0);
        assert!(me.user.is_some());
        assert!(procs.iter().all(|p| (0.0..=100.0).contains(&p.cpu)));
        let light = c.sample(false);
        assert!(light.processes.is_none());
        assert!(light.process_count > 10);
    }

    #[test]
    fn system_info_is_populated() {
        let mut c = Collector::new();
        let info = c.system_info();
        assert!(info.logical_cores >= info.physical_cores && info.physical_cores > 0);
        assert!(info.total_memory > 0);
        assert!(!info.volumes.is_empty());
    }
}
