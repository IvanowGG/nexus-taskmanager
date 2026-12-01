//! Windows services via the Service Control Manager.

use super::{from_wide_ptr, OwnedServiceHandle, WideString};
use crate::win::proc_ops::OpError;
use serde::Serialize;
use std::collections::HashMap;
use std::sync::Mutex;
use windows::Win32::System::Services::{
    CloseServiceHandle, ControlService, EnumServicesStatusExW, OpenSCManagerW, OpenServiceW,
    QueryServiceConfig2W, QueryServiceConfigW, StartServiceW, ENUM_SERVICE_STATUS_PROCESSW,
    QUERY_SERVICE_CONFIGW, SC_ENUM_PROCESS_INFO, SC_HANDLE, SC_MANAGER_CONNECT,
    SC_MANAGER_ENUMERATE_SERVICE, SERVICE_CONFIG_DESCRIPTION, SERVICE_CONTROL_STOP,
    SERVICE_DESCRIPTIONW, SERVICE_QUERY_CONFIG, SERVICE_START, SERVICE_STATE_ALL, SERVICE_STATUS,
    SERVICE_STOP, SERVICE_WIN32,
};

impl Drop for OwnedServiceHandle {
    fn drop(&mut self) {
        // SAFETY: owned SCM handle closed once.
        unsafe {
            let _ = CloseServiceHandle(self.0);
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ServiceInfo {
    pub name: String,
    pub display_name: String,
    pub description: String,
    pub status: &'static str,
    pub start_type: &'static str,
    pub pid: u32,
}

pub fn state_name(state: u32) -> &'static str {
    match state {
        1 => "stopped",
        2 => "startPending",
        3 => "stopPending",
        4 => "running",
        5 => "continuePending",
        6 => "pausePending",
        7 => "paused",
        _ => "unknown",
    }
}

pub fn start_type_name(t: u32) -> &'static str {
    match t {
        0 => "boot",
        1 => "system",
        2 => "automatic",
        3 => "manual",
        4 => "disabled",
        _ => "unknown",
    }
}

/// Start type + description rarely change; cache them per service name.
static CONFIG_CACHE: Mutex<Option<HashMap<String, (&'static str, String)>>> = Mutex::new(None);

pub fn list() -> Result<Vec<ServiceInfo>, String> {
    // SAFETY: buffers sized by the API; strings copied out before the buffer drops.
    unsafe {
        let scm = OwnedServiceHandle(
            OpenSCManagerW(
                None,
                None,
                SC_MANAGER_ENUMERATE_SERVICE | SC_MANAGER_CONNECT,
            )
            .map_err(|e| super::err_string(&e))?,
        );
        let mut needed = 0u32;
        let mut count = 0u32;
        let mut resume = 0u32;
        let _ = EnumServicesStatusExW(
            scm.0,
            SC_ENUM_PROCESS_INFO,
            SERVICE_WIN32,
            SERVICE_STATE_ALL,
            None,
            &mut needed,
            &mut count,
            Some(&mut resume),
            None,
        );
        let mut buf = vec![0u64; (needed as usize).div_ceil(8) + 64];
        resume = 0;
        EnumServicesStatusExW(
            scm.0,
            SC_ENUM_PROCESS_INFO,
            SERVICE_WIN32,
            SERVICE_STATE_ALL,
            Some(std::slice::from_raw_parts_mut(
                buf.as_mut_ptr() as *mut u8,
                buf.len() * 8,
            )),
            &mut needed,
            &mut count,
            Some(&mut resume),
            None,
        )
        .map_err(|e| super::err_string(&e))?;
        let items = std::slice::from_raw_parts(
            buf.as_ptr() as *const ENUM_SERVICE_STATUS_PROCESSW,
            count as usize,
        );
        let mut guard = CONFIG_CACHE.lock().unwrap_or_else(|p| p.into_inner());
        let cache = guard.get_or_insert_with(HashMap::new);
        let mut out = Vec::with_capacity(items.len());
        for item in items {
            let name = from_wide_ptr(item.lpServiceName.0);
            let (start_type, description) = cache
                .entry(name.clone())
                .or_insert_with(|| query_config(scm.0, &name))
                .clone();
            out.push(ServiceInfo {
                display_name: from_wide_ptr(item.lpDisplayName.0),
                status: state_name(item.ServiceStatusProcess.dwCurrentState.0),
                pid: item.ServiceStatusProcess.dwProcessId,
                start_type,
                description,
                name,
            });
        }
        out.sort_by_key(|s| s.display_name.to_lowercase());
        Ok(out)
    }
}

unsafe fn query_config(scm: SC_HANDLE, name: &str) -> (&'static str, String) {
    let wname = WideString::new(name);
    let Ok(svc) = OpenServiceW(scm, wname.as_pcwstr(), SERVICE_QUERY_CONFIG) else {
        return ("unknown", String::new());
    };
    let svc = OwnedServiceHandle(svc);
    let mut needed = 0u32;
    let _ = QueryServiceConfigW(svc.0, None, 0, &mut needed);
    let mut start = "unknown";
    if needed > 0 {
        let mut buf = vec![0u64; (needed as usize).div_ceil(8) + 1];
        let cfg = buf.as_mut_ptr() as *mut QUERY_SERVICE_CONFIGW;
        if QueryServiceConfigW(svc.0, Some(cfg), needed, &mut needed).is_ok() {
            start = start_type_name((*cfg).dwStartType.0);
        }
    }
    let mut desc = String::new();
    needed = 0;
    let _ = QueryServiceConfig2W(svc.0, SERVICE_CONFIG_DESCRIPTION, None, &mut needed);
    if needed > 0 {
        let mut buf = vec![0u8; needed as usize + 8];
        if QueryServiceConfig2W(
            svc.0,
            SERVICE_CONFIG_DESCRIPTION,
            Some(&mut buf),
            &mut needed,
        )
        .is_ok()
        {
            let d = &*(buf.as_ptr() as *const SERVICE_DESCRIPTIONW);
            desc = from_wide_ptr(d.lpDescription.0);
        }
    }
    (start, desc)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Action {
    Start,
    Stop,
}

pub fn control(name: &str, action: Action) -> Result<(), OpError> {
    // SAFETY: handles owned and closed on drop.
    unsafe {
        let scm = OwnedServiceHandle(OpenSCManagerW(None, None, SC_MANAGER_CONNECT)?);
        let wname = WideString::new(name);
        let access = match action {
            Action::Start => SERVICE_START,
            Action::Stop => SERVICE_STOP,
        };
        let svc = OwnedServiceHandle(OpenServiceW(scm.0, wname.as_pcwstr(), access)?);
        match action {
            Action::Start => StartServiceW(svc.0, None)?,
            Action::Stop => {
                let mut status = SERVICE_STATUS::default();
                ControlService(svc.0, SERVICE_CONTROL_STOP, &mut status)?;
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_states_and_start_types() {
        assert_eq!(state_name(4), "running");
        assert_eq!(state_name(1), "stopped");
        assert_eq!(state_name(99), "unknown");
        assert_eq!(start_type_name(2), "automatic");
        assert_eq!(start_type_name(4), "disabled");
    }

    #[test]
    fn lists_real_services() {
        let services = list().unwrap();
        assert!(services.len() > 20);
        let rpc = services
            .iter()
            .find(|s| s.name.eq_ignore_ascii_case("RpcSs"))
            .unwrap();
        assert_eq!(rpc.status, "running");
        assert!(rpc.pid > 0);
    }

    #[test]
    fn controlling_a_missing_service_fails() {
        assert!(control("nexus-no-such-service", Action::Start).is_err());
    }
}
