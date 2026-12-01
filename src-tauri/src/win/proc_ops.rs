//! Process operations: terminate, priority, file location, properties.

use super::{err_string, is_access_denied, OwnedHandle, WideString};
use serde::{Deserialize, Serialize};
use windows::core::w;
use windows::Win32::System::Threading::{
    GetPriorityClass, OpenProcess, SetPriorityClass, TerminateProcess, ABOVE_NORMAL_PRIORITY_CLASS,
    BELOW_NORMAL_PRIORITY_CLASS, HIGH_PRIORITY_CLASS, IDLE_PRIORITY_CLASS, NORMAL_PRIORITY_CLASS,
    PROCESS_CREATION_FLAGS, PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SET_INFORMATION,
    PROCESS_TERMINATE, REALTIME_PRIORITY_CLASS,
};
use windows::Win32::UI::Shell::{
    ShellExecuteExW, SEE_MASK_INVOKEIDLIST, SEE_MASK_NOASYNC, SHELLEXECUTEINFOW,
};
use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Priority {
    Idle,
    BelowNormal,
    Normal,
    AboveNormal,
    High,
    Realtime,
}

impl Priority {
    pub fn class(self) -> PROCESS_CREATION_FLAGS {
        match self {
            Priority::Idle => IDLE_PRIORITY_CLASS,
            Priority::BelowNormal => BELOW_NORMAL_PRIORITY_CLASS,
            Priority::Normal => NORMAL_PRIORITY_CLASS,
            Priority::AboveNormal => ABOVE_NORMAL_PRIORITY_CLASS,
            Priority::High => HIGH_PRIORITY_CLASS,
            Priority::Realtime => REALTIME_PRIORITY_CLASS,
        }
    }

    pub fn from_class(c: u32) -> Option<Self> {
        [
            Priority::Idle,
            Priority::BelowNormal,
            Priority::Normal,
            Priority::AboveNormal,
            Priority::High,
            Priority::Realtime,
        ]
        .into_iter()
        .find(|p| p.class().0 == c)
    }

    pub fn parse(s: &str) -> Option<Self> {
        serde_json::from_value(serde_json::Value::String(s.to_string())).ok()
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Priority::Idle => "idle",
            Priority::BelowNormal => "belowNormal",
            Priority::Normal => "normal",
            Priority::AboveNormal => "aboveNormal",
            Priority::High => "high",
            Priority::Realtime => "realtime",
        }
    }
}

/// Error from a process operation; `access_denied` lets the UI offer elevation.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpError {
    pub message: String,
    pub access_denied: bool,
}

impl From<windows::core::Error> for OpError {
    fn from(e: windows::core::Error) -> Self {
        Self {
            message: err_string(&e),
            access_denied: is_access_denied(&e),
        }
    }
}

pub fn terminate(pid: u32) -> Result<(), OpError> {
    // SAFETY: handle is owned and closed on drop.
    unsafe {
        let h = OwnedHandle(OpenProcess(PROCESS_TERMINATE, false, pid)?);
        TerminateProcess(h.0, 1)?;
    }
    Ok(())
}

pub fn get_priority(pid: u32) -> Option<Priority> {
    // SAFETY: handle is owned and closed on drop.
    unsafe {
        let h = OwnedHandle(OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?);
        Priority::from_class(GetPriorityClass(h.0))
    }
}

pub fn set_priority(pid: u32, priority: Priority) -> Result<(), OpError> {
    // SAFETY: handle is owned and closed on drop.
    unsafe {
        let h = OwnedHandle(OpenProcess(PROCESS_SET_INFORMATION, false, pid)?);
        SetPriorityClass(h.0, priority.class())?;
    }
    Ok(())
}

/// Opens Explorer with the file selected.
pub fn open_location(path: &str) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    std::process::Command::new("explorer.exe")
        .raw_arg(format!("/select,\"{path}\""))
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

/// Shows the shell "Properties" dialog for a file.
pub fn show_properties(path: &str) -> Result<(), String> {
    let file = WideString::new(path);
    let mut info = SHELLEXECUTEINFOW {
        cbSize: std::mem::size_of::<SHELLEXECUTEINFOW>() as u32,
        fMask: SEE_MASK_INVOKEIDLIST | SEE_MASK_NOASYNC,
        lpVerb: w!("properties"),
        lpFile: file.as_pcwstr(),
        nShow: SW_SHOWNORMAL.0,
        ..Default::default()
    };
    // SAFETY: pointers outlive the call.
    unsafe { ShellExecuteExW(&mut info).map_err(|e| err_string(&e)) }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn priority_round_trips() {
        for p in [
            Priority::Idle,
            Priority::BelowNormal,
            Priority::Normal,
            Priority::AboveNormal,
            Priority::High,
            Priority::Realtime,
        ] {
            assert_eq!(Priority::from_class(p.class().0), Some(p));
            assert_eq!(Priority::parse(p.as_str()), Some(p));
        }
        assert_eq!(Priority::parse("turbo"), None);
    }

    #[test]
    fn reads_own_priority() {
        assert!(get_priority(std::process::id()).is_some());
    }

    #[test]
    fn terminating_a_missing_process_fails_cleanly() {
        // PID 0 is the idle process and can never be opened for termination.
        assert!(terminate(0).is_err());
    }
}
