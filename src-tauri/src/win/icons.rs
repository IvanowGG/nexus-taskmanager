//! Executable metadata for the UI: the icon (as a PNG data URL) and the
//! version-resource strings (FileDescription, CompanyName).

use super::{from_wide_ptr, WideString};
use base64::Engine;
use windows::Win32::Graphics::Gdi::{
    CreateCompatibleDC, DeleteDC, DeleteObject, GetDIBits, GetObjectW, BITMAP, BITMAPINFO,
    BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS, HGDIOBJ,
};
use windows::Win32::Storage::FileSystem::{
    GetFileVersionInfoSizeW, GetFileVersionInfoW, VerQueryValueW,
};
use windows::Win32::UI::Shell::ExtractIconExW;
use windows::Win32::UI::WindowsAndMessaging::{DestroyIcon, GetIconInfo, HICON, ICONINFO};

#[derive(Debug, Clone, Default, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileMeta {
    pub icon: Option<String>,
    pub description: Option<String>,
    pub company: Option<String>,
    pub version: Option<String>,
}

pub fn file_meta(path: &str) -> FileMeta {
    let (description, company, version) = version_strings(path);
    FileMeta {
        icon: icon_data_url(path),
        description,
        company,
        version,
    }
}

/// Extracts the large icon of a file and returns it as `data:image/png;base64,...`.
pub fn icon_data_url(path: &str) -> Option<String> {
    let wide = WideString::new(path);
    let mut large = HICON::default();
    // SAFETY: icons are destroyed below; bitmaps from GetIconInfo are deleted.
    unsafe {
        let n = ExtractIconExW(wide.as_pcwstr(), 0, Some(&mut large), None, 1);
        if n == 0 || large.is_invalid() {
            return None;
        }
        let rgba = icon_to_rgba(large);
        let _ = DestroyIcon(large);
        let (w, h, px) = rgba?;
        let png = encode_png(w, h, &px)?;
        Some(format!(
            "data:image/png;base64,{}",
            base64::engine::general_purpose::STANDARD.encode(png)
        ))
    }
}

unsafe fn icon_to_rgba(icon: HICON) -> Option<(u32, u32, Vec<u8>)> {
    let mut info = ICONINFO::default();
    GetIconInfo(icon, &mut info).ok()?;
    let color = info.hbmColor;
    let mask = info.hbmMask;
    let result = (|| {
        if color.is_invalid() {
            return None;
        }
        let mut bmp = BITMAP::default();
        if GetObjectW(
            HGDIOBJ(color.0),
            std::mem::size_of::<BITMAP>() as i32,
            Some(&mut bmp as *mut _ as *mut _),
        ) == 0
        {
            return None;
        }
        let (w, h) = (bmp.bmWidth, bmp.bmHeight);
        if w <= 0 || h <= 0 || w > 256 || h > 256 {
            return None;
        }
        let dc = CreateCompatibleDC(None);
        let mut bi = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: w,
                biHeight: -h,
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                ..Default::default()
            },
            ..Default::default()
        };
        let mut px = vec![0u8; (w * h * 4) as usize];
        let lines = GetDIBits(
            dc,
            color,
            0,
            h as u32,
            Some(px.as_mut_ptr() as *mut _),
            &mut bi,
            DIB_RGB_COLORS,
        );
        // Icons without an alpha channel use the AND mask for transparency.
        let mut mask_px = vec![0u8; (w * h * 4) as usize];
        let has_alpha = px.as_chunks::<4>().0.iter().any(|p| p[3] != 0);
        if !has_alpha && !mask.is_invalid() {
            GetDIBits(
                dc,
                mask,
                0,
                h as u32,
                Some(mask_px.as_mut_ptr() as *mut _),
                &mut bi,
                DIB_RGB_COLORS,
            );
        }
        let _ = DeleteDC(dc);
        if lines == 0 {
            return None;
        }
        Some((w as u32, h as u32, bgra_to_rgba(px, has_alpha, &mask_px)))
    })();
    if !color.is_invalid() {
        let _ = DeleteObject(HGDIOBJ(color.0));
    }
    if !mask.is_invalid() {
        let _ = DeleteObject(HGDIOBJ(mask.0));
    }
    result
}

