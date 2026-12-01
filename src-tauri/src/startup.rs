//! Startup apps: the `Run` registry keys plus the Startup folders, with the
//! enabled/disabled state Windows keeps under `Explorer\StartupApproved`.
//!
//! `StartupApproved` values are 12-byte REG_BINARY blobs. The first byte is
//! even (`0x02`, `0x06`) when the item is enabled and odd (`0x03`, `0x07`)
//! when disabled; bytes 4..12 hold the FILETIME of when it was disabled.
//! A missing value means "enabled".

use crate::registry::{Hive, RegValue, Registry};
use serde::{Deserialize, Serialize};
use std::io;

const RUN: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
const RUN_WOW: &str = r"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Run";
const APPROVED: &str = r"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Source {
    /// HKCU\...\Run
    UserRun,
    /// HKLM\...\Run
    MachineRun,
    /// HKLM\SOFTWARE\WOW6432Node\...\Run
    MachineRun32,
    /// %APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup
    UserFolder,
    /// %ProgramData%\Microsoft\Windows\Start Menu\Programs\StartUp
    MachineFolder,
}

impl Source {
    pub const ALL: [Source; 5] = [
        Source::UserRun,
        Source::MachineRun,
        Source::MachineRun32,
        Source::UserFolder,
        Source::MachineFolder,
    ];

    pub fn hive(self) -> Hive {
        match self {
            Source::UserRun | Source::UserFolder => Hive::CurrentUser,
            _ => Hive::LocalMachine,
        }
    }

