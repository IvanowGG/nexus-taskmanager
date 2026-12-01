//! A tiny registry abstraction.
//!
//! All logic that reads or writes the Windows registry (the Task Manager
//! replacement toggle, startup apps, launch-at-login) goes through the
//! [`Registry`] trait so that unit tests can run against [`MemRegistry`]
//! without ever touching the real registry of the machine running them.

use std::collections::BTreeMap;
use std::io;

/// The two hives the app needs.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Hive {
    CurrentUser,
    LocalMachine,
}

/// A registry value as far as this app cares.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum RegValue {
    String(String),
    Binary(Vec<u8>),
    Other,
}

pub trait Registry {
    /// Lists the values of a key. A missing key yields an empty list.
    fn list_values(&self, hive: Hive, path: &str) -> io::Result<Vec<(String, RegValue)>>;
    /// Reads a single value. A missing key or value yields `None`.
    fn get_value(&self, hive: Hive, path: &str, name: &str) -> io::Result<Option<RegValue>>;
    /// Writes a value, creating the key when needed.
    fn set_value(&mut self, hive: Hive, path: &str, name: &str, value: RegValue) -> io::Result<()>;
    /// Deletes a value. Deleting a missing value is not an error.
    fn delete_value(&mut self, hive: Hive, path: &str, name: &str) -> io::Result<()>;
    /// Deletes a key only if it exists and has no values and no sub keys.
    fn delete_key_if_empty(&mut self, hive: Hive, path: &str) -> io::Result<()>;

    fn get_string(&self, hive: Hive, path: &str, name: &str) -> io::Result<Option<String>> {
        Ok(match self.get_value(hive, path, name)? {
            Some(RegValue::String(s)) => Some(s),
            _ => None,
        })
    }
}

/// In-memory registry used by unit tests.
#[derive(Debug, Default, Clone)]
pub struct MemRegistry {
    /// (hive, lower-case key path) -> (value name -> value)
    keys: BTreeMap<(Hive, String), BTreeMap<String, RegValue>>,
    /// Paths that should fail with "access denied" on write (to simulate
    /// a non-elevated process writing to HKLM).
    pub read_only: Vec<(Hive, String)>,
}

impl MemRegistry {
    pub fn new() -> Self {
        Self::default()
    }

    fn norm(path: &str) -> String {
        path.trim_matches('\\').to_ascii_lowercase()
    }

    pub fn key_exists(&self, hive: Hive, path: &str) -> bool {
        self.keys.contains_key(&(hive, Self::norm(path)))
    }

    fn check_writable(&self, hive: Hive, path: &str) -> io::Result<()> {
        let p = Self::norm(path);
        if self
            .read_only
            .iter()
            .any(|(h, ro)| *h == hive && p.starts_with(&Self::norm(ro)))
        {
            return Err(io::Error::new(
                io::ErrorKind::PermissionDenied,
                "access denied",
            ));
        }
        Ok(())
    }
}

impl Registry for MemRegistry {
    fn list_values(&self, hive: Hive, path: &str) -> io::Result<Vec<(String, RegValue)>> {
        Ok(self
            .keys
            .get(&(hive, Self::norm(path)))
            .map(|m| m.iter().map(|(k, v)| (k.clone(), v.clone())).collect())
            .unwrap_or_default())
    }

    fn get_value(&self, hive: Hive, path: &str, name: &str) -> io::Result<Option<RegValue>> {
        Ok(self.keys.get(&(hive, Self::norm(path))).and_then(|m| {
            m.iter()
                .find(|(k, _)| k.eq_ignore_ascii_case(name))
                .map(|(_, v)| v.clone())
        }))
    }

    fn set_value(&mut self, hive: Hive, path: &str, name: &str, value: RegValue) -> io::Result<()> {
        self.check_writable(hive, path)?;
        let key = self.keys.entry((hive, Self::norm(path))).or_default();
        let existing = key.keys().find(|k| k.eq_ignore_ascii_case(name)).cloned();
        key.insert(existing.unwrap_or_else(|| name.to_string()), value);
        Ok(())
    }

    fn delete_value(&mut self, hive: Hive, path: &str, name: &str) -> io::Result<()> {
        self.check_writable(hive, path)?;
        if let Some(key) = self.keys.get_mut(&(hive, Self::norm(path))) {
            key.retain(|k, _| !k.eq_ignore_ascii_case(name));
        }
        Ok(())
    }

    fn delete_key_if_empty(&mut self, hive: Hive, path: &str) -> io::Result<()> {
        self.check_writable(hive, path)?;
        let norm = Self::norm(path);
        let has_children = self
            .keys
            .keys()
            .any(|(h, p)| *h == hive && p.starts_with(&format!("{norm}\\")));
        if !has_children
            && self
                .keys
                .get(&(hive, norm.clone()))
                .is_some_and(|m| m.is_empty())
        {
            self.keys.remove(&(hive, norm));
        }
        Ok(())
    }
}

/// The real Windows registry.
#[derive(Debug, Default, Clone, Copy)]
pub struct WinRegistry;

