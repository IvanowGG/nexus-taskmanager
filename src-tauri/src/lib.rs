//! Nexus Task Manager — Tauri backend.

pub mod autostart;
pub mod collector;
pub mod commands;
pub mod helper;
pub mod ifeo;
pub mod registry;
pub mod settings;
pub mod startup;
pub mod tray;
pub mod win;

use collector::model::Snapshot;
use collector::Collector;
use serde_json::Value;
use settings::BackendSettings;
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::image::Image;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

pub struct AppState {
    pub collector: Arc<Mutex<Collector>>,
    pub last_snapshot: Arc<Mutex<Option<Snapshot>>>,
    pub settings: Mutex<Value>,
    pub settings_path: PathBuf,
    pub meta_cache: Arc<Mutex<HashMap<String, win::icons::FileMeta>>>,
    pub refresh_ms: Arc<AtomicU64>,
    pub paused: Arc<AtomicBool>,
}

const TRAY_ID: &str = "nexus-tray";
const MINI_W: f64 = 320.0;
const MINI_H: f64 = 214.0;

pub fn show_main_window(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

fn toggle_main_window(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let visible = w.is_visible().unwrap_or(false) && !w.is_minimized().unwrap_or(false);
        if visible && w.is_focused().unwrap_or(false) {
            let _ = w.hide();
        } else {
            show_main_window(app);
        }
    }
}

/// Shows the small CPU/RAM pop-up next to the tray icon (or hides it).
fn toggle_mini(app: &AppHandle, anchor: Option<PhysicalPosition<f64>>) {
    if let Some(w) = app.get_webview_window("mini") {
        if w.is_visible().unwrap_or(false) {
            let _ = w.hide();
            return;
        }
        place_mini(&w, anchor);
        let _ = w.show();
        let _ = w.set_focus();
        return;
    }
    let Ok(w) = WebviewWindowBuilder::new(app, "mini", WebviewUrl::App("index.html#mini".into()))
        .title("Nexus mini")
        .inner_size(MINI_W, MINI_H)
        .resizable(false)
        .decorations(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .visible(false)
        .shadow(true)
        .background_color(tauri::window::Color(11, 13, 20, 255))
        .build()
    else {
        return;
    };
    place_mini(&w, anchor);
    let _ = w.show();
    let _ = w.set_focus();
    let handle = w.clone();
    w.on_window_event(move |e| {
        if let tauri::WindowEvent::Focused(false) = e {
            let _ = handle.hide();
        }
    });
}

fn place_mini(w: &tauri::WebviewWindow, anchor: Option<PhysicalPosition<f64>>) {
    let Ok(Some(monitor)) = w.primary_monitor() else {
        return;
    };
    let scale = monitor.scale_factor();
    let area = monitor.work_area();
    let (mw, mh) = ((MINI_W * scale) as i32, (MINI_H * scale) as i32);
    let margin = (12.0 * scale) as i32;
    let right = area.position.x + area.size.width as i32;
    let bottom = area.position.y + area.size.height as i32;
    let mut x = right - mw - margin;
    if let Some(a) = anchor {
        x = (a.x as i32 - mw / 2).clamp(area.position.x + margin, right - mw - margin);
    }
    let y = bottom - mh - margin;
    let _ = w.set_position(PhysicalPosition::new(x, y));
}

fn register_hotkey(app: &AppHandle, hotkey: &str) {
    let gs = app.global_shortcut();
    let _ = gs.unregister_all();
    let hotkey = hotkey.trim();
    if hotkey.is_empty() {
        return;
    }
    if let Err(e) = gs.register(hotkey) {
        eprintln!("could not register hotkey {hotkey}: {e}");
    }
}

/// Applies the settings the backend is responsible for.
pub fn apply_backend_settings(app: &AppHandle, before: &BackendSettings, after: &BackendSettings) {
    let state = app.state::<AppState>();
    state.refresh_ms.store(after.refresh_ms, Ordering::Relaxed);
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.set_always_on_top(after.always_on_top);
    }
    if before.hotkey != after.hotkey {
        register_hotkey(app, &after.hotkey);
    }
    let mut reg = registry::WinRegistry;
    let currently = autostart::is_enabled(&reg).unwrap_or(false);
    if currently != after.launch_at_login {
        if let Ok(exe) = std::env::current_exe() {
            let _ = autostart::set(&mut reg, &exe.to_string_lossy(), after.launch_at_login);
        }
    }
}

fn build_tray(app: &AppHandle) -> tauri::Result<()> {
    let show = MenuItem::with_id(app, "show", "Open Nexus", true, None::<&str>)?;
    let mini = MenuItem::with_id(app, "mini", "Mini monitor", true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&show, &mini, &sep, &quit])?;
    TrayIconBuilder::with_id(TRAY_ID)
        .icon(Image::new_owned(
            tray::render(0.0, 0.0),
            tray::SIZE,
            tray::SIZE,
        ))
        .tooltip("Nexus Task Manager")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "show" => show_main_window(app),
            "mini" => toggle_mini(app, None),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| match event {
            TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                position,
                ..
            } => toggle_mini(tray.app_handle(), Some(position)),
            TrayIconEvent::DoubleClick {
                button: MouseButton::Left,
                ..
            } => show_main_window(tray.app_handle()),
            _ => {}
        })
        .build(app)?;
    Ok(())
}

