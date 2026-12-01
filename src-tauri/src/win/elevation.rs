//! UAC elevation: detect whether we are elevated and run a one-shot copy of
//! ourselves with the "runas" verb to perform a privileged operation.

use super::{OwnedHandle, WideString};
use windows::core::w;
use windows::Win32::Foundation::{ERROR_CANCELLED, HANDLE, WAIT_OBJECT_0};
use windows::Win32::Security::{GetTokenInformation, TokenElevation, TOKEN_ELEVATION, TOKEN_QUERY};
use windows::Win32::System::Threading::{
    GetCurrentProcess, GetExitCodeProcess, OpenProcessToken, WaitForSingleObject,
};
use windows::Win32::UI::Shell::{
    ShellExecuteExW, SEE_MASK_NOASYNC, SEE_MASK_NOCLOSEPROCESS, SHELLEXECUTEINFOW,
};
use windows::Win32::UI::WindowsAndMessaging::SW_HIDE;

pub fn is_elevated() -> bool {
    // SAFETY: plain token query on our own process; the handle is closed by OwnedHandle.
    unsafe {
        let mut token = HANDLE::default();
        if OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token).is_err() {
            return false;
        }
        let token = OwnedHandle(token);
        let mut elevation = TOKEN_ELEVATION::default();
        let mut len = 0u32;
        GetTokenInformation(
            token.0,
            TokenElevation,
            Some(&mut elevation as *mut _ as *mut _),
            std::mem::size_of::<TOKEN_ELEVATION>() as u32,
            &mut len,
        )
        .is_ok()
            && elevation.TokenIsElevated != 0
    }
}

/// Quotes arguments for a Windows command line (CommandLineToArgvW rules).
pub fn quote_args<S: AsRef<str>>(args: &[S]) -> String {
    args.iter()
        .map(|a| {
            let a = a.as_ref();
            if !a.is_empty() && !a.contains([' ', '\t', '"']) {
                return a.to_string();
            }
            let mut out = String::from('"');
            let mut backslashes = 0;
            for ch in a.chars() {
                match ch {
                    '\\' => backslashes += 1,
                    '"' => {
                        out.push_str(&"\\".repeat(backslashes * 2 + 1));
                        out.push('"');
                        backslashes = 0;
                    }
                    _ => {
                        out.push_str(&"\\".repeat(backslashes));
                        out.push(ch);
                        backslashes = 0;
                    }
                }
            }
            out.push_str(&"\\".repeat(backslashes * 2));
            out.push('"');
            out
        })
        .collect::<Vec<_>>()
        .join(" ")
}

#[derive(Debug, PartialEq, Eq)]
pub enum ElevateError {
    /// The user pressed "No" on the UAC prompt.
    Cancelled,
    Failed(String),
}

impl std::fmt::Display for ElevateError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            ElevateError::Cancelled => write!(f, "The administrator prompt was cancelled."),
            ElevateError::Failed(m) => write!(f, "{m}"),
        }
    }
}

/// Runs `exe args...` elevated, waits for it and returns its exit code.
pub fn run_elevated(exe: &str, args: &[String]) -> Result<u32, ElevateError> {
    let file = WideString::new(exe);
    let params = WideString::new(&quote_args(args));
    let mut info = SHELLEXECUTEINFOW {
        cbSize: std::mem::size_of::<SHELLEXECUTEINFOW>() as u32,
        fMask: SEE_MASK_NOCLOSEPROCESS | SEE_MASK_NOASYNC,
        lpVerb: w!("runas"),
        lpFile: file.as_pcwstr(),
        lpParameters: params.as_pcwstr(),
        nShow: SW_HIDE.0,
        ..Default::default()
    };
    // SAFETY: all pointers in `info` outlive the call; hProcess is closed by OwnedHandle.
    unsafe {
        if let Err(e) = ShellExecuteExW(&mut info) {
            if e.code() == ERROR_CANCELLED.to_hresult() {
                return Err(ElevateError::Cancelled);
            }
            return Err(ElevateError::Failed(super::err_string(&e)));
        }
        if info.hProcess.is_invalid() {
            return Err(ElevateError::Failed("No process handle".into()));
        }
        let process = OwnedHandle(info.hProcess);
        if WaitForSingleObject(process.0, 120_000) != WAIT_OBJECT_0 {
            return Err(ElevateError::Failed(
                "Timed out waiting for the elevated helper".into(),
            ));
        }
        let mut code = 0u32;
        GetExitCodeProcess(process.0, &mut code)
            .map_err(|e| ElevateError::Failed(super::err_string(&e)))?;
        Ok(code)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn quotes_arguments_like_windows_expects() {
        assert_eq!(quote_args(&["a", "b c"]), r#"a "b c""#);
        assert_eq!(
            quote_args(&[r"C:\Program Files\x\"]),
            r#""C:\Program Files\x\\""#
        );
        assert_eq!(quote_args(&[r#"say "hi""#]), r#""say \"hi\"""#);
        assert_eq!(quote_args(&[""]), r#""""#);
        assert_eq!(quote_args(&[r"C:\plain\path.exe"]), r"C:\plain\path.exe");
    }

    #[test]
    fn elevation_check_does_not_panic() {
        let _ = is_elevated();
    }
}