impl WinRegistry {
    fn root(hive: Hive) -> winreg::RegKey {
        use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE};
        winreg::RegKey::predef(match hive {
            Hive::CurrentUser => HKEY_CURRENT_USER,
            Hive::LocalMachine => HKEY_LOCAL_MACHINE,
        })
    }

    fn convert(raw: &winreg::RegValue) -> RegValue {
        use winreg::enums::RegType;
        match raw.vtype {
            RegType::REG_SZ | RegType::REG_EXPAND_SZ => {
                let words: Vec<u16> = raw
                    .bytes
                    .as_chunks::<2>()
                    .0
                    .iter()
                    .map(|c| u16::from_le_bytes(*c))
                    .collect();
                let s = String::from_utf16_lossy(&words);
                RegValue::String(s.trim_end_matches('\0').to_string())
            }
            RegType::REG_BINARY => RegValue::Binary(raw.bytes.to_vec()),
            _ => RegValue::Other,
        }
    }

    fn not_found_is_none<T>(r: io::Result<T>) -> io::Result<Option<T>> {
        match r {
            Ok(v) => Ok(Some(v)),
            Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(None),
            Err(e) => Err(e),
        }
    }
}

impl Registry for WinRegistry {
    fn list_values(&self, hive: Hive, path: &str) -> io::Result<Vec<(String, RegValue)>> {
        let Some(key) = Self::not_found_is_none(Self::root(hive).open_subkey(path))? else {
            return Ok(Vec::new());
        };
        let mut out = Vec::new();
        for item in key.enum_values() {
            let (name, value) = item?;
            out.push((name, Self::convert(&value)));
        }
        Ok(out)
    }

    fn get_value(&self, hive: Hive, path: &str, name: &str) -> io::Result<Option<RegValue>> {
        let Some(key) = Self::not_found_is_none(Self::root(hive).open_subkey(path))? else {
            return Ok(None);
        };
        Ok(Self::not_found_is_none(key.get_raw_value(name))?.map(|v| Self::convert(&v)))
    }

    fn set_value(&mut self, hive: Hive, path: &str, name: &str, value: RegValue) -> io::Result<()> {
        let (key, _) = Self::root(hive).create_subkey(path)?;
        match value {
            RegValue::String(s) => key.set_value(name, &s),
            RegValue::Binary(b) => key.set_raw_value(
                name,
                &winreg::RegValue {
                    vtype: winreg::enums::RegType::REG_BINARY,
                    bytes: b.into(),
                },
            ),
            RegValue::Other => Err(io::Error::new(
                io::ErrorKind::InvalidInput,
                "unsupported value type",
            )),
        }
    }

    fn delete_value(&mut self, hive: Hive, path: &str, name: &str) -> io::Result<()> {
        use winreg::enums::KEY_SET_VALUE;
        let Some(key) =
            Self::not_found_is_none(Self::root(hive).open_subkey_with_flags(path, KEY_SET_VALUE))?
        else {
            return Ok(());
        };
        Self::not_found_is_none(key.delete_value(name)).map(|_| ())
    }

    fn delete_key_if_empty(&mut self, hive: Hive, path: &str) -> io::Result<()> {
        let Some(key) = Self::not_found_is_none(Self::root(hive).open_subkey(path))? else {
            return Ok(());
        };
        let info = key.query_info()?;
        if info.values == 0 && info.sub_keys == 0 {
            Self::not_found_is_none(Self::root(hive).delete_subkey(path))?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mem_registry_is_case_insensitive() {
        let mut r = MemRegistry::new();
        r.set_value(
            Hive::CurrentUser,
            r"Software\A",
            "Name",
            RegValue::String("x".into()),
        )
        .unwrap();
        assert_eq!(
            r.get_string(Hive::CurrentUser, r"software\a", "NAME")
                .unwrap(),
            Some("x".into())
        );
        r.set_value(
            Hive::CurrentUser,
            r"Software\A",
            "name",
            RegValue::String("y".into()),
        )
        .unwrap();
        assert_eq!(
            r.list_values(Hive::CurrentUser, r"Software\A")
                .unwrap()
                .len(),
            1
        );
    }

    #[test]
    fn missing_keys_and_values_are_empty() {
        let mut r = MemRegistry::new();
        assert!(r
            .list_values(Hive::LocalMachine, "Nope")
            .unwrap()
            .is_empty());
        assert_eq!(r.get_value(Hive::LocalMachine, "Nope", "x").unwrap(), None);
        r.delete_value(Hive::LocalMachine, "Nope", "x").unwrap();
    }

    #[test]
    fn delete_key_if_empty_keeps_non_empty_keys() {
        let mut r = MemRegistry::new();
        r.set_value(Hive::LocalMachine, r"A\B", "v", RegValue::Binary(vec![1]))
            .unwrap();
        r.delete_key_if_empty(Hive::LocalMachine, r"A\B").unwrap();
        assert!(r.key_exists(Hive::LocalMachine, r"A\B"));
        r.delete_value(Hive::LocalMachine, r"A\B", "v").unwrap();
        r.delete_key_if_empty(Hive::LocalMachine, r"A\B").unwrap();
        assert!(!r.key_exists(Hive::LocalMachine, r"A\B"));
    }

    #[test]
    fn read_only_paths_reject_writes() {
        let mut r = MemRegistry::new();
        r.read_only.push((Hive::LocalMachine, "SOFTWARE".into()));
        let err = r
            .set_value(
                Hive::LocalMachine,
                r"SOFTWARE\X",
                "a",
                RegValue::String("b".into()),
            )
            .unwrap_err();
        assert_eq!(err.kind(), io::ErrorKind::PermissionDenied);
    }
}
