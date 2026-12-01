//! Performance Data Helper (PDH) counters for physical disk activity and
//! system-wide thread/handle counts.

use super::{from_wide_ptr, WideString};
use std::collections::{BTreeMap, HashMap};
use windows::Win32::System::Performance::{
    PdhAddEnglishCounterW, PdhCloseQuery, PdhCollectQueryData, PdhGetFormattedCounterArrayW,
    PdhOpenQueryW, PDH_FMT, PDH_FMT_COUNTERVALUE_ITEM_W, PDH_FMT_DOUBLE, PDH_HCOUNTER, PDH_HQUERY,
    PDH_MORE_DATA,
};

/// Do not cap percentages at 100 (pdh.h).
const PDH_FMT_NOCAP100: PDH_FMT = PDH_FMT(0x0000_8000);

/// A disk as reported by `\PhysicalDisk(*)`.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct DiskCounters {
    /// Instance name, e.g. `0 C: D:`.
    pub instance: String,
    /// Active time in percent (100 - idle time).
    pub active: f64,
    pub read_bps: f64,
    pub write_bps: f64,
}

#[derive(Debug, Clone, Default)]
pub struct PdhSample {
    pub disks: Vec<DiskCounters>,
    pub threads: u64,
    pub handles: u64,
    /// Per-process GPU utilization (busiest engine), like Task Manager.
    pub gpu_by_pid: HashMap<u32, f32>,
    /// Per-process GPU memory (local/dedicated usage) in bytes.
    pub gpu_mem_by_pid: HashMap<u32, u64>,
}

pub struct PdhCollector {
    query: PDH_HQUERY,
    idle: Option<PDH_HCOUNTER>,
    read: Option<PDH_HCOUNTER>,
    write: Option<PDH_HCOUNTER>,
    threads: Option<PDH_HCOUNTER>,
    handles: Option<PDH_HCOUNTER>,
    gpu_engine: Option<PDH_HCOUNTER>,
    gpu_mem: Option<PDH_HCOUNTER>,
}

// SAFETY: PDH handles are only used from the thread that owns the collector.
unsafe impl Send for PdhCollector {}

impl PdhCollector {
    pub fn new() -> Option<Self> {
        // SAFETY: standard PDH query setup; handles are closed in Drop.
        unsafe {
            let mut query = PDH_HQUERY::default();
            if PdhOpenQueryW(None, 0, &mut query) != 0 {
                return None;
            }
            let add = |path: &str| {
                let w = WideString::new(path);
                let mut c = PDH_HCOUNTER::default();
                (PdhAddEnglishCounterW(query, w.as_pcwstr(), 0, &mut c) == 0).then_some(c)
            };
            let me = Self {
                query,
                idle: add(r"\PhysicalDisk(*)\% Idle Time"),
                read: add(r"\PhysicalDisk(*)\Disk Read Bytes/sec"),
                write: add(r"\PhysicalDisk(*)\Disk Write Bytes/sec"),
                threads: add(r"\System\Threads"),
                handles: add(r"\Process(_Total)\Handle Count"),
                gpu_engine: add(r"\GPU Engine(*)\Utilization Percentage"),
                gpu_mem: add(r"\GPU Process Memory(*)\Local Usage"),
            };
            let _ = PdhCollectQueryData(query);
            Some(me)
        }
    }

    fn array(counter: Option<PDH_HCOUNTER>) -> BTreeMap<String, f64> {
        let mut out = BTreeMap::new();
        let Some(counter) = counter else { return out };
        // SAFETY: buffer sized as PDH requests; names point into the same buffer.
        unsafe {
            let mut size = 0u32;
            let mut count = 0u32;
            let r = PdhGetFormattedCounterArrayW(
                counter,
                PDH_FMT(PDH_FMT_DOUBLE.0 | PDH_FMT_NOCAP100.0),
                &mut size,
                &mut count,
                None,
            );
            if r != PDH_MORE_DATA || size == 0 {
                return out;
            }
            let mut buf = vec![0u64; (size as usize).div_ceil(8) + 1];
            let items = buf.as_mut_ptr() as *mut PDH_FMT_COUNTERVALUE_ITEM_W;
            if PdhGetFormattedCounterArrayW(
                counter,
                PDH_FMT(PDH_FMT_DOUBLE.0 | PDH_FMT_NOCAP100.0),
                &mut size,
                &mut count,
                Some(items),
            ) != 0
            {
                return out;
            }
            for item in std::slice::from_raw_parts(items, count as usize) {
                let name = from_wide_ptr(item.szName.0);
                if item.FmtValue.CStatus == 0 {
                    out.insert(name, item.FmtValue.Anonymous.doubleValue);
                }
            }
        }
        out
    }

    pub fn sample(&mut self) -> PdhSample {
        // SAFETY: query handle is valid for the lifetime of self.
        unsafe {
            let _ = PdhCollectQueryData(self.query);
        }
        let idle = Self::array(self.idle);
        let read = Self::array(self.read);
        let write = Self::array(self.write);
        let single = |c| Self::array(c).values().next().copied().unwrap_or(0.0) as u64;
        PdhSample {
            disks: merge_disks(&idle, &read, &write),
            threads: single(self.threads),
            handles: single(self.handles),
            gpu_by_pid: gpu_per_pid(&Self::array(self.gpu_engine)),
            gpu_mem_by_pid: Self::array(self.gpu_mem)
                .into_iter()
                .filter_map(|(k, v)| Some((instance_pid(&k)?, v.max(0.0) as u64)))
                .fold(HashMap::new(), |mut m, (pid, v)| {
                    *m.entry(pid).or_insert(0) += v;
                    m
                }),
        }
    }
}

