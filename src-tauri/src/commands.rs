//! Tauri commands invoked by the UI.

use crate::collector::model::{Snapshot, SystemInfo};
use crate::collector::tree;
use crate::helper::ElevatedOp;
use crate::ifeo::{self, ReplacementStatus};
use crate::registry::WinRegistry;
use crate::settings::{self, BackendSettings};
use crate::startup::{self, Source, StartupItem};
use crate::win::elevation::is_elevated;
use crate::win::icons::{self, FileMeta};
use crate::win::proc_ops::{self, OpError, Priority};
use crate::win::{services, sessions, shell};
use crate::AppState;
use serde::Serialize;
use serde_json::Value;
use std::collections::HashMap;
use tauri::{AppHandle, Manager, State};

fn exe_path() -> Result<String, String> {
    std::env::current_exe()
        .map(|p| p.to_string_lossy().into_owned())
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn system_info(state: State<'_, AppState>) -> SystemInfo {
    state
        .collector
        .lock()
        .unwrap_or_else(|p| p.into_inner())
        .system_info()
}

#[tauri::command]
pub fn latest_snapshot(state: State<'_, AppState>) -> Option<Snapshot> {
    state
        .last_snapshot
        .lock()
        .unwrap_or_else(|p| p.into_inner())
        .clone()
}

#[tauri::command]
pub fn load_settings(state: State<'_, AppState>) -> Value {
    state
        .settings
        .lock()
        .unwrap_or_else(|p| p.into_inner())
        .clone()
}

#[tauri::command]
pub fn save_settings(
    app: AppHandle,
    state: State<'_, AppState>,
    value: Value,
) -> Result<(), String> {
    if !value.is_object() {
        return Err("settings must be an object".into());
    }
    let before =
        BackendSettings::from_value(&state.settings.lock().unwrap_or_else(|p| p.into_inner()));
    settings::save(&state.settings_path, &value).map_err(|e| e.to_string())?;
    *state.settings.lock().unwrap_or_else(|p| p.into_inner()) = value.clone();
    let after = BackendSettings::from_value(&value);
    crate::apply_backend_settings(&app, &before, &after);
    Ok(())
}

#[tauri::command]
pub fn set_paused(state: State<'_, AppState>, paused: bool) {
    state
        .paused
        .store(paused, std::sync::atomic::Ordering::Relaxed);
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KillFailure {
    pid: u32,
    message: String,
    access_denied: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KillResult {
    killed: Vec<u32>,
    failed: Vec<KillFailure>,
}

fn target_pids(state: &AppState, pid: u32, tree_mode: bool) -> Vec<u32> {
    if !tree_mode {
        return vec![pid];
    }
    let snap = state
        .last_snapshot
        .lock()
        .unwrap_or_else(|p| p.into_inner());
    let Some(procs) = snap.as_ref().and_then(|s| s.processes.as_ref()) else {
        return vec![pid];
    };
    let pairs: Vec<(u32, Option<u32>)> = procs.iter().map(|p| (p.pid, p.ppid)).collect();
    let starts: HashMap<u32, u64> = procs.iter().map(|p| (p.pid, p.start_time)).collect();
    tree::descendants(pid, &pairs, &starts)
}

#[tauri::command]
pub fn end_process(state: State<'_, AppState>, pid: u32, tree: bool) -> KillResult {
    let me = std::process::id();
    let mut result = KillResult {
        killed: vec![],
        failed: vec![],
    };
    for p in target_pids(&state, pid, tree) {
        if p == me {
            continue;
        }
        match proc_ops::terminate(p) {
            Ok(()) => result.killed.push(p),
            Err(e) => result.failed.push(KillFailure {
                pid: p,
                message: e.message,
                access_denied: e.access_denied,
            }),
        }
    }
    result
}

#[tauri::command]
pub async fn end_process_elevated(pids: Vec<u32>) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || ElevatedOp::Kill { pids }.run_elevated())
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn get_priority(pid: u32) -> Option<Priority> {
    proc_ops::get_priority(pid)
}

#[tauri::command]
pub async fn set_priority(pid: u32, priority: Priority, elevate: bool) -> Result<(), OpError> {
    if elevate {
        return tauri::async_runtime::spawn_blocking(move || {
            ElevatedOp::Priority { pid, priority }.run_elevated()
        })
        .await
        .map_err(|e| OpError {
            message: e.to_string(),
            access_denied: false,
        })?
        .map_err(|message| OpError {
            message,
            access_denied: false,
        });
    }
    proc_ops::set_priority(pid, priority)
}

#[tauri::command]
pub fn open_file_location(path: String) -> Result<(), String> {
    proc_ops::open_location(&path)
}

#[tauri::command]
pub fn show_properties(path: String) -> Result<(), String> {
    proc_ops::show_properties(&path)
}

#[tauri::command]
pub async fn file_meta(
    state: State<'_, AppState>,
    paths: Vec<String>,
) -> Result<HashMap<String, FileMeta>, String> {
    let cache = state.meta_cache.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut out = HashMap::new();
        for path in paths {
            if let Some(m) = cache.lock().unwrap_or_else(|p| p.into_inner()).get(&path) {
                out.insert(path, m.clone());
                continue;
            }
            let meta = icons::file_meta(&path);
            cache
                .lock()
                .unwrap_or_else(|p| p.into_inner())
                .insert(path.clone(), meta.clone());
            out.insert(path, meta);
        }
        out
    })
    .await
    .map_err(|e| e.to_string())
}

