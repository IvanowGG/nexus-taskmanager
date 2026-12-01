//! Per-process network connection counts (TCP + UDP, IPv4 + IPv6) from the
//! IP Helper owner-PID tables. Windows exposes no per-process byte counters
//! without ETW/admin, so the Processes view shows open connections instead.

use std::collections::HashMap;
use windows::Win32::Foundation::{ERROR_INSUFFICIENT_BUFFER, NO_ERROR};
use windows::Win32::NetworkManagement::IpHelper::{
    GetExtendedTcpTable, GetExtendedUdpTable, MIB_TCP6TABLE_OWNER_PID, MIB_TCPTABLE_OWNER_PID,
    MIB_UDP6TABLE_OWNER_PID, MIB_UDPTABLE_OWNER_PID, TCP_TABLE_OWNER_PID_ALL, UDP_TABLE_OWNER_PID,
};
use windows::Win32::Networking::WinSock::{AF_INET, AF_INET6};

fn fetch(f: impl Fn(Option<*mut core::ffi::c_void>, &mut u32) -> u32) -> Option<Vec<u64>> {
    let mut size = 0u32;
    let first = f(None, &mut size);
    if first != ERROR_INSUFFICIENT_BUFFER.0 && first != NO_ERROR.0 {
        return None;
    }
    for _ in 0..4 {
        // u64 storage keeps the table 8-byte aligned.
        let mut buf = vec![0u64; (size as usize).div_ceil(8) + 1];
        let r = f(Some(buf.as_mut_ptr() as *mut _), &mut size);
        if r == NO_ERROR.0 {
            return Some(buf);
        }
        if r != ERROR_INSUFFICIENT_BUFFER.0 {
            return None;
        }
    }
    None
}

macro_rules! count_table {
    ($map:expr, $buf:expr, $ty:ty) => {{
        // SAFETY: the buffer was filled by the matching Get*Table call.
        let table = &*($buf.as_ptr() as *const $ty);
        let rows = std::slice::from_raw_parts(table.table.as_ptr(), table.dwNumEntries as usize);
        for row in rows {
            *$map.entry(row.dwOwningPid).or_insert(0u32) += 1;
        }
    }};
}

pub fn connection_counts() -> HashMap<u32, u32> {
    let mut map = HashMap::new();
    // SAFETY: buffers are sized as requested by the API.
    unsafe {
        if let Some(b) = fetch(|p, s| {
            GetExtendedTcpTable(p, s, false, AF_INET.0 as u32, TCP_TABLE_OWNER_PID_ALL, 0)
        }) {
            count_table!(map, b, MIB_TCPTABLE_OWNER_PID);
        }
        if let Some(b) = fetch(|p, s| {
            GetExtendedTcpTable(p, s, false, AF_INET6.0 as u32, TCP_TABLE_OWNER_PID_ALL, 0)
        }) {
            count_table!(map, b, MIB_TCP6TABLE_OWNER_PID);
        }
        if let Some(b) =
            fetch(|p, s| GetExtendedUdpTable(p, s, false, AF_INET.0 as u32, UDP_TABLE_OWNER_PID, 0))
        {
            count_table!(map, b, MIB_UDPTABLE_OWNER_PID);
        }
        if let Some(b) = fetch(|p, s| {
            GetExtendedUdpTable(p, s, false, AF_INET6.0 as u32, UDP_TABLE_OWNER_PID, 0)
        }) {
            count_table!(map, b, MIB_UDP6TABLE_OWNER_PID);
        }
    }
    map.remove(&0);
    map
}

#[cfg(test)]
mod tests {
    #[test]
    fn finds_a_listening_socket_of_this_process() {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let counts = super::connection_counts();
        assert!(counts.get(&std::process::id()).copied().unwrap_or(0) >= 1);
        drop(listener);
    }
}
