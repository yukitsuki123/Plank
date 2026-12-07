//! Wallpaper for the optional glass look. The image is copied into the app config folder,
//! so the app never depends on the original file staying where it was.
use crate::board::R;
use image::metadata::Orientation;
use image::{DynamicImage, ImageDecoder, ImageFormat, ImageReader};
use std::fs;
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

const MAX_BYTES: u64 = 15 * 1024 * 1024;
const MAX_EDGE: u32 = 2560;
const JPEG_QUALITY: u8 = 82;
const EXTS: [&str; 4] = ["jpg", "jpeg", "png", "webp"];

fn ext_ok(name: &str) -> bool {
    name.rsplit_once('.')
        .map_or(false, |(_, e)| EXTS.contains(&e.to_lowercase().as_str()))
}

fn is_wallpaper_name(name: &str) -> bool {
    name.starts_with("wallpaper-")
        && !name.contains('/')
        && !name.contains('\\')
        && !name.contains("..")
        && ext_ok(name)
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
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let (out_ext, optimized) = match optimize(src) {
        Some((next_ext, bytes)) => (next_ext, Some(bytes)),
        None => (ext.as_str(), None),
    };
    let name = format!("wallpaper-{stamp}.{out_ext}");
    match optimized {
        Some(bytes) => fs::write(cfg.join(&name), bytes).map_err(|e| e.to_string())?,
        None => {
            fs::copy(src, cfg.join(&name)).map_err(|e| e.to_string())?;
        }
    }
    remove_all_except(cfg, Some(&name))?;
    Ok(name)
}

/// Desktop wallpapers only need to be as sharp as the window. Shrinking large
/// pictures once at import keeps every later launch fast, and re-encoding with
/// JPEG keeps the blob that travels over IPC small. Small files are left alone.
fn optimize(src: &Path) -> Option<(&'static str, Vec<u8>)> {
    let reader = ImageReader::open(src).ok()?.with_guessed_format().ok()?;
    let (width, height) = reader.into_dimensions().ok()?;
    if width <= MAX_EDGE && height <= MAX_EDGE {
        return None;
    }

    let reader = ImageReader::open(src).ok()?.with_guessed_format().ok()?;
    let mut decoder = reader.into_decoder().ok()?;
    let orientation = decoder.orientation().unwrap_or(Orientation::NoTransforms);
    let mut img = DynamicImage::from_decoder(decoder).ok()?;
    img.apply_orientation(orientation);
    let img = img.resize(MAX_EDGE, MAX_EDGE, image::imageops::FilterType::Lanczos3);

    // JPEG cannot store transparency, so keep PNG only when alpha is real.
    if has_transparency(&img) {
        let mut out = Vec::new();
        img.write_to(&mut std::io::Cursor::new(&mut out), ImageFormat::Png)
            .ok()?;
        Some(("png", out))
    } else {
        let rgb = img.to_rgb8();
        let mut out = Vec::new();
        image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, JPEG_QUALITY)
            .encode_image(&rgb)
            .ok()?;
        Some(("jpg", out))
    }
}

fn has_transparency(img: &DynamicImage) -> bool {
    img.color().has_alpha() && img.to_rgba8().pixels().any(|p| p[3] != 255)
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
    let Ok(rd) = fs::read_dir(cfg) else {
        return Ok(());
    };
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
        std::thread::sleep(std::time::Duration::from_millis(10));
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

    #[test]
    fn large_wallpapers_are_shrunk() {
        let base = std::env::temp_dir().join(format!("plank-glass-{}-resize", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        let cfg = base.join("cfg");
        fs::create_dir_all(&base).unwrap();

        let wide = base.join("wide.png");
        image::RgbImage::from_fn(3200, 40, |x, _| image::Rgb([(x % 256) as u8, 60, 90]))
            .save(&wide)
            .unwrap();
        let name = copy_wallpaper(&wide, &cfg).unwrap();
        assert!(name.ends_with(".jpg"));
        let stored = image::open(cfg.join(&name)).unwrap();
        assert_eq!(stored.width(), MAX_EDGE);
        assert!(stored.height() < 40);

        // small images are copied byte for byte
        let small = base.join("small.png");
        image::RgbImage::from_fn(20, 20, |_, _| image::Rgb([1, 2, 3]))
            .save(&small)
            .unwrap();
        let original = fs::read(&small).unwrap();
        let small_name = copy_wallpaper(&small, &cfg).unwrap();
        assert!(small_name.ends_with(".png"));
        assert_eq!(fs::read(cfg.join(&small_name)).unwrap(), original);

        clear_wallpaper(&cfg).unwrap();
        assert!(!cfg.join(&small_name).exists());
        let _ = fs::remove_dir_all(base);
    }
}