fn startup_folders() -> Vec<(Source, String, String)> {
    let mut out = Vec::new();
    let dirs = [
        (
            Source::UserFolder,
            std::env::var("APPDATA")
                .ok()
                .map(|a| format!(r"{a}\Microsoft\Windows\Start Menu\Programs\Startup")),
        ),
        (
            Source::MachineFolder,
            std::env::var("ProgramData")
                .ok()
                .map(|a| format!(r"{a}\Microsoft\Windows\Start Menu\Programs\StartUp")),
        ),
    ];
    for (source, dir) in dirs {
        let Some(dir) = dir else { continue };
        if let Ok(entries) = std::fs::read_dir(&dir) {
            for e in entries.flatten() {
                if e.file_type().map(|t| t.is_file()).unwrap_or(false) {
                    out.push((
                        source,
                        e.file_name().to_string_lossy().into_owned(),
                        e.path().to_string_lossy().into_owned(),
                    ));
                }
            }
        }
    }
    out
}

#[tauri::command]
pub fn list_startup() -> Result<Vec<StartupItem>, String> {
    startup::list(&WinRegistry, &startup_folders(), &|v| std::env::var(v).ok())
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn set_startup_enabled(
    source: Source,
    name: String,
    enabled: bool,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        if source.needs_admin() && !is_elevated() {
            return ElevatedOp::Startup {
                source,
                name,
                enabled,
            }
            .run_elevated();
        }
        startup::set_enabled(
            &mut WinRegistry,
            source,
            &name,
            enabled,
            startup::filetime_now(),
        )
        .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn list_services() -> Result<Vec<services::ServiceInfo>, String> {
    tauri::async_runtime::spawn_blocking(services::list)
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn control_service(name: String, start: bool) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let action = if start {
            services::Action::Start
        } else {
            services::Action::Stop
        };
        match services::control(&name, action) {
            Ok(()) => Ok(()),
            Err(e) if e.access_denied && !is_elevated() => {
                ElevatedOp::Service { name, start }.run_elevated()
            }
            Err(e) => Err(e.message),
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn list_sessions() -> Vec<sessions::SessionInfo> {
    sessions::list()
}

#[tauri::command]
pub fn taskmgr_status() -> Result<ReplacementStatus, String> {
    ifeo::status(&WinRegistry, &exe_path()?).map_err(|e| e.to_string())
}

/// Replaces (or restores) Task Manager. Needs admin rights: if we are not
/// elevated, a UAC prompt is shown for a one-shot elevated helper.
#[tauri::command]
pub async fn taskmgr_set(replace: bool) -> Result<ReplacementStatus, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let exe = exe_path()?;
        if is_elevated() {
            let mut reg = WinRegistry;
            let r = if replace {
                ifeo::apply(&mut reg, &exe)
            } else {
                ifeo::restore(&mut reg, &exe)
            };
            return r.map_err(|e| e.to_string());
        }
        let op = if replace {
            ElevatedOp::IfeoApply { exe: exe.clone() }
        } else {
            ElevatedOp::IfeoRestore { exe: exe.clone() }
        };
        op.run_elevated()?;
        ifeo::status(&WinRegistry, &exe).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// "Run new task": starts a program, folder, document or URL like Win+R.
#[tauri::command]
pub async fn run_task(command: String, admin: bool) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || shell::run_task(&command, admin))
        .await
        .map_err(|e| e.to_string())?
}

/// Opens one of the project's pages (About page links) in the browser.
#[tauri::command]
pub fn open_url(url: String) -> Result<(), String> {
    shell::open_url(&url)
}

#[tauri::command]
pub fn show_main(app: AppHandle) {
    crate::show_main_window(&app);
}

#[tauri::command]
pub fn hide_mini(app: AppHandle) {
    if let Some(w) = app.get_webview_window("mini") {
        let _ = w.hide();
    }
}

#[tauri::command]
pub fn quit_app(app: AppHandle) {
    app.exit(0);
}