impl Drop for PdhCollector {
    fn drop(&mut self) {
        // SAFETY: closing the query also frees its counters.
        unsafe {
            let _ = PdhCloseQuery(self.query);
        }
    }
}

/// Combines the three per-instance counter maps, skipping `_Total`.
pub fn merge_disks(
    idle: &BTreeMap<String, f64>,
    read: &BTreeMap<String, f64>,
    write: &BTreeMap<String, f64>,
) -> Vec<DiskCounters> {
    let mut out: Vec<DiskCounters> = idle
        .iter()
        .filter(|(name, _)| name.as_str() != "_Total")
        .map(|(name, idle)| DiskCounters {
            instance: name.clone(),
            active: (100.0 - idle).clamp(0.0, 100.0),
            read_bps: read.get(name).copied().unwrap_or(0.0).max(0.0),
            write_bps: write.get(name).copied().unwrap_or(0.0).max(0.0),
        })
        .collect();
    out.sort_by_key(|d| disk_index(&d.instance));
    out
}

/// PID from a GPU counter instance like `pid_1234_luid_0x0_0x1_phys_0_eng_3_engtype_3D`.
pub fn instance_pid(instance: &str) -> Option<u32> {
    instance
        .strip_prefix("pid_")?
        .split('_')
        .next()?
        .parse()
        .ok()
}

/// Per-process GPU usage: the busiest single engine of each process.
/// (Summing engines, as some tools do, can exceed 100%.)
pub fn gpu_per_pid(engines: &BTreeMap<String, f64>) -> HashMap<u32, f32> {
    let mut out: HashMap<u32, f32> = HashMap::new();
    for (name, v) in engines {
        if let Some(pid) = instance_pid(name) {
            let e = out.entry(pid).or_insert(0.0);
            *e = e.max(v.clamp(0.0, 100.0) as f32);
        }
    }
    out
}

/// Disk number from an instance name like `1 D: E:`.
pub fn disk_index(instance: &str) -> u32 {
    instance
        .split_whitespace()
        .next()
        .and_then(|n| n.parse().ok())
        .unwrap_or(u32::MAX)
}

/// Drive letters from an instance name like `1 D: E:`.
pub fn disk_letters(instance: &str) -> Vec<String> {
    instance
        .split_whitespace()
        .skip(1)
        .map(str::to_string)
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn m(pairs: &[(&str, f64)]) -> BTreeMap<String, f64> {
        pairs.iter().map(|(k, v)| (k.to_string(), *v)).collect()
    }

    #[test]
    fn merges_and_orders_disks() {
        let idle = m(&[("_Total", 50.0), ("1 D:", 90.0), ("0 C:", 25.0)]);
        let read = m(&[("0 C:", 1000.0), ("1 D:", 5.0)]);
        let write = m(&[("0 C:", 2000.0)]);
        let disks = merge_disks(&idle, &read, &write);
        assert_eq!(disks.len(), 2);
        assert_eq!(disks[0].instance, "0 C:");
        assert_eq!(disks[0].active, 75.0);
        assert_eq!(disks[0].write_bps, 2000.0);
        assert_eq!(disks[1].write_bps, 0.0);
        assert!((disks[1].active - 10.0).abs() < 1e-9);
    }

    #[test]
    fn idle_above_100_clamps_to_zero_active() {
        let disks = merge_disks(&m(&[("0 C:", 130.0)]), &m(&[]), &m(&[]));
        assert_eq!(disks[0].active, 0.0);
    }

    #[test]
    fn gpu_usage_is_the_busiest_engine_per_process() {
        let e = m(&[
            ("pid_10_luid_0x0_0xA_phys_0_eng_0_engtype_3D", 40.0),
            ("pid_10_luid_0x0_0xA_phys_0_eng_1_engtype_VideoDecode", 70.0),
            ("pid_10_luid_0x0_0xA_phys_0_eng_2_engtype_Copy", 30.0),
            ("pid_20_luid_0x0_0xA_phys_0_eng_0_engtype_3D", 150.0),
            ("garbage", 99.0),
        ]);
        let g = gpu_per_pid(&e);
        assert_eq!(g[&10], 70.0);
        assert_eq!(g[&20], 100.0);
        assert_eq!(g.len(), 2);
        assert_eq!(instance_pid("pid_77_luid_0x0_0x1_phys_0"), Some(77));
        assert_eq!(instance_pid("_Total"), None);
    }

    #[test]
    fn parses_instance_names() {
        assert_eq!(disk_index("2 E: F:"), 2);
        assert_eq!(disk_letters("2 E: F:"), vec!["E:", "F:"]);
        assert_eq!(disk_index("weird"), u32::MAX);
    }

    #[test]
    fn live_counters_work() {
        let mut c = PdhCollector::new().expect("pdh query");
        std::thread::sleep(std::time::Duration::from_millis(300));
        let s = c.sample();
        assert!(s.threads > 0);
    }
}
