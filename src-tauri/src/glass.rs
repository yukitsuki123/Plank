//! Wallpaper for the optional glass look. The image is copied into the app config folder,
//! so the app never depends on the original file staying where it was.
use crate::board::R;
use std::fs;
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

const MAX_BYTES: u64 = 15 * 1024 * 1024;
const EXTS: [&str; 4] = ["jpg", "jpeg", "png", "webp"];

fn ext_ok(name: &str) -> bool {
    name.rsplit_once('.').map_or(false, |(_, e)| EXTS.contains(&e.to_lowercase().as_str()))
}

fn is_wallpaper_name(name: &str) -> bool {
    name.starts_with("wallpaper-") && !name.contains('/') && !name.contains('\\') && !name.contains("..") && ext_ok(name)
}

/// Returns the stored file name. A new name each time, so the UI notices the change.
pub fn copy_wallpaper(src: &Path, cfg: &Path) -> R<String> {
    let ext = src
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_lowercase())
        .filter(|e| EXTS.contains(&e.as_str()))
        .ok_or("Pick a JPG, PNG or WebP image.")?;
    let meta = fs::metadata(src).map_err(|e| e.to_string())?;
    if !meta.is_file() {
        return Err("That is not a file.".into());
    }
    if meta.len() > MAX_BYTES {
        return Err("The image is over 15 MB. Pick a smaller one.".into());
    }
    fs::create_dir_all(cfg).map_err(|e| e.to_string())?;
    let stamp = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    let name = format!("wallpaper-{stamp}.{ext}");
    fs::copy(src, cfg.join(&name)).map_err(|e| e.to_string())?;
    remove_all_except(cfg, Some(&name))?;
    Ok(name)
}

pub fn read_wallpaper(cfg: &Path, name: &str) -> R<Vec<u8>> {
    if !is_wallpaper_name(name) {
        return Err("Bad wallpaper name.".into());
    }
    fs::read(cfg.join(name)).map_err(|e| e.to_string())
}

pub fn clear_wallpaper(cfg: &Path) -> R<()> {
    remove_all_except(cfg, None)
}

fn remove_all_except(cfg: &Path, keep: Option<&str>) -> R<()> {
    let Ok(rd) = fs::read_dir(cfg) else { return Ok(()) };
    for entry in rd.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        if is_wallpaper_name(&name) && Some(name.as_str()) != keep {
            let _ = fs::remove_file(entry.path());
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn copy_read_replace_clear() {
        let base = std::env::temp_dir().join(format!("plank-glass-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        let cfg = base.join("cfg");
        fs::create_dir_all(&base).unwrap();
        let img = base.join("a.PNG");
        fs::write(&img, [1u8, 2, 3]).unwrap();

        let name = copy_wallpaper(&img, &cfg).unwrap();
        assert!(name.starts_with("wallpaper-") && name.ends_with(".png"));
        assert_eq!(read_wallpaper(&cfg, &name).unwrap(), vec![1, 2, 3]);

        // a second pick replaces the first
        let img2 = base.join("b.jpg");
        fs::write(&img2, [9u8]).unwrap();
        std::thread::sleep(std::time::Duration::from_millis(1100));
        let name2 = copy_wallpaper(&img2, &cfg).unwrap();
        assert_ne!(name, name2);
        assert!(!cfg.join(&name).exists() && cfg.join(&name2).exists());

        // bad input is refused
        assert!(copy_wallpaper(&base.join("x.gif"), &cfg).is_err());
        let big = base.join("big.png");
        fs::write(&big, vec![0u8; (MAX_BYTES + 1) as usize]).unwrap();
        assert!(copy_wallpaper(&big, &cfg).is_err());
        assert!(read_wallpaper(&cfg, "../settings.json").is_err());
        assert!(read_wallpaper(&cfg, "wallpaper-1/../../x.png").is_err());

        clear_wallpaper(&cfg).unwrap();
        assert!(!cfg.join(&name2).exists());
        let _ = fs::remove_dir_all(base);
    }
}