    /// Key holding the items (only for registry sources).
    pub fn run_key(self) -> Option<&'static str> {
        match self {
            Source::UserRun | Source::MachineRun => Some(RUN),
            Source::MachineRun32 => Some(RUN_WOW),
            _ => None,
        }
    }

    /// Key holding the enabled/disabled flags.
    pub fn approved_key(self) -> String {
        let sub = match self {
            Source::UserRun | Source::MachineRun => "Run",
            Source::MachineRun32 => "Run32",
            Source::UserFolder | Source::MachineFolder => "StartupFolder",
        };
        format!(r"{APPROVED}\{sub}")
    }

    pub fn needs_admin(self) -> bool {
        self.hive() == Hive::LocalMachine
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StartupItem {
    /// Value name (registry) or file name (startup folder).
    pub name: String,
    /// The command line that runs at sign-in.
    pub command: String,
    /// Executable path extracted from the command (used for icons/publisher).
    pub exe: String,
    pub source: Source,
    pub enabled: bool,
    pub needs_admin: bool,
}

/// Decodes a `StartupApproved` blob. Unknown/short data counts as enabled.
pub fn is_enabled_flag(data: Option<&[u8]>) -> bool {
    match data.and_then(|d| d.first()) {
        Some(b) => b % 2 == 0,
        None => true,
    }
}

/// Encodes a `StartupApproved` blob. `now_filetime` is stored when disabling.
pub fn encode_flag(enabled: bool, now_filetime: u64) -> Vec<u8> {
    let mut out = vec![0u8; 12];
    if enabled {
        out[0] = 0x02;
    } else {
        out[0] = 0x03;
        out[4..12].copy_from_slice(&now_filetime.to_le_bytes());
    }
    out
}

/// Extracts the executable from a startup command line, expanding
/// `%VAR%` references with the given lookup.
pub fn command_exe(command: &str, env: &dyn Fn(&str) -> Option<String>) -> String {
    let expanded = expand_env(command.trim(), env);
    let c = expanded.trim();
    if let Some(rest) = c.strip_prefix('"') {
        return rest.split('"').next().unwrap_or_default().to_string();
    }
    let lower = c.to_ascii_lowercase();
    for ext in [".exe", ".bat", ".cmd", ".lnk"] {
        if let Some(i) = lower.find(ext) {
            return c[..i + ext.len()].to_string();
        }
    }
    c.split_whitespace().next().unwrap_or_default().to_string()
}

pub fn expand_env(s: &str, env: &dyn Fn(&str) -> Option<String>) -> String {
    let mut out = String::with_capacity(s.len());
    let mut rest = s;
    while let Some(start) = rest.find('%') {
        out.push_str(&rest[..start]);
        let after = &rest[start + 1..];
        match after.find('%') {
            Some(end) => {
                let var = &after[..end];
                match env(var) {
                    Some(v) if !var.is_empty() => out.push_str(&v),
                    _ => {
                        out.push('%');
                        out.push_str(var);
                        out.push('%');
                    }
                }
                rest = &after[end + 1..];
            }
            None => {
                out.push_str(&rest[start..]);
                rest = "";
            }
        }
    }
    out.push_str(rest);
    out
}

/// Lists all startup items. `folder_items` provides the files found in the
/// two startup folders as `(source, file name, full path)`.
pub fn list(
    reg: &dyn Registry,
    folder_items: &[(Source, String, String)],
    env: &dyn Fn(&str) -> Option<String>,
) -> io::Result<Vec<StartupItem>> {
    let mut items = Vec::new();
    for source in Source::ALL {
        let approved = reg.list_values(source.hive(), &source.approved_key())?;
        let flag = |name: &str| {
            approved
                .iter()
                .find(|(n, _)| n.eq_ignore_ascii_case(name))
                .and_then(|(_, v)| match v {
                    RegValue::Binary(b) => Some(b.as_slice()),
                    _ => None,
                })
        };
        if let Some(run) = source.run_key() {
            for (name, value) in reg.list_values(source.hive(), run)? {
                let RegValue::String(command) = value else {
                    continue;
                };
                if name.is_empty() {
                    continue;
                }
                items.push(StartupItem {
                    exe: command_exe(&command, env),
                    enabled: is_enabled_flag(flag(&name)),
                    name,
                    command,
                    source,
                    needs_admin: source.needs_admin(),
                });
            }
        } else {
            for (src, file, path) in folder_items.iter().filter(|(s, _, _)| *s == source) {
                if file.eq_ignore_ascii_case("desktop.ini") {
                    continue;
                }
                items.push(StartupItem {
                    name: file.clone(),
                    command: path.clone(),
                    exe: path.clone(),
                    source: *src,
                    enabled: is_enabled_flag(flag(file)),
                    needs_admin: src.needs_admin(),
                });
            }
        }
    }
    items.sort_by_key(|i| i.name.to_lowercase());
    Ok(items)
}

/// Enables or disables an item by writing its `StartupApproved` flag.
pub fn set_enabled(
    reg: &mut dyn Registry,
    source: Source,
    name: &str,
    enabled: bool,
    now_filetime: u64,
) -> io::Result<()> {
    reg.set_value(
        source.hive(),
        &source.approved_key(),
        name,
        RegValue::Binary(encode_flag(enabled, now_filetime)),
    )
}

/// Current time as a Windows FILETIME (100 ns ticks since 1601-01-01).
pub fn filetime_now() -> u64 {
    const EPOCH_DIFF_SECS: u64 = 11_644_473_600;
    let d = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default();
    (d.as_secs() + EPOCH_DIFF_SECS) * 10_000_000 + u64::from(d.subsec_nanos()) / 100
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::registry::MemRegistry;

    fn env(var: &str) -> Option<String> {
        match var.to_ascii_uppercase().as_str() {
            "PROGRAMFILES" => Some(r"C:\Program Files".into()),
            _ => None,
        }
    }

    fn sample() -> MemRegistry {
        let mut r = MemRegistry::new();
        r.set_value(
            Hive::CurrentUser,
            RUN,
            "Chat",
            RegValue::String(r#""C:\Apps\chat.exe" --hidden"#.into()),
        )
        .unwrap();
        r.set_value(
            Hive::LocalMachine,
            RUN,
            "Audio",
            RegValue::String(r"%ProgramFiles%\Audio\audio.exe /tray".into()),
        )
        .unwrap();
        r.set_value(
            Hive::LocalMachine,
            RUN_WOW,
            "Updater",
            RegValue::String(r"C:\Old App\upd.exe".into()),
        )
        .unwrap();
        r.set_value(
            Hive::CurrentUser,
            &Source::UserRun.approved_key(),
            "Chat",
            RegValue::Binary(encode_flag(false, 42)),
        )
        .unwrap();
        r
    }

    #[test]
    fn lists_registry_and_folder_items_with_flags() {
        let reg = sample();
        let folder = vec![
            (
                Source::UserFolder,
                "Notes.lnk".to_string(),
                r"C:\S\Notes.lnk".to_string(),
            ),
            (
                Source::UserFolder,
                "desktop.ini".to_string(),
                r"C:\S\desktop.ini".to_string(),
            ),
        ];
        let items = list(&reg, &folder, &env).unwrap();
        let names: Vec<_> = items.iter().map(|i| i.name.as_str()).collect();
        assert_eq!(names, ["Audio", "Chat", "Notes.lnk", "Updater"]);
        let chat = items.iter().find(|i| i.name == "Chat").unwrap();
        assert!(!chat.enabled);
        assert_eq!(chat.exe, r"C:\Apps\chat.exe");
        assert!(!chat.needs_admin);
        let audio = items.iter().find(|i| i.name == "Audio").unwrap();
        assert!(audio.enabled);
        assert!(audio.needs_admin);
        assert_eq!(audio.exe, r"C:\Program Files\Audio\audio.exe");
        let upd = items.iter().find(|i| i.name == "Updater").unwrap();
        assert_eq!(upd.source, Source::MachineRun32);
        assert_eq!(upd.exe, r"C:\Old App\upd.exe");
    }

    #[test]
    fn toggling_writes_startup_approved() {
        let mut reg = sample();
        set_enabled(&mut reg, Source::UserRun, "Chat", true, 0).unwrap();
        let items = list(&reg, &[], &env).unwrap();
        assert!(items.iter().find(|i| i.name == "Chat").unwrap().enabled);
        set_enabled(&mut reg, Source::MachineRun32, "Updater", false, 7).unwrap();
        let v = reg
            .get_value(
                Hive::LocalMachine,
                &Source::MachineRun32.approved_key(),
                "Updater",
            )
            .unwrap();
        assert_eq!(v, Some(RegValue::Binary(encode_flag(false, 7))));
    }

    #[test]
    fn flag_encoding_round_trips() {
        assert!(is_enabled_flag(None));
        assert!(is_enabled_flag(Some(&[0x02, 0, 0])));
        assert!(is_enabled_flag(Some(&[0x06])));
        assert!(!is_enabled_flag(Some(&[0x03])));
        assert!(!is_enabled_flag(Some(&[0x07])));
        let off = encode_flag(false, 0x0102_0304_0506_0708);
        assert_eq!(off.len(), 12);
        assert_eq!(&off[4..], &0x0102_0304_0506_0708u64.to_le_bytes());
        assert!(!is_enabled_flag(Some(&off)));
        assert!(is_enabled_flag(Some(&encode_flag(true, 99))));
    }

    #[test]
    fn expands_environment_variables() {
        assert_eq!(expand_env("%ProgramFiles%\\x", &env), r"C:\Program Files\x");
        assert_eq!(expand_env("%UNKNOWN%\\x", &env), r"%UNKNOWN%\x");
        assert_eq!(expand_env("50% off", &env), "50% off");
    }

    #[test]
    fn filetime_is_after_2020() {
        // 2020-01-01 as FILETIME.
        assert!(filetime_now() > 132_223_104_000_000_000);
    }

    #[test]
    fn machine_writes_fail_without_admin() {
        let mut reg = sample();
        reg.read_only.push((Hive::LocalMachine, "Software".into()));
        let err = set_enabled(&mut reg, Source::MachineRun, "Audio", false, 1).unwrap_err();
        assert_eq!(err.kind(), io::ErrorKind::PermissionDenied);
    }
}
