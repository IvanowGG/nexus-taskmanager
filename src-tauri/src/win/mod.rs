//! Thin, safe wrappers around the Win32 APIs the app needs.

pub mod accounts;
pub mod elevation;
pub mod icons;
pub mod net;
pub mod pdh;
pub mod proc_ops;
pub mod services;
pub mod sessions;
pub mod shell;
pub mod windows_list;

use windows::core::PCWSTR;
use windows::Win32::Foundation::{CloseHandle, HANDLE};

/// Null-terminated UTF-16 buffer for passing strings to Win32.
pub struct WideString(Vec<u16>);

impl WideString {
    pub fn new(s: &str) -> Self {
        Self(s.encode_utf16().chain(std::iter::once(0)).collect())
    }
    pub fn as_pcwstr(&self) -> PCWSTR {
        PCWSTR(self.0.as_ptr())
    }
}

/// Converts a (possibly null-terminated) UTF-16 slice into a String.
pub fn from_wide(buf: &[u16]) -> String {
    let len = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
    String::from_utf16_lossy(&buf[..len])
}

/// Reads a null-terminated UTF-16 string from a raw pointer.
///
/// # Safety
/// `ptr` must be null or point at a valid null-terminated UTF-16 string.
pub unsafe fn from_wide_ptr(ptr: *const u16) -> String {
    if ptr.is_null() {
        return String::new();
    }
    let mut len = 0;
    while *ptr.add(len) != 0 {
        len += 1;
    }
    String::from_utf16_lossy(std::slice::from_raw_parts(ptr, len))
}

/// Closes a handle when dropped.
pub struct OwnedHandle(pub HANDLE);

impl Drop for OwnedHandle {
    fn drop(&mut self) {
        if !self.0.is_invalid() {
            // SAFETY: we own the handle and close it exactly once.
            unsafe {
                let _ = CloseHandle(self.0);
            }
        }
    }
}

/// Formats a Win32 error for the UI.
pub fn err_string(e: &windows::core::Error) -> String {
    let msg = e.message();
    let msg = msg.trim();
    if msg.is_empty() {
        format!("Windows error 0x{:08X}", e.code().0)
    } else {
        msg.to_string()
    }
}

/// True when the error is "access denied" (so the UI can offer elevation).
pub fn is_access_denied(e: &windows::core::Error) -> bool {
    e.code() == windows::Win32::Foundation::E_ACCESSDENIED
        || e.code() == windows::Win32::Foundation::ERROR_ACCESS_DENIED.to_hresult()
}

/// Closes a Service Control Manager handle when dropped (see `services`).
pub struct OwnedServiceHandle(pub windows::Win32::System::Services::SC_HANDLE);
