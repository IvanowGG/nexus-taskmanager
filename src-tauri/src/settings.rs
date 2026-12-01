//! Settings persistence. The UI owns the full settings object (themes,
//! columns, ...); the backend stores it as JSON and reads the few fields it
//! acts on itself.

use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::path::Path;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct BackendSettings {
    pub always_on_top: bool,
    pub start_minimized: bool,
    pub close_to_tray: bool,
    pub launch_at_login: bool,
    /// Global shortcut that shows/hides the window (empty = none).
    pub hotkey: String,
    pub refresh_ms: u64,
}

impl Default for BackendSettings {
    fn default() -> Self {
        Self {
            always_on_top: false,
            start_minimized: false,
            close_to_tray: true,
            launch_at_login: false,
            hotkey: "Ctrl+Alt+Shift+N".into(),
            refresh_ms: 1000,
        }
    }
}

impl BackendSettings {
    pub fn from_value(v: &Value) -> Self {
        let mut s: Self = serde_json::from_value(v.clone()).unwrap_or_default();
        s.refresh_ms = clamp_refresh(s.refresh_ms);
        s
    }
}

/// Keeps the refresh interval in a sane range (250 ms .. 10 s).
pub fn clamp_refresh(ms: u64) -> u64 {
    ms.clamp(250, 10_000)
}

/// Loads the settings file; a missing or corrupt file yields `{}`.
pub fn load(path: &Path) -> Value {
    std::fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str::<Value>(&s).ok())
        .filter(Value::is_object)
        .unwrap_or_else(|| Value::Object(Default::default()))
}

/// Writes atomically (temp file + rename) so a crash never truncates settings.
pub fn save(path: &Path, value: &Value) -> std::io::Result<()> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)?;
    }
    let tmp = path.with_extension("json.tmp");
    std::fs::write(&tmp, serde_json::to_vec_pretty(value)?)?;
    std::fs::rename(&tmp, path)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn temp_path(name: &str) -> std::path::PathBuf {
        std::env::temp_dir()
            .join(format!("nexus-test-{}-{name}", std::process::id()))
            .join("settings.json")
    }

    #[test]
    fn defaults_fill_missing_fields() {
        let s = BackendSettings::from_value(&json!({ "alwaysOnTop": true, "theme": "midnight" }));
        assert!(s.always_on_top);
        assert!(s.close_to_tray);
        assert_eq!(s.refresh_ms, 1000);
    }

    #[test]
    fn invalid_values_fall_back_to_defaults_and_refresh_is_clamped() {
        assert_eq!(
            BackendSettings::from_value(&json!({ "alwaysOnTop": "yes" })),
            BackendSettings::default()
        );
        assert_eq!(
            BackendSettings::from_value(&json!({ "refreshMs": 1 })).refresh_ms,
            250
        );
        assert_eq!(
            BackendSettings::from_value(&json!({ "refreshMs": 999999 })).refresh_ms,
            10_000
        );
    }

    #[test]
    fn save_then_load_round_trips() {
        let path = temp_path("roundtrip");
        let v = json!({ "theme": "ember", "refreshMs": 2000, "columns": ["cpu", "memory"] });
        save(&path, &v).unwrap();
        assert_eq!(load(&path), v);
        let _ = std::fs::remove_dir_all(path.parent().unwrap());
    }

    #[test]
    fn corrupt_or_missing_file_loads_empty_object() {
        let path = temp_path("corrupt");
        assert_eq!(load(&path), json!({}));
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(&path, "{not json").unwrap();
        assert_eq!(load(&path), json!({}));
        std::fs::write(&path, "[1,2]").unwrap();
        assert_eq!(load(&path), json!({}));
        let _ = std::fs::remove_dir_all(path.parent().unwrap());
    }
}
