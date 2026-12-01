//! "Replace Task Manager" via Image File Execution Options.
//!
//! Windows looks up
//! `HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Image File Execution Options\taskmgr.exe`
//! whenever `taskmgr.exe` is started (Ctrl+Shift+Esc, the taskbar menu, Ctrl+Alt+Del).
//! If that key has a `Debugger` string value, Windows starts the debugger
//! instead and passes the original command line as arguments. This is the
//! documented mechanism Sysinternals Process Explorer uses for the same feature.
//!
//! Applying the replacement remembers any previous `Debugger` value so that
//! "Restore Windows Task Manager" puts the machine back exactly as it was.

use crate::registry::{Hive, RegValue, Registry};
use serde::Serialize;
use std::io;

pub const IFEO_KEY: &str =
    r"SOFTWARE\Microsoft\Windows NT\CurrentVersion\Image File Execution Options\taskmgr.exe";
pub const DEBUGGER: &str = "Debugger";
/// Where the previous `Debugger` value (if any) is stashed while Nexus is active.
pub const BACKUP: &str = "NexusPreviousDebugger";

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "state", rename_all = "camelCase")]
pub enum ReplacementStatus {
    /// No debugger set: Ctrl+Shift+Esc opens the Windows Task Manager.
    Windows,
    /// Our executable is registered.
    Nexus { path: String },
    /// Some other tool (e.g. Process Explorer) is registered.
    Other { command: String },
}

/// Builds the `Debugger` value for an executable path (always quoted).
pub fn debugger_command(exe: &str) -> String {
    format!("\"{}\"", exe.trim_matches('"'))
}

/// Extracts the executable from a `Debugger` command line.
pub fn command_exe(command: &str) -> String {
    let c = command.trim();
    if let Some(rest) = c.strip_prefix('"') {
        rest.split('"').next().unwrap_or_default().to_string()
    } else {
        // An unquoted command: take everything up to ".exe" so paths with spaces still work.
        let lower = c.to_ascii_lowercase();
        match lower.find(".exe") {
            Some(i) => c[..i + 4].to_string(),
            None => c.split_whitespace().next().unwrap_or_default().to_string(),
        }
    }
}

fn same_path(a: &str, b: &str) -> bool {
    let n = |s: &str| {
        s.trim()
            .trim_matches('"')
            .replace('/', "\\")
            .to_ascii_lowercase()
    };
    n(a) == n(b)
}

pub fn status(reg: &dyn Registry, our_exe: &str) -> io::Result<ReplacementStatus> {
    match reg.get_string(Hive::LocalMachine, IFEO_KEY, DEBUGGER)? {
        None => Ok(ReplacementStatus::Windows),
        Some(cmd) if cmd.trim().is_empty() => Ok(ReplacementStatus::Windows),
        Some(cmd) => {
            let exe = command_exe(&cmd);
            if same_path(&exe, our_exe) || is_nexus_exe(&exe) {
                Ok(ReplacementStatus::Nexus { path: exe })
            } else {
                Ok(ReplacementStatus::Other { command: cmd })
            }
        }
    }
}

/// True for any installed copy of this app (the path may differ between
/// a dev build and the installed build).
fn is_nexus_exe(exe: &str) -> bool {
    let file = exe.rsplit(['\\', '/']).next().unwrap_or_default();
    file.eq_ignore_ascii_case("nexus-taskmanager.exe")
        || file.eq_ignore_ascii_case("Nexus Task Manager.exe")
}

/// Registers `our_exe` as the Task Manager replacement.
pub fn apply(reg: &mut dyn Registry, our_exe: &str) -> io::Result<ReplacementStatus> {
    if let ReplacementStatus::Other { command } = status(reg, our_exe)? {
        // Keep whatever was there so restore can put it back.
        reg.set_value(
            Hive::LocalMachine,
            IFEO_KEY,
            BACKUP,
            RegValue::String(command),
        )?;
    }
    reg.set_value(
        Hive::LocalMachine,
        IFEO_KEY,
        DEBUGGER,
        RegValue::String(debugger_command(our_exe)),
    )?;
    status(reg, our_exe)
}

/// Removes the replacement, restoring a previous debugger if one was saved.
pub fn restore(reg: &mut dyn Registry, our_exe: &str) -> io::Result<ReplacementStatus> {
    match status(reg, our_exe)? {
        ReplacementStatus::Nexus { .. } => {
            match reg.get_string(Hive::LocalMachine, IFEO_KEY, BACKUP)? {
                Some(prev) => reg.set_value(
                    Hive::LocalMachine,
                    IFEO_KEY,
                    DEBUGGER,
                    RegValue::String(prev),
                )?,
                None => reg.delete_value(Hive::LocalMachine, IFEO_KEY, DEBUGGER)?,
            }
            reg.delete_value(Hive::LocalMachine, IFEO_KEY, BACKUP)?;
            reg.delete_key_if_empty(Hive::LocalMachine, IFEO_KEY)?;
        }
        // Never remove another tool's registration.
        ReplacementStatus::Other { .. } | ReplacementStatus::Windows => {
            reg.delete_value(Hive::LocalMachine, IFEO_KEY, BACKUP)?;
        }
    }
    status(reg, our_exe)
}

