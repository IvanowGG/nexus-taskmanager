//! Signed-in users / Remote Desktop sessions via the WTS API.

use serde::Serialize;
use windows::core::PWSTR;
use windows::Win32::System::RemoteDesktop::{
    ProcessIdToSessionId, WTSDomainName, WTSEnumerateSessionsW, WTSFreeMemory,
    WTSQuerySessionInformationW, WTSUserName, WTS_CONNECTSTATE_CLASS, WTS_CURRENT_SERVER_HANDLE,
    WTS_INFO_CLASS, WTS_SESSION_INFOW,
};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionInfo {
    pub id: u32,
    pub station: String,
    pub user: String,
    pub domain: String,
    pub state: &'static str,
    pub current: bool,
}

pub fn state_name(s: WTS_CONNECTSTATE_CLASS) -> &'static str {
    match s.0 {
        0 => "active",
        1 => "connected",
        2 => "connectQuery",
        3 => "shadow",
        4 => "disconnected",
        5 => "idle",
        6 => "listen",
        7 => "reset",
        8 => "down",
        9 => "init",
        _ => "unknown",
    }
}

unsafe fn query(session: u32, class: WTS_INFO_CLASS) -> String {
    let mut ptr = PWSTR::null();
    let mut len = 0u32;
    if WTSQuerySessionInformationW(
        Some(WTS_CURRENT_SERVER_HANDLE),
        session,
        class,
        &mut ptr,
        &mut len,
    )
    .is_err()
    {
        return String::new();
    }
    let s = super::from_wide_ptr(ptr.0);
    WTSFreeMemory(ptr.0 as *mut _);
    s
}

pub fn session_of(pid: u32) -> Option<u32> {
    let mut id = 0u32;
    // SAFETY: simple out-parameter call.
    unsafe { ProcessIdToSessionId(pid, &mut id).ok().map(|_| id) }
}

/// Lists sessions that have a signed-in user.
pub fn list() -> Vec<SessionInfo> {
    let current = session_of(std::process::id());
    let mut out = Vec::new();
    // SAFETY: the session array is freed with WTSFreeMemory after copying.
    unsafe {
        let mut ptr: *mut WTS_SESSION_INFOW = std::ptr::null_mut();
        let mut count = 0u32;
        if WTSEnumerateSessionsW(Some(WTS_CURRENT_SERVER_HANDLE), 0, 1, &mut ptr, &mut count)
            .is_err()
        {
            return out;
        }
        for s in std::slice::from_raw_parts(ptr, count as usize) {
            let user = query(s.SessionId, WTSUserName);
            if user.is_empty() {
                continue;
            }
            out.push(SessionInfo {
                id: s.SessionId,
                station: super::from_wide_ptr(s.pWinStationName.0),
                domain: query(s.SessionId, WTSDomainName),
                user,
                state: state_name(s.State),
                current: Some(s.SessionId) == current,
            });
        }
        WTSFreeMemory(ptr as *mut _);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_own_session() {
        let me = session_of(std::process::id());
        assert!(me.is_some());
    }

    #[test]
    fn maps_states() {
        assert_eq!(state_name(WTS_CONNECTSTATE_CLASS(0)), "active");
        assert_eq!(state_name(WTS_CONNECTSTATE_CLASS(4)), "disconnected");
        assert_eq!(state_name(WTS_CONNECTSTATE_CLASS(42)), "unknown");
    }
}
