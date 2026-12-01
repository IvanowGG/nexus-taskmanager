//! Privileged one-shot operations.
//!
//! When an action needs administrator rights (writing HKLM, controlling a
//! service, ending an elevated process), the app starts a second copy of
//! itself through the UAC "runas" verb with `--nexus-elevated <op> ...`.
//! That copy performs the single operation, exits with a status code, and
//! never opens a window.

use crate::registry::WinRegistry;
use crate::startup::{self, Source};
use crate::win::proc_ops::{self, Priority};
use crate::win::services;

pub const FLAG: &str = "--nexus-elevated";

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ElevatedOp {
    IfeoApply {
        exe: String,
    },
    IfeoRestore {
        exe: String,
    },
    Service {
        name: String,
        start: bool,
    },
    Startup {
        source: Source,
        name: String,
        enabled: bool,
    },
    Kill {
        pids: Vec<u32>,
    },
    Priority {
        pid: u32,
        priority: Priority,
    },
}

fn source_name(s: Source) -> String {
    serde_json::to_value(s)
        .ok()
        .and_then(|v| v.as_str().map(str::to_string))
        .unwrap_or_default()
}

impl ElevatedOp {
    /// Arguments for the elevated child (without the program name).
    pub fn to_args(&self) -> Vec<String> {
        let mut a = vec![FLAG.to_string()];
        match self {
            ElevatedOp::IfeoApply { exe } => a.extend(["ifeo-apply".into(), exe.clone()]),
            ElevatedOp::IfeoRestore { exe } => a.extend(["ifeo-restore".into(), exe.clone()]),
            ElevatedOp::Service { name, start } => a.extend([
                "service".into(),
                if *start { "start" } else { "stop" }.into(),
                name.clone(),
            ]),
            ElevatedOp::Startup {
                source,
                name,
                enabled,
            } => a.extend([
                "startup".into(),
                source_name(*source),
                if *enabled { "1" } else { "0" }.into(),
                name.clone(),
            ]),
            ElevatedOp::Kill { pids } => {
                a.push("kill".into());
                a.extend(pids.iter().map(u32::to_string));
            }
            ElevatedOp::Priority { pid, priority } => {
                a.extend(["priority".into(), pid.to_string(), priority.as_str().into()])
            }
        }
        a
    }

    /// Parses the full argv (`argv[0]` is the program). Returns `None` when
    /// this is not a helper invocation, `Some(Err)` for malformed input.
    pub fn parse<S: AsRef<str>>(argv: &[S]) -> Option<Result<Self, String>> {
        let args: Vec<&str> = argv.iter().map(AsRef::as_ref).collect();
        let pos = args.iter().position(|a| *a == FLAG)?;
        let rest = &args[pos + 1..];
        let bad = || Err(format!("bad helper arguments: {rest:?}"));
        Some(match rest {
            ["ifeo-apply", exe] => Ok(ElevatedOp::IfeoApply {
                exe: exe.to_string(),
            }),
            ["ifeo-restore", exe] => Ok(ElevatedOp::IfeoRestore {
                exe: exe.to_string(),
            }),
            ["service", action @ ("start" | "stop"), name] => Ok(ElevatedOp::Service {
                name: name.to_string(),
                start: *action == "start",
            }),
            ["startup", source, flag @ ("0" | "1"), name] => {
                match serde_json::from_value::<Source>(serde_json::Value::String(
                    source.to_string(),
                )) {
                    Ok(source) => Ok(ElevatedOp::Startup {
                        source,
                        name: name.to_string(),
                        enabled: *flag == "1",
                    }),
                    Err(_) => bad(),
                }
            }
            ["kill", pids @ ..] if !pids.is_empty() => pids
                .iter()
                .map(|p| p.parse::<u32>())
                .collect::<Result<Vec<_>, _>>()
                .map(|pids| ElevatedOp::Kill { pids })
                .or_else(|_| bad()),
            ["priority", pid, prio] => match (pid.parse(), Priority::parse(prio)) {
                (Ok(pid), Some(priority)) => Ok(ElevatedOp::Priority { pid, priority }),
                _ => bad(),
            },
            _ => bad(),
        })
    }