fn spawn_sampler(app: AppHandle) {
    let state = app.state::<AppState>();
    let collector = state.collector.clone();
    let last = state.last_snapshot.clone();
    let refresh = state.refresh_ms.clone();
    let paused = state.paused.clone();
    std::thread::Builder::new()
        .name("nexus-sampler".into())
        .spawn(move || loop {
            let started = Instant::now();
            let main_visible = app
                .get_webview_window("main")
                .map(|w| w.is_visible().unwrap_or(false) && !w.is_minimized().unwrap_or(false))
                .unwrap_or(false);
            if !paused.load(Ordering::Relaxed) || !main_visible {
                let snap = collector
                    .lock()
                    .unwrap_or_else(|p| p.into_inner())
                    .sample(main_visible);
                if let Some(tray) = app.tray_by_id(TRAY_ID) {
                    let mem_pct = if snap.memory.total > 0 {
                        snap.memory.used as f32 * 100.0 / snap.memory.total as f32
                    } else {
                        0.0
                    };
                    let _ = tray.set_icon(Some(Image::new_owned(
                        tray::render(snap.cpu.total, mem_pct),
                        tray::SIZE,
                        tray::SIZE,
                    )));
                    let _ = tray.set_tooltip(Some(tray::tooltip(
                        snap.cpu.total,
                        snap.memory.used,
                        snap.memory.total,
                    )));
                }
                let _ = app.emit("snapshot", &snap);
                let mut guard = last.lock().unwrap_or_else(|p| p.into_inner());
                let keep = guard.as_mut().and_then(|s| s.processes.take());
                let mut snap = snap;
                if snap.processes.is_none() {
                    snap.processes = keep;
                }
                *guard = Some(snap);
            }
            let wait = Duration::from_millis(refresh.load(Ordering::Relaxed));
            std::thread::sleep(
                wait.saturating_sub(started.elapsed())
                    .max(Duration::from_millis(100)),
            );
        })
        .expect("spawn sampler thread");
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let args: Vec<String> = std::env::args().collect();
    let as_taskmgr = ifeo::launched_as_taskmgr(&args);
    let open_mini = args.iter().any(|a| a == "--mini");
    let force_minimized = open_mini || args.iter().any(|a| a == "--minimized");

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            // A second launch (e.g. Ctrl+Shift+Esc while Nexus runs in the tray)
            // focuses the existing window; `--mini` opens the mini monitor.
            if argv.iter().any(|a| a == "--mini") {
                toggle_mini(app, None);
            } else {
                show_main_window(app);
            }
        }))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _shortcut, event| {
                    if event.state() == ShortcutState::Pressed {
                        toggle_main_window(app);
                    }
                })
                .build(),
        )
        .setup(move |app| {
            let settings_path = app
                .path()
                .app_config_dir()
                .unwrap_or_else(|_| std::env::temp_dir().join("nexus-taskmanager"))
                .join("settings.json");
            let value = settings::load(&settings_path);
            let backend = BackendSettings::from_value(&value);
            app.manage(AppState {
                collector: Arc::new(Mutex::new(Collector::new())),
                last_snapshot: Arc::new(Mutex::new(None)),
                settings: Mutex::new(value),
                settings_path,
                meta_cache: Arc::new(Mutex::new(HashMap::new())),
                refresh_ms: Arc::new(AtomicU64::new(backend.refresh_ms)),
                paused: Arc::new(AtomicBool::new(false)),
            });
            let handle = app.handle().clone();
            build_tray(&handle)?;
            register_hotkey(&handle, &backend.hotkey);
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.set_always_on_top(backend.always_on_top);
                let start_hidden = force_minimized || (backend.start_minimized && !as_taskmgr);
                if !start_hidden {
                    let _ = w.show();
                    let _ = w.set_focus();
                }
            }
            if open_mini {
                toggle_mini(&handle, None);
            }
            spawn_sampler(handle);
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() != "main" {
                return;
            }
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                let app = window.app_handle();
                let state = app.state::<AppState>();
                let s = BackendSettings::from_value(
                    &state.settings.lock().unwrap_or_else(|p| p.into_inner()),
                );
                if s.close_to_tray {
                    api.prevent_close();
                    let _ = window.hide();
                } else {
                    app.exit(0);
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::system_info,
            commands::latest_snapshot,
            commands::load_settings,
            commands::save_settings,
            commands::set_paused,
            commands::end_process,
            commands::end_process_elevated,
            commands::get_priority,
            commands::set_priority,
            commands::open_file_location,
            commands::show_properties,
            commands::file_meta,
            commands::list_startup,
            commands::set_startup_enabled,
            commands::list_services,
            commands::control_service,
            commands::list_sessions,
            commands::taskmgr_status,
            commands::taskmgr_set,
            commands::run_task,
            commands::open_url,
            commands::show_main,
            commands::hide_mini,
            commands::quit_app,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Nexus Task Manager");
}