/// Converts GDI BGRA pixels to RGBA. Without an alpha channel the mask
/// decides transparency (white mask pixel = transparent).
pub fn bgra_to_rgba(mut px: Vec<u8>, has_alpha: bool, mask: &[u8]) -> Vec<u8> {
    for (i, p) in px.as_chunks_mut::<4>().0.iter_mut().enumerate() {
        p.swap(0, 2);
        if !has_alpha {
            let transparent = mask.get(i * 4).is_some_and(|m| *m != 0);
            p[3] = if transparent { 0 } else { 255 };
        }
    }
    px
}

pub fn encode_png(w: u32, h: u32, rgba: &[u8]) -> Option<Vec<u8>> {
    let mut out = Vec::new();
    {
        let mut enc = png::Encoder::new(&mut out, w, h);
        enc.set_color(png::ColorType::Rgba);
        enc.set_depth(png::BitDepth::Eight);
        let mut writer = enc.write_header().ok()?;
        writer.write_image_data(rgba).ok()?;
    }
    Some(out)
}

fn version_strings(path: &str) -> (Option<String>, Option<String>, Option<String>) {
    let wide = WideString::new(path);
    // SAFETY: buffer sized by GetFileVersionInfoSizeW; VerQueryValueW returns
    // pointers into that buffer, which we copy out before it is dropped.
    unsafe {
        let size = GetFileVersionInfoSizeW(wide.as_pcwstr(), None);
        if size == 0 {
            return (None, None, None);
        }
        let mut buf = vec![0u8; size as usize];
        if GetFileVersionInfoW(wide.as_pcwstr(), None, size, buf.as_mut_ptr() as *mut _).is_err() {
            return (None, None, None);
        }
        let query = |sub: &str| -> Option<(*mut core::ffi::c_void, u32)> {
            let q = WideString::new(sub);
            let mut ptr = std::ptr::null_mut();
            let mut len = 0u32;
            VerQueryValueW(buf.as_ptr() as *const _, q.as_pcwstr(), &mut ptr, &mut len)
                .as_bool()
                .then_some((ptr, len))
        };
        let mut langs: Vec<(u16, u16)> = Vec::new();
        if let Some((ptr, len)) = query(r"\VarFileInfo\Translation") {
            let words = std::slice::from_raw_parts(ptr as *const u16, (len / 2) as usize);
            for pair in words.as_chunks::<2>().0 {
                langs.push((pair[0], pair[1]));
            }
        }
        langs.extend([(0x0409, 0x04B0), (0x0409, 0x04E4), (0x0000, 0x04B0)]);
        let get = |field: &str| {
            langs.iter().find_map(|(lang, cp)| {
                let (ptr, len) = query(&format!(r"\StringFileInfo\{lang:04x}{cp:04x}\{field}"))?;
                if len == 0 {
                    return None;
                }
                let s = from_wide_ptr(ptr as *const u16).trim().to_string();
                (!s.is_empty()).then_some(s)
            })
        };
        (
            get("FileDescription"),
            get("CompanyName"),
            get("FileVersion"),
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn notepad() -> String {
        let root = std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\Windows".into());
        format!(r"{root}\System32\notepad.exe")
    }

    #[test]
    fn converts_bgra_and_applies_mask() {
        let px = vec![1, 2, 3, 0, 4, 5, 6, 0];
        let mask = vec![0, 0, 0, 0, 255, 255, 255, 0];
        let out = bgra_to_rgba(px, false, &mask);
        assert_eq!(out, vec![3, 2, 1, 255, 6, 5, 4, 0]);
        let keep = bgra_to_rgba(vec![1, 2, 3, 77], true, &[]);
        assert_eq!(keep, vec![3, 2, 1, 77]);
    }

    #[test]
    fn encodes_a_valid_png() {
        let png = encode_png(2, 1, &[255, 0, 0, 255, 0, 255, 0, 128]).unwrap();
        assert_eq!(&png[..8], b"\x89PNG\r\n\x1a\n");
    }

    #[test]
    fn reads_real_executable_metadata() {
        let meta = file_meta(&std::env::var("ComSpec").unwrap_or_else(|_| notepad()));
        assert!(meta.icon.unwrap().starts_with("data:image/png;base64,"));
        assert!(meta.company.unwrap_or_default().contains("Microsoft"));
    }

    #[test]
    fn missing_file_has_no_metadata() {
        let meta = file_meta(r"C:\definitely\not\here.exe");
        assert!(meta.icon.is_none() && meta.description.is_none());
    }
}
