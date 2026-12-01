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
    /// Nexus is registered. `this_copy` is false when the registered path is
    /// another copy of Nexus (e.g. a dev build or an older install location).
    #[serde(rename_all = "camelCase")]
    Nexus { path: String, this_copy: bool },
    /// Some other tool (e.g. Process Explorer) is registered; `name` is a
    /// friendly name for it derived from the command.
    Other { command: String, name: String },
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
            if same_path(&exe, our_exe) {
                Ok(ReplacementStatus::Nexus {
                    path: exe,
                    this_copy: true,
                })
            } else if is_nexus_exe(&exe) {
                Ok(ReplacementStatus::Nexus {
                    path: exe,
                    this_copy: false,
                })
            } else {
                let name = tool_name(&cmd);
                Ok(ReplacementStatus::Other { command: cmd, name })
            }
        }
    }
}

/// A friendly name for the tool behind a `Debugger` command, shown in the
/// Settings card ("Another tool is active: Process Explorer").
pub fn tool_name(command: &str) -> String {
    let exe = command_exe(command);
    let file = exe.rsplit(['\\', '/']).next().unwrap_or_default();
    let stem = match file.len().checked_sub(4) {
        Some(i) if file[i..].eq_ignore_ascii_case(".exe") => &file[..i],
        _ => file,
    };
    let known = match stem.to_ascii_lowercase().as_str() {
        "procexp" | "procexp64" | "procexp64a" => Some("Process Explorer"),
        "systeminformer" => Some("System Informer"),
        "processhacker" => Some("Process Hacker"),
        "taskmgr" => Some("Windows Task Manager"),
        _ => None,
    };
    if let Some(k) = known {
        return k.to_string();
    }
    // "TaskManagerBeta" -> "Task Manager Beta", "my_tool-x64" -> "my tool x64".
    let mut out = String::new();
    let mut prev: Option<char> = None;
    for c in stem.chars() {
        let c = if c == '_' || c == '-' { ' ' } else { c };
        if let Some(p) = prev {
            let boundary = c.is_uppercase() && p.is_lowercase();
            if boundary && !out.ends_with(' ') {
                out.push(' ');
            }
        }
        if !(c == ' ' && out.ends_with(' ')) {
            out.push(c);
        }
        prev = Some(c);
    }
    let out = out.trim().to_string();
    if out.is_empty() {
        command.trim().to_string()
    } else {
        out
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
    if let ReplacementStatus::Other { command, .. } = status(reg, our_exe)? {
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
                path: EXE.to_string(),
                this_copy: true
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

    fn set_debugger(reg: &mut MemRegistry, value: &str) {
        reg.set_value(
            Hive::LocalMachine,
            IFEO_KEY,
            DEBUGGER,
            RegValue::String(value.into()),
        )
        .unwrap();
    }

    #[test]
    fn status_marks_this_copy_as_active() {
        let mut reg = MemRegistry::new();
        apply(&mut reg, EXE).unwrap();
        assert_eq!(
            status(&reg, EXE).unwrap(),
            ReplacementStatus::Nexus {
                path: EXE.into(),
                this_copy: true
            }
        );
        // Path comparison ignores case and slash style.
        let lower = EXE.to_lowercase().replace('\\', "/");
        assert!(matches!(
            status(&reg, &lower).unwrap(),
            ReplacementStatus::Nexus {
                this_copy: true,
                ..
            }
        ));
    }

    #[test]
    fn status_reports_another_nexus_copy() {
        let mut reg = MemRegistry::new();
        set_debugger(&mut reg, r#""D:\dev\target\debug\nexus-taskmanager.exe""#);
        assert_eq!(
            status(&reg, EXE).unwrap(),
            ReplacementStatus::Nexus {
                path: r"D:\dev\target\debug\nexus-taskmanager.exe".into(),
                this_copy: false
            }
        );
    }

    #[test]
    fn status_names_the_other_tool() {
        let mut reg = MemRegistry::new();
        set_debugger(
            &mut reg,
            r#""C:\Program Files\Task Manager Beta\TaskManagerBeta.exe""#,
        );
        assert_eq!(
            status(&reg, EXE).unwrap(),
            ReplacementStatus::Other {
                command: r#""C:\Program Files\Task Manager Beta\TaskManagerBeta.exe""#.into(),
                name: "Task Manager Beta".into()
            }
        );
        set_debugger(&mut reg, r"C:\Sysinternals\PROCEXP64.EXE /e");
        match status(&reg, EXE).unwrap() {
            ReplacementStatus::Other { name, .. } => assert_eq!(name, "Process Explorer"),
            s => panic!("unexpected {s:?}"),
        }
    }

    #[test]
    fn blank_debugger_means_windows_default() {
        let mut reg = MemRegistry::new();
        set_debugger(&mut reg, "   ");
        assert_eq!(status(&reg, EXE).unwrap(), ReplacementStatus::Windows);
    }

    #[test]
    fn status_serializes_for_the_ui() {
        let s = ReplacementStatus::Nexus {
            path: "x".into(),
            this_copy: false,
        };
        assert_eq!(
            serde_json::to_value(&s).unwrap(),
            serde_json::json!({"state": "nexus", "path": "x", "thisCopy": false})
        );
        let o = ReplacementStatus::Other {
            command: "c".into(),
            name: "n".into(),
        };
        assert_eq!(
            serde_json::to_value(&o).unwrap(),
            serde_json::json!({"state": "other", "command": "c", "name": "n"})
        );
    }

    #[test]
    fn tool_names() {
        assert_eq!(tool_name(r"C:\x\systeminformer.exe"), "System Informer");
        assert_eq!(
            tool_name(r#""C:\x\ProcessHacker.exe" -v"#),
            "Process Hacker"
        );
        assert_eq!(tool_name(r"C:\x\my_cool-tool.exe"), "my cool tool");
        assert_eq!(tool_name(r"C:\x\SuperTM.exe"), "Super TM");
        assert_eq!(tool_name("tool"), "tool");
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
