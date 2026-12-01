//! Shell launching: "Run new task" and opening the project's web pages.

use super::{err_string, WideString};
use windows::core::{w, PCWSTR};
use windows::Win32::Foundation::ERROR_CANCELLED;
use windows::Win32::UI::Shell::{ShellExecuteExW, SEE_MASK_NOASYNC, SHELLEXECUTEINFOW};
use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

/// Only the author's GitHub pages may be opened from the UI (About page links).
pub const ALLOWED_URL_PREFIXES: &[&str] = &["https://github.com/IvanowGG"];

pub fn is_allowed_url(url: &str) -> bool {
    let url = url.trim();
    !url.chars().any(|c| c.is_whitespace() || c == '"')
        && ALLOWED_URL_PREFIXES.iter().any(|p| {
            url.strip_prefix(p)
                .is_some_and(|rest| rest.is_empty() || rest.starts_with(['/', '#', '?']))
        })
}

/// Splits a "Run new task" command line into the file to start and its
/// parameters, like the Windows Run dialog does:
/// `"C:\A B\app.exe" -x` → (`C:\A B\app.exe`, `-x`), `C:\A B\app.exe -x` →
/// same, `notepad notes.txt` → (`notepad`, `notes.txt`). A whole line that
/// names an existing path (e.g. a folder with spaces) is started as is.
pub fn split_command(line: &str, exists: impl Fn(&str) -> bool) -> Option<(String, String)> {
    let line = line.trim();
    if line.is_empty() {
        return None;
    }
    if let Some(rest) = line.strip_prefix('"') {
        let (file, params) = rest.split_once('"').unwrap_or((rest, ""));
        let file = file.trim();
        return (!file.is_empty()).then(|| (file.to_string(), params.trim().to_string()));
    }
    if exists(line) {
        return Some((line.to_string(), String::new()));
    }
    let lower = line.to_ascii_lowercase();
    if let Some(i) = lower.find(".exe") {
        let end = i + 4;
        if end == line.len() || line[end..].starts_with(' ') {
            return Some((line[..end].to_string(), line[end..].trim().to_string()));
        }
    }
    let (file, params) = line.split_once(' ').unwrap_or((line, ""));
    Some((file.to_string(), params.trim().to_string()))
}

fn shell_execute(verb: PCWSTR, file: &str, params: &str) -> Result<(), String> {
    let file_w = WideString::new(file);
    let params_w = WideString::new(params);
    let mut info = SHELLEXECUTEINFOW {
        cbSize: std::mem::size_of::<SHELLEXECUTEINFOW>() as u32,
        fMask: SEE_MASK_NOASYNC,
        lpVerb: verb,
        lpFile: file_w.as_pcwstr(),
        lpParameters: if params.is_empty() {
            PCWSTR::null()
        } else {
            params_w.as_pcwstr()
        },
        nShow: SW_SHOWNORMAL.0,
        ..Default::default()
    };
    // SAFETY: every pointer in `info` outlives the call.
    unsafe { ShellExecuteExW(&mut info) }.map_err(|e| {
        if e.code() == ERROR_CANCELLED.to_hresult() {
            "cancelled".to_string()
        } else {
            err_string(&e)
        }
    })
}

/// Starts a program, document, folder or URL like Win+R. `admin` uses the
/// "runas" verb (Windows shows a UAC prompt).
pub fn run_task(line: &str, admin: bool) -> Result<(), String> {
    let (file, params) = split_command(line, |p| std::path::Path::new(p).exists())
        .ok_or_else(|| "Type the name of a program, folder, document or website.".to_string())?;
    let verb = if admin { w!("runas") } else { PCWSTR::null() };
    shell_execute(verb, &file, &params)
}

/// Opens one of the project's web pages in the default browser.
pub fn open_url(url: &str) -> Result<(), String> {
    if !is_allowed_url(url) {
        return Err(format!("Refusing to open {url}"));
    }
    shell_execute(w!("open"), url.trim(), "")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn split(line: &str) -> Option<(String, String)> {
        split_command(line, |p| p == r"C:\My Folder")
    }

    #[test]
    fn splits_like_the_run_dialog() {
        let s = |a: &str, b: &str| Some((a.to_string(), b.to_string()));
        assert_eq!(split("notepad"), s("notepad", ""));
        assert_eq!(split("  notepad   notes.txt "), s("notepad", "notes.txt"));
        assert_eq!(
            split(r#""C:\A B\app.exe" -x -y"#),
            s(r"C:\A B\app.exe", "-x -y")
        );
        assert_eq!(split(r"C:\A B\app.exe -x"), s(r"C:\A B\app.exe", "-x"));
        assert_eq!(split(r"C:\A B\APP.EXE"), s(r"C:\A B\APP.EXE", ""));
        assert_eq!(split(r"C:\My Folder"), s(r"C:\My Folder", ""));
        assert_eq!(split("cmd /k echo hi"), s("cmd", "/k echo hi"));
        assert_eq!(split("https://example.com"), s("https://example.com", ""));
        assert_eq!(split(r#""unterminated"#), s("unterminated", ""));
        assert_eq!(split("   "), None);
        assert_eq!(split(r#""""#), None);
    }

    #[test]
    fn only_project_urls_are_allowed() {
        assert!(is_allowed_url(
            "https://github.com/IvanowGG/nexus-taskmanager"
        ));
        assert!(is_allowed_url(
            "https://github.com/IvanowGG/nexus-taskmanager/releases"
        ));
        assert!(is_allowed_url(
            "https://github.com/IvanowGG/nexus-taskmanager/issues/new"
        ));
        assert!(is_allowed_url("https://github.com/IvanowGG"));
        assert!(!is_allowed_url("https://github.com/IvanowGGG"));
        assert!(!is_allowed_url("https://github.com.evil.example/IvanowGG"));
        assert!(!is_allowed_url(
            "http://github.com/IvanowGG/nexus-taskmanager"
        ));
        assert!(!is_allowed_url("file:///C:/Windows/System32/calc.exe"));
        assert!(!is_allowed_url(
            "https://github.com/IvanowGG/nexus-taskmanager\" calc"
        ));
        assert!(!is_allowed_url("C:\\Windows\\System32\\calc.exe"));
    }

    #[test]
    fn refuses_foreign_urls_without_launching() {
        assert!(open_url("https://example.com").is_err());
    }

    #[test]
    fn empty_task_is_an_error() {
        assert!(run_task("  ", false).is_err());
    }
}