    /// Performs the operation in the current (elevated) process.
    pub fn execute(&self) -> Result<(), String> {
        let mut reg = WinRegistry;
        match self {
            ElevatedOp::IfeoApply { exe } => crate::ifeo::apply(&mut reg, exe)
                .map(|_| ())
                .map_err(|e| e.to_string()),
            ElevatedOp::IfeoRestore { exe } => crate::ifeo::restore(&mut reg, exe)
                .map(|_| ())
                .map_err(|e| e.to_string()),
            ElevatedOp::Service { name, start } => services::control(
                name,
                if *start {
                    services::Action::Start
                } else {
                    services::Action::Stop
                },
            )
            .map_err(|e| e.message),
            ElevatedOp::Startup {
                source,
                name,
                enabled,
            } => startup::set_enabled(&mut reg, *source, name, *enabled, startup::filetime_now())
                .map_err(|e| e.to_string()),
            ElevatedOp::Kill { pids } => {
                let errors: Vec<String> = pids
                    .iter()
                    .filter_map(|p| proc_ops::terminate(*p).err().map(|e| e.message))
                    .collect();
                if errors.is_empty() {
                    Ok(())
                } else {
                    Err(errors.join("; "))
                }
            }
            ElevatedOp::Priority { pid, priority } => {
                proc_ops::set_priority(*pid, *priority).map_err(|e| e.message)
            }
        }
    }

    /// Runs the operation in an elevated copy of this executable.
    pub fn run_elevated(&self) -> Result<(), String> {
        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        match crate::win::elevation::run_elevated(&exe.to_string_lossy(), &self.to_args()) {
            Ok(0) => Ok(()),
            Ok(code) => Err(format!("The elevated operation failed (exit code {code}).")),
            Err(e) => Err(e.to_string()),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn roundtrip(op: ElevatedOp) {
        let mut argv = vec!["nexus.exe".to_string()];
        argv.extend(op.to_args());
        assert_eq!(ElevatedOp::parse(&argv), Some(Ok(op)));
    }

    #[test]
    fn all_ops_round_trip_through_arguments() {
        roundtrip(ElevatedOp::IfeoApply {
            exe: r"C:\Program Files\N\n.exe".into(),
        });
        roundtrip(ElevatedOp::IfeoRestore {
            exe: r"C:\n.exe".into(),
        });
        roundtrip(ElevatedOp::Service {
            name: "Spooler".into(),
            start: false,
        });
        roundtrip(ElevatedOp::Service {
            name: "Spooler".into(),
            start: true,
        });
        roundtrip(ElevatedOp::Startup {
            source: Source::MachineRun32,
            name: "My App".into(),
            enabled: false,
        });
        roundtrip(ElevatedOp::Kill { pids: vec![10, 20] });
        roundtrip(ElevatedOp::Priority {
            pid: 5,
            priority: Priority::High,
        });
    }

    #[test]
    fn normal_launches_are_not_helper_invocations() {
        assert_eq!(ElevatedOp::parse(&["nexus.exe"]), None);
        assert_eq!(
            ElevatedOp::parse(&["nexus.exe", r"C:\Windows\System32\taskmgr.exe"]),
            None
        );
    }

    #[test]
    fn malformed_helper_arguments_are_errors() {
        for args in [
            vec!["x", FLAG],
            vec!["x", FLAG, "kill"],
            vec!["x", FLAG, "kill", "abc"],
            vec!["x", FLAG, "service", "pause", "s"],
            vec!["x", FLAG, "startup", "nowhere", "1", "a"],
            vec!["x", FLAG, "priority", "1", "turbo"],
        ] {
            assert!(matches!(ElevatedOp::parse(&args), Some(Err(_))), "{args:?}");
        }
    }
}
