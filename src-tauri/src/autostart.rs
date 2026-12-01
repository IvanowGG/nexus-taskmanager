//! "Launch at sign-in": a value in the current user's Run key that starts
//! the app minimized to the tray.

use crate::registry::{Hive, RegValue, Registry};
use std::io;

pub const RUN_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
pub const VALUE_NAME: &str = "Nexus Task Manager";

pub fn command(exe: &str) -> String {
    format!("\"{}\" --minimized", exe.trim_matches('"'))
}

pub fn is_enabled(reg: &dyn Registry) -> io::Result<bool> {
    Ok(reg
        .get_string(Hive::CurrentUser, RUN_KEY, VALUE_NAME)?
        .is_some())
}

pub fn set(reg: &mut dyn Registry, exe: &str, enabled: bool) -> io::Result<()> {
    if enabled {
        reg.set_value(
            Hive::CurrentUser,
            RUN_KEY,
            VALUE_NAME,
            RegValue::String(command(exe)),
        )
    } else {
        reg.delete_value(Hive::CurrentUser, RUN_KEY, VALUE_NAME)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::registry::MemRegistry;

    #[test]
    fn toggles_run_value() {
        let mut reg = MemRegistry::new();
        assert!(!is_enabled(&reg).unwrap());
        set(&mut reg, r"C:\Apps\nexus.exe", true).unwrap();
        assert!(is_enabled(&reg).unwrap());
        assert_eq!(
            reg.get_string(Hive::CurrentUser, RUN_KEY, VALUE_NAME)
                .unwrap()
                .unwrap(),
            r#""C:\Apps\nexus.exe" --minimized"#
        );
        set(&mut reg, r"C:\Apps\nexus.exe", false).unwrap();
        assert!(!is_enabled(&reg).unwrap());
        // disabling twice is fine
        set(&mut reg, r"C:\Apps\nexus.exe", false).unwrap();
    }
}