/// True when the app was started by Windows in place of Task Manager:
/// the first argument is the path of `taskmgr.exe`.
pub fn launched_as_taskmgr<S: AsRef<str>>(args: &[S]) -> bool {
    args.iter().skip(1).any(|a| {
        let a = a.as_ref().trim_matches('"');
        a.rsplit(['\\', '/'])
            .next()
            .is_some_and(|f| f.eq_ignore_ascii_case("taskmgr.exe"))
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::registry::MemRegistry;

    const EXE: &str = r"C:\Program Files\Nexus Task Manager\nexus-taskmanager.exe";

    #[test]
    fn default_state_is_windows() {
        let reg = MemRegistry::new();
        assert_eq!(status(&reg, EXE).unwrap(), ReplacementStatus::Windows);
    }

    #[test]
    fn apply_sets_quoted_debugger_and_restore_removes_everything() {
        let mut reg = MemRegistry::new();
        let s = apply(&mut reg, EXE).unwrap();
        assert_eq!(
            s,
            ReplacementStatus::Nexus {
                path: EXE.to_string()
            }
        );
        assert_eq!(
            reg.get_string(Hive::LocalMachine, IFEO_KEY, DEBUGGER)
                .unwrap(),
            Some(format!("\"{EXE}\""))
        );
        let s = restore(&mut reg, EXE).unwrap();
        assert_eq!(s, ReplacementStatus::Windows);
        assert!(
            !reg.key_exists(Hive::LocalMachine, IFEO_KEY),
            "empty key removed"
        );
    }

    #[test]
    fn apply_is_idempotent() {
        let mut reg = MemRegistry::new();
        apply(&mut reg, EXE).unwrap();
        apply(&mut reg, EXE).unwrap();
        assert_eq!(
            reg.get_value(Hive::LocalMachine, IFEO_KEY, BACKUP).unwrap(),
            None
        );
        restore(&mut reg, EXE).unwrap();
        assert_eq!(status(&reg, EXE).unwrap(), ReplacementStatus::Windows);
    }

    #[test]
    fn previous_debugger_is_backed_up_and_restored() {
        let mut reg = MemRegistry::new();
        let procexp = r#""C:\Tools\procexp64.exe""#;
        reg.set_value(
            Hive::LocalMachine,
            IFEO_KEY,
            DEBUGGER,
            RegValue::String(procexp.into()),
        )
        .unwrap();
        assert!(matches!(
            status(&reg, EXE).unwrap(),
            ReplacementStatus::Other { .. }
        ));
        apply(&mut reg, EXE).unwrap();
        assert_eq!(
            reg.get_string(Hive::LocalMachine, IFEO_KEY, BACKUP)
                .unwrap(),
            Some(procexp.into())
        );
        restore(&mut reg, EXE).unwrap();
        assert_eq!(
            reg.get_string(Hive::LocalMachine, IFEO_KEY, DEBUGGER)
                .unwrap(),
            Some(procexp.into())
        );
        assert_eq!(
            reg.get_value(Hive::LocalMachine, IFEO_KEY, BACKUP).unwrap(),
            None
        );
    }

    #[test]
    fn restore_never_removes_another_tools_debugger() {
        let mut reg = MemRegistry::new();
        reg.set_value(
            Hive::LocalMachine,
            IFEO_KEY,
            DEBUGGER,
            RegValue::String(r"C:\x\other.exe".into()),
        )
        .unwrap();
        restore(&mut reg, EXE).unwrap();
        assert!(matches!(
            status(&reg, EXE).unwrap(),
            ReplacementStatus::Other { .. }
        ));
    }

    #[test]
    fn other_values_in_the_key_are_kept() {
        let mut reg = MemRegistry::new();
        reg.set_value(Hive::LocalMachine, IFEO_KEY, "UseFilter", RegValue::Other)
            .unwrap();
        apply(&mut reg, EXE).unwrap();
        restore(&mut reg, EXE).unwrap();
        assert!(reg.key_exists(Hive::LocalMachine, IFEO_KEY));
        assert_eq!(
            reg.list_values(Hive::LocalMachine, IFEO_KEY).unwrap().len(),
            1
        );
    }

    #[test]
    fn write_failure_is_reported() {
        let mut reg = MemRegistry::new();
        reg.read_only.push((Hive::LocalMachine, "SOFTWARE".into()));
        let err = apply(&mut reg, EXE).unwrap_err();
        assert_eq!(err.kind(), io::ErrorKind::PermissionDenied);
    }

    #[test]
    fn recognises_other_install_locations_of_nexus() {
        let mut reg = MemRegistry::new();
        apply(&mut reg, r"D:\dev\target\release\nexus-taskmanager.exe").unwrap();
        assert!(matches!(
            status(&reg, EXE).unwrap(),
            ReplacementStatus::Nexus { .. }
        ));
    }

    #[test]
    fn parses_debugger_commands() {
        assert_eq!(command_exe(r#""C:\A B\x.exe" /flag"#), r"C:\A B\x.exe");
        assert_eq!(command_exe(r"C:\A B\x.exe /flag"), r"C:\A B\x.exe");
        assert_eq!(command_exe("tool"), "tool");
        assert_eq!(debugger_command(r#""C:\x.exe""#), r#""C:\x.exe""#);
    }

    #[test]
    fn detects_taskmgr_launch_arguments() {
        assert!(launched_as_taskmgr(&[
            "nexus.exe",
            r"C:\WINDOWS\system32\taskmgr.exe",
            "/4"
        ]));
        assert!(launched_as_taskmgr(&[
            "nexus.exe",
            r#""C:\Windows\System32\Taskmgr.exe""#
        ]));
        assert!(!launched_as_taskmgr(&["nexus.exe"]));
        assert!(!launched_as_taskmgr(&["nexus.exe", "--minimized"]));
    }
}
