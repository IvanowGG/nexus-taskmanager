//! Resolves SID strings (as reported by sysinfo) to account names.

use super::WideString;
use std::collections::HashMap;
use windows::core::PWSTR;
use windows::Win32::Foundation::{LocalFree, HLOCAL};
use windows::Win32::Security::Authorization::ConvertStringSidToSidW;
use windows::Win32::Security::{LookupAccountSidW, PSID, SID_NAME_USE};

/// Well-known service SIDs, so the most common lookups need no API call.
pub fn well_known(sid: &str) -> Option<&'static str> {
    match sid {
        "S-1-5-18" => Some("SYSTEM"),
        "S-1-5-19" => Some("LOCAL SERVICE"),
        "S-1-5-20" => Some("NETWORK SERVICE"),
        _ => None,
    }
}

/// True for the built-in service accounts.
pub fn is_system_account(name: &str) -> bool {
    matches!(
        name.to_ascii_uppercase().as_str(),
        "SYSTEM" | "LOCAL SERVICE" | "NETWORK SERVICE"
    ) || name.starts_with("DWM-")
        || name.starts_with("UMFD-")
}

#[derive(Default)]
pub struct AccountCache {
    cache: HashMap<String, Option<String>>,
}

impl AccountCache {
    pub fn name(&mut self, sid: &str) -> Option<String> {
        if let Some(n) = well_known(sid) {
            return Some(n.to_string());
        }
        self.cache
            .entry(sid.to_string())
            .or_insert_with(|| lookup(sid))
            .clone()
    }
}

fn lookup(sid: &str) -> Option<String> {
    let wide = WideString::new(sid);
    // SAFETY: the PSID returned by ConvertStringSidToSidW is freed with LocalFree.
    unsafe {
        let mut psid = PSID::default();
        ConvertStringSidToSidW(wide.as_pcwstr(), &mut psid).ok()?;
        let mut name = [0u16; 256];
        let mut domain = [0u16; 256];
        let mut name_len = name.len() as u32;
        let mut domain_len = domain.len() as u32;
        let mut use_ = SID_NAME_USE::default();
        let ok = LookupAccountSidW(
            None,
            psid,
            Some(PWSTR(name.as_mut_ptr())),
            &mut name_len,
            Some(PWSTR(domain.as_mut_ptr())),
            &mut domain_len,
            &mut use_,
        )
        .is_ok();
        let _ = LocalFree(Some(HLOCAL(psid.0)));
        ok.then(|| super::from_wide(&name))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolves_well_known_and_builtin_sids() {
        let mut c = AccountCache::default();
        assert_eq!(c.name("S-1-5-18").as_deref(), Some("SYSTEM"));
        // BUILTIN\Administrators always resolves.
        assert!(c.name("S-1-5-32-544").is_some());
        assert_eq!(c.name("not-a-sid"), None);
    }

    #[test]
    fn classifies_system_accounts() {
        assert!(is_system_account("SYSTEM"));
        assert!(is_system_account("DWM-1"));
        assert!(!is_system_account("alice"));
    }
}
