//! File and folder operations. Every path must stay inside the vault root.
use crate::board::{self, atomic_write, sanitize_name, unique_path, BOARD_FILE, R};
use crate::note;
use serde::Serialize;
use serde_json::{Map, Value};
use std::fs;
use std::path::{Component, Path, PathBuf};

#[derive(Serialize)]
pub struct TreeNode {
    pub name: String,
    pub path: String,
    /// folder | board | note | card
    pub kind: String,
    pub children: Vec<TreeNode>,
}

#[derive(Serialize)]
pub struct NoteDto {
    pub meta: Map<String, Value>,
    pub body: String,
}

pub fn within(root: &Path, p: &Path) -> R<PathBuf> {
    if !p.is_absolute() || p.components().any(|c| matches!(c, Component::ParentDir)) {
        return Err("path not allowed".into());
    }
    if !p.starts_with(root) {
        return Err("path is outside the vault".into());
    }
    Ok(p.to_path_buf())
}

fn is_md(name: &str) -> bool {
    name.to_lowercase().ends_with(".md")
}

fn stem(name: &str) -> String {
    name[..name.len() - 3].to_string()
}

fn build(dir: &Path, in_board: bool) -> R<Vec<TreeNode>> {
    let mut folders = Vec::new();
    let mut files = Vec::new();
    for entry in fs::read_dir(dir).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with('.') {
            continue;
        }
        let path = entry.path();
        let ft = entry.file_type().map_err(|e| e.to_string())?;
        if ft.is_dir() && !in_board {
            let is_board = path.join(BOARD_FILE).is_file();
            folders.push(TreeNode {
                name,
                path: path.to_string_lossy().to_string(),
                kind: if is_board { "board".into() } else { "folder".into() },
                children: build(&path, is_board)?,
            });
        } else if ft.is_file() && is_md(&name) {
            if in_board && name.eq_ignore_ascii_case(BOARD_FILE) {
                continue;
            }
            files.push(TreeNode {
                name: stem(&name),
                path: path.to_string_lossy().to_string(),
                kind: if in_board { "card".into() } else { "note".into() },
                children: vec![],
            });
        }
    }
    folders.sort_by_key(|n| n.name.to_lowercase());
    files.sort_by_key(|n| n.name.to_lowercase());
    folders.extend(files);
    Ok(folders)
}

pub fn tree(root: &Path) -> R<Vec<TreeNode>> {
    build(root, false)
}

pub fn read_note(path: &Path) -> R<NoteDto> {
    let text = fs::read_to_string(path).map_err(|e| e.to_string())?;
    let n = note::parse(&text);
    Ok(NoteDto { meta: n.meta, body: n.body })
}

pub fn write_note(path: &Path, meta: &Map<String, Value>, body: &str) -> R<()> {
    atomic_write(path, &note::serialize(meta, body))
}

pub fn create_note(dir: &Path, name: &str) -> R<PathBuf> {
    let p = unique_path(dir, &sanitize_name(name.trim_end_matches(".md")), ".md");
    atomic_write(&p, "")?;
    Ok(p)
}

pub fn create_folder(dir: &Path, name: &str) -> R<PathBuf> {
    let p = unique_path(dir, &sanitize_name(name), "");
    fs::create_dir_all(&p).map_err(|e| e.to_string())?;
    Ok(p)
}

pub fn rename_entry(root: &Path, path: &Path, new_name: &str) -> R<PathBuf> {
    if path == root {
        return Err("cannot rename the vault root".into());
    }
    let parent = path.parent().ok_or("bad path")?;
    let is_file = path.is_file();
    let clean = sanitize_name(new_name.trim_end_matches(".md"));
    let target = parent.join(if is_file { format!("{clean}.md") } else { clean });
    if target == path {
        return Ok(target);
    }
    if target.exists() {
        return Err("something with that name already exists".into());
    }
    fs::rename(path, &target).map_err(|e| e.to_string())?;
    if is_file {
        let old = path.file_name().unwrap().to_string_lossy().to_string();
        let new = target.file_name().unwrap().to_string_lossy().to_string();
        board::rename_card_ref(parent, &old, &new)?;
    }
    Ok(target)
}

pub fn move_entry(root: &Path, path: &Path, new_dir: &Path) -> R<PathBuf> {
    if path == root {
        return Err("cannot move the vault root".into());
    }
    if new_dir.starts_with(path) {
        return Err("cannot move a folder into itself".into());
    }
    if path.parent() == Some(new_dir) {
        return Ok(path.to_path_buf());
    }
    let target = new_dir.join(path.file_name().ok_or("bad path")?);
    if target.exists() {
        return Err("something with that name already exists there".into());
    }
    fs::rename(path, &target).map_err(|e| e.to_string())?;
    Ok(target)
}

pub fn delete_entry(root: &Path, path: &Path) -> R<()> {
    if path == root {
        return Err("cannot delete the vault root".into());
    }
    if path.is_dir() {
        fs::remove_dir_all(path).map_err(|e| e.to_string())
    } else {
        fs::remove_file(path).map_err(|e| e.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_escape_and_sorts_tree() {
        let root = std::env::temp_dir().join(format!("plank-vault-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        assert!(within(&root, &root.join("..").join("x")).is_err());
        assert!(within(&root, Path::new("/etc/passwd")).is_err());

        create_folder(&root, "Notes").unwrap();
        create_note(&root, "zeta").unwrap();
        let b = board::create_board(&root, "Sales").unwrap();
        board::add_card(&b, "Backlog", "Card one").unwrap();
        let t = tree(&root).unwrap();
        assert_eq!(t[0].kind, "folder");
        assert_eq!(t[1].kind, "board");
        assert_eq!(t[1].children.len(), 1);
        assert_eq!(t[1].children[0].kind, "card");
        assert_eq!(t[2].kind, "note");

        // renaming a card keeps the board pointing at it
        let card = b.join("Card one.md");
        let new = rename_entry(&root, &card, "Card uno").unwrap();
        assert!(new.ends_with("Card uno.md"));
        let view = board::load_board(&b).unwrap();
        assert_eq!(view.columns[0].cards[0].file, "Card uno.md");
        let _ = fs::remove_dir_all(root);
    }
}
