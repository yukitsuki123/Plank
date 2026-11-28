//! Backup = a zip of the vault plus a small manifest. Import can make a new vault or merge.
use crate::board::{unique_path, R};
use std::fs::{self, File};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use walkdir::WalkDir;
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

pub const MANIFEST: &str = "plank-backup.json";
const SNAP_DIR: &str = ".kanban/snapshots";
const TRASH_DIR: &str = ".kanban/trash";
const KEEP_SNAPSHOTS: usize = 20;

fn e<T: ToString>(x: T) -> String {
    x.to_string()
}

/// Returns number of files written.
pub fn export(vault: &Path, dest: &Path) -> R<u32> {
    let file = File::create(dest).map_err(e)?;
    let mut zip = ZipWriter::new(file);
    let opts = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
    let snap_root = vault.join(SNAP_DIR);
    let trash_root = vault.join(TRASH_DIR);
    let dest_abs = dest.canonicalize().unwrap_or_else(|_| dest.to_path_buf());

    let mut count = 0u32;
    for entry in WalkDir::new(vault).min_depth(1) {
        let entry = entry.map_err(e)?;
        let path = entry.path();
        if path.starts_with(&snap_root) || path.starts_with(&trash_root) || path.canonicalize().ok().as_deref() == Some(dest_abs.as_path()) {
            continue;
        }
        let name = path.strip_prefix(vault).map_err(e)?.to_string_lossy().replace('\\', "/");
        if name.ends_with(".tmp") && name.rsplit('/').next().map_or(false, |n| n.starts_with('.')) {
            continue;
        }
        if entry.file_type().is_dir() {
            zip.add_directory(format!("{name}/"), opts).map_err(e)?;
        } else if entry.file_type().is_file() {
            zip.start_file(name, opts).map_err(e)?;
            let mut f = File::open(path).map_err(e)?;
            io::copy(&mut f, &mut zip).map_err(e)?;
            count += 1;
        }
    }
    let manifest = format!(
        "{{\n  \"app\": \"plank\",\n  \"version\": 1,\n  \"created\": \"{}\",\n  \"files\": {}\n}}\n",
        chrono::Utc::now().to_rfc3339(),
        count
    );
    zip.start_file(MANIFEST, opts).map_err(e)?;
    zip.write_all(manifest.as_bytes()).map_err(e)?;
    zip.finish().map_err(e)?;
    Ok(count)
}

/// `merge = false`: target must be empty or new. `merge = true`: clashes keep both files.
pub fn import(zip_path: &Path, target: &Path, merge: bool) -> R<u32> {
    let mut archive = ZipArchive::new(File::open(zip_path).map_err(e)?).map_err(e)?;
    if archive.by_name(MANIFEST).is_err() {
        return Err("This zip is not a Plank backup.".into());
    }
    if !merge && target.exists() && fs::read_dir(target).map_err(e)?.next().is_some() {
        return Err("Pick an empty folder for the imported vault.".into());
    }
    fs::create_dir_all(target).map_err(e)?;

    let mut count = 0u32;
    for i in 0..archive.len() {
        let mut item = archive.by_index(i).map_err(e)?;
        let Some(rel) = item.enclosed_name() else { continue }; // blocks ../ tricks
        if rel.to_string_lossy() == MANIFEST {
            continue;
        }
        let mut dest = target.join(&rel);
        if item.is_dir() {
            fs::create_dir_all(&dest).map_err(e)?;
            continue;
        }
        if let Some(parent) = dest.parent() {
            fs::create_dir_all(parent).map_err(e)?;
        }
        if merge && dest.exists() {
            let stem = dest.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
            let ext = dest.extension().map(|x| format!(".{}", x.to_string_lossy())).unwrap_or_default();
            dest = unique_path(dest.parent().unwrap(), &format!("{stem} (imported)"), &ext);
        }
        let mut out = File::create(&dest).map_err(e)?;
        io::copy(&mut item, &mut out).map_err(e)?;
        count += 1;
    }
    Ok(count)
}

pub fn snapshot(vault: &Path) -> R<PathBuf> {
    let dir = vault.join(SNAP_DIR);
    fs::create_dir_all(&dir).map_err(e)?;
    let stamp = chrono::Local::now().format("%Y%m%d-%H%M%S");
    let dest = dir.join(format!("{stamp}.zip"));
    export(vault, &dest)?;

    let mut all: Vec<PathBuf> = fs::read_dir(&dir)
        .map_err(e)?
        .filter_map(|x| x.ok().map(|x| x.path()))
        .filter(|p| p.extension().map_or(false, |x| x == "zip"))
        .collect();
    all.sort();
    while all.len() > KEEP_SNAPSHOTS {
        let _ = fs::remove_file(all.remove(0));
    }
    Ok(dest)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::board;

    #[test]
    fn export_then_import_round_trip() {
        let base = std::env::temp_dir().join(format!("plank-backup-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        let vault = base.join("vault");
        fs::create_dir_all(vault.join("Notes")).unwrap();
        fs::write(vault.join("Notes/a.md"), "hello").unwrap();
        let b = board::create_board(&vault, "Sales").unwrap();
        board::add_card(&b, "Doing", "Card").unwrap();

        let zip = base.join("out.zip");
        let n = export(&vault, &zip).unwrap();
        assert_eq!(n, 3);

        let fresh = base.join("fresh");
        assert_eq!(import(&zip, &fresh, false).unwrap(), 3);
        assert_eq!(fs::read_to_string(fresh.join("Notes/a.md")).unwrap(), "hello");
        assert!(import(&zip, &fresh, false).is_err()); // not empty now

        assert_eq!(import(&zip, &fresh, true).unwrap(), 3);
        assert!(fresh.join("Notes/a (imported).md").exists());

        let snap = snapshot(&vault).unwrap();
        assert!(snap.exists());
        let n2 = export(&vault, &base.join("again.zip")).unwrap();
        assert_eq!(n2, 3); // snapshots are not packed into backups

        fs::write(base.join("bad.zip"), "nope").unwrap();
        assert!(import(&base.join("bad.zip"), &base.join("x"), false).is_err());
        let _ = fs::remove_dir_all(base);
    }
}
