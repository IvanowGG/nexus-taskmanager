//! Top-level application windows: which processes are "apps" (they own a
//! visible, unowned, titled window) and whether that window is hung.

use std::collections::HashMap;
use windows::core::BOOL;
use windows::Win32::Foundation::{HWND, LPARAM};
use windows::Win32::UI::WindowsAndMessaging::{
    EnumWindows, GetWindow, GetWindowLongW, GetWindowTextLengthW, GetWindowTextW,
    GetWindowThreadProcessId, IsHungAppWindow, IsWindowVisible, GWL_EXSTYLE, GW_OWNER,
    WS_EX_TOOLWINDOW,
};

#[derive(Debug, Clone, Default)]
pub struct AppWindow {
    pub title: String,
    pub hung: bool,
}

unsafe extern "system" fn callback(hwnd: HWND, lparam: LPARAM) -> BOOL {
    let map = &mut *(lparam.0 as *mut HashMap<u32, AppWindow>);
    if !IsWindowVisible(hwnd).as_bool() {
        return true.into();
    }
    if GetWindow(hwnd, GW_OWNER).is_ok_and(|o| !o.is_invalid()) {
        return true.into();
    }
    if (GetWindowLongW(hwnd, GWL_EXSTYLE) as u32) & WS_EX_TOOLWINDOW.0 != 0 {
        return true.into();
    }
    let len = GetWindowTextLengthW(hwnd);
    if len <= 0 {
        return true.into();
    }
    let mut buf = vec![0u16; len as usize + 1];
    let n = GetWindowTextW(hwnd, &mut buf);
    let title = String::from_utf16_lossy(&buf[..n.max(0) as usize]);
    let mut pid = 0u32;
    GetWindowThreadProcessId(hwnd, Some(&mut pid));
    if pid == 0 {
        return true.into();
    }
    let hung = IsHungAppWindow(hwnd).as_bool();
    let entry = map.entry(pid).or_default();
    if entry.title.is_empty() {
        entry.title = title;
    }
    entry.hung |= hung;
    true.into()
}

pub fn app_windows() -> HashMap<u32, AppWindow> {
    let mut map: HashMap<u32, AppWindow> = HashMap::new();
    // SAFETY: the callback only runs during EnumWindows, while `map` is alive.
    unsafe {
        let _ = EnumWindows(Some(callback), LPARAM(&mut map as *mut _ as isize));
    }
    map
}
