//! File and folder operations. Every path must stay inside the vault root.
//! Rules are enforced here, not only in the UI.
use crate::board::{self, atomic_write, check_file_name, is_board_dir, sanitize_name, unique_path, BOARD_FILE, R};
use crate::note;
use serde::Serialize;
use serde_json::{Map, Value};
use std::fs;
use std::path::{Component, Path, PathBuf};

const MAX_NOTE_BYTES: u64 = 10 * 1024 * 1024;
const MAX_DRAWING_BYTES: u64 = 25 * 1024 * 1024;
const DRAWING_EXT: &str = ".excalidraw";
const EMPTY_DRAWING: &str = "{\"type\":\"excalidraw\",\"version\":2,\"source\":\"plank\",\"elements\":[],\"appState\":{},\"files\":{}}";
const TRASH_DIR: &str = ".kanban/trash";
const KEEP_TRASH_BATCHES: usize = 100;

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

/// Absolute, inside the vault, no `..`, no hidden or system folders, no symlink escape.
pub fn within(root: &Path, p: &Path) -> R<PathBuf> {
    if !p.is_absolute() || p.components().any(|c| matches!(c, Component::ParentDir)) {
        return Err("path not allowed".into());
    }
    if !p.starts_with(root) {
        return Err("path is outside the vault".into());
    }
    let rel = p.strip_prefix(root).map_err(|e| e.to_string())?;
    if rel.components().any(|c| c.as_os_str().to_string_lossy().starts_with('.')) {
        return Err("hidden and system folders cannot be touched from here".into());
    }
    let probe = if p.exists() { p.to_path_buf() } else { p.parent().unwrap_or(p).to_path_buf() };
    if let (Ok(a), Ok(b)) = (probe.canonicalize(), root.canonicalize()) {
        if !a.starts_with(&b) {
            return Err("path is outside the vault".into());
        }
    }
    Ok(p.to_path_buf())
}

fn is_md(name: &str) -> bool {
    name.to_lowercase().ends_with(".md")
}

fn is_drawing(name: &str) -> bool {
    name.to_lowercase().ends_with(DRAWING_EXT)
}

fn stem(name: &str) -> String {
    name[..name.len() - 3].to_string()
}

fn file_name(p: &Path) -> String {
    p.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default()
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
        } else if ft.is_file() && !in_board && is_drawing(&name) {
            files.push(TreeNode {
                name: name[..name.len() - DRAWING_EXT.len()].to_string(),
                path: path.to_string_lossy().to_string(),
                kind: "drawing".into(),
                children: vec![],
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
    // A folder whose name matches a note is a sub-page folder: show its
    // contents under the note, the way Obsidian folder notes behave.
    for note in files.iter_mut().filter(|n| n.kind == "note") {
        if let Some(pos) = folders
            .iter()
            .position(|f| f.kind == "folder" && f.name.eq_ignore_ascii_case(&note.name))
        {
            let folder = folders.remove(pos);
            note.children = folder.children;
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
    let meta = fs::metadata(path).map_err(|e| e.to_string())?;
    if meta.len() > MAX_NOTE_BYTES {
        return Err("This file is too large to open (over 10 MB).".into());
    }
    let text = fs::read_to_string(path).map_err(|e| e.to_string())?;
    let n = note::parse(&text);
    Ok(NoteDto { meta: n.meta, body: n.body })
}

/// Saving never creates a file. If the file was moved or deleted, saving must not bring it back.
pub fn write_note(path: &Path, meta: &Map<String, Value>, body: &str) -> R<()> {
    if !path.is_file() {
        return Err("This file was moved or deleted, so your last edit was not saved.".into());
    }
    if file_name(path).eq_ignore_ascii_case(BOARD_FILE) {
        return Err("board.md is managed by Plank.".into());
    }
    atomic_write(path, &note::serialize(meta, body))
}

pub fn create_note(dir: &Path, name: &str) -> R<PathBuf> {
    let p = unique_path(dir, &check_file_name(name)?, ".md");
    atomic_write(&p, "")?;
    Ok(p)
}

pub fn create_drawing(dir: &Path, name: &str) -> R<PathBuf> {
    if is_board_dir(dir) {
        return Err("A board holds cards only. Create the drawing in a folder instead.".into());
    }
    let p = unique_path(dir, &sanitize_name(name.trim_end_matches(DRAWING_EXT)), DRAWING_EXT);
    atomic_write(&p, EMPTY_DRAWING)?;
    Ok(p)
}

fn check_drawing_path(path: &Path) -> R<()> {
    if !is_drawing(&file_name(path)) {
        return Err("Not a drawing file.".into());
    }
    Ok(())
}

pub fn read_drawing(path: &Path) -> R<String> {
    check_drawing_path(path)?;
    let meta = fs::metadata(path).map_err(|e| e.to_string())?;
    if meta.len() > MAX_DRAWING_BYTES {
        return Err("This drawing is too large to open (over 25 MB).".into());
    }
    fs::read_to_string(path).map_err(|e| e.to_string())
}

/// Never creates a file, and never writes anything that is not an Excalidraw JSON document.
pub fn write_drawing(path: &Path, text: &str) -> R<()> {
    check_drawing_path(path)?;
    if !path.is_file() {
        return Err("This drawing was moved or deleted, so your last change was not saved.".into());
    }
    if text.len() as u64 > MAX_DRAWING_BYTES {
        return Err("This drawing is too large to save (over 25 MB).".into());
    }
    let v: Value = serde_json::from_str(text).map_err(|_| "The drawing data is not valid, so it was not saved.".to_string())?;
    if v.get("type").and_then(|t| t.as_str()) != Some("excalidraw") {
        return Err("The drawing data is not valid, so it was not saved.".into());
    }
    atomic_write(path, text)
}

pub fn create_folder(dir: &Path, name: &str) -> R<PathBuf> {
    if is_board_dir(dir) {
        return Err("A board holds cards only. Create the folder outside the board.".into());
    }
    let p = unique_path(dir, &sanitize_name(name), "");
    fs::create_dir_all(&p).map_err(|e| e.to_string())?;
    Ok(p)
}

fn subpage_folder(path: &Path) -> Option<PathBuf> {
    if !path.is_file() {
        return None;
    }
    let name = file_name(path);
    if !is_md(&name) || name.eq_ignore_ascii_case(BOARD_FILE) {
        return None;
    }
    let parent = path.parent()?;
    if is_board_dir(parent) {
        return None;
    }
    let folder = parent.join(stem(&name));
    if folder.is_dir() && !is_board_dir(&folder) {
        Some(folder)
    } else {
        None
    }
}

/// The folder behind a note's sub-pages, if it exists.
pub fn find_subpage_folder(path: &Path) -> Option<PathBuf> {
    subpage_folder(path)
}

/// The folder behind a note's sub-pages. A note `Project.md` stores its
/// sub-pages in a sibling folder `Project/`. Create it on first use.
pub fn ensure_subpage_folder(root: &Path, note_path: &Path) -> R<PathBuf> {
    if !note_path.is_file() {
        return Err("That note no longer exists.".into());
    }
    let name = file_name(note_path);
    if !is_md(&name) || name.eq_ignore_ascii_case(BOARD_FILE) {
        return Err("Only notes can have sub-pages.".into());
    }
    let parent = note_path.parent().ok_or("bad path")?;
    if is_board_dir(parent) {
        return Err("Cards in a board cannot have sub-pages.".into());
    }
    let folder = parent.join(stem(&name));
    within(root, &folder)?;
    if folder.exists() {
        if !folder.is_dir() {
            return Err("A file with that name is in the way.".into());
        }
        if is_board_dir(&folder) {
            return Err("That name belongs to a board, not a sub-page folder.".into());
        }
        return Ok(folder);
    }
    fs::create_dir(&folder).map_err(|e| e.to_string())?;
    Ok(folder)
}

pub fn rename_entry(root: &Path, path: &Path, new_name: &str) -> R<PathBuf> {
    if path == root {
        return Err("cannot rename the vault root".into());
    }
    let parent = path.parent().ok_or("bad path")?;
    let is_file = path.is_file();
    if is_file && file_name(path).eq_ignore_ascii_case(BOARD_FILE) {
        return Err("board.md is managed by Plank.".into());
    }
    let drawing = is_file && is_drawing(&file_name(path));
    let target = if drawing {
        parent.join(format!("{}{DRAWING_EXT}", sanitize_name(new_name.trim_end_matches(DRAWING_EXT))))
    } else if is_file {
        parent.join(format!("{}.md", check_file_name(new_name)?))
    } else {
        parent.join(sanitize_name(new_name))
    };
    if target == path {
        return Ok(target);
    }
    if target.exists() {
        return Err("something with that name already exists".into());
    }
    let old_sub = if is_file && !drawing { subpage_folder(path) } else { None };
    let new_sub = old_sub.as_ref().map(|_| parent.join(stem(&file_name(&target))));
    if let Some(new) = &new_sub {
        if new.exists() {
            return Err("a folder with that name already exists; rename or move it first".into());
        }
    }
    let mut moved_sub: Option<(PathBuf, PathBuf)> = None;
    if let (Some(old), Some(new)) = (&old_sub, &new_sub) {
        fs::rename(old, new).map_err(|e| e.to_string())?;
        moved_sub = Some((old.clone(), new.clone()));
    }
    if let Err(e) = fs::rename(path, &target) {
        if let Some((old, new)) = &moved_sub {
            let _ = fs::rename(new, old);
        }
        return Err(e.to_string());
    }
    if is_file && !drawing {
        board::rename_card_ref(parent, &file_name(path), &file_name(&target))?;
    }
    Ok(target)
}

/// Rules: a board holds cards (`.md` files) only. No folders or boards inside a board.
pub fn move_entry(root: &Path, path: &Path, new_dir: &Path) -> R<PathBuf> {
    if path == root {
        return Err("cannot move the vault root".into());
    }
    if !path.exists() {
        return Err("that item no longer exists".into());
    }
    if !new_dir.is_dir() {
        return Err("the destination is not a folder".into());
    }
    if new_dir.starts_with(path) {
        return Err("cannot move a folder into itself".into());
    }
    let name = file_name(path);
    if path.is_file() && name.eq_ignore_ascii_case(BOARD_FILE) {
        return Err("board.md is managed by Plank.".into());
    }
    if path.parent() == Some(new_dir) {
        return Ok(path.to_path_buf());
    }
    let sub = subpage_folder(path);
    if is_board_dir(new_dir) {
        if path.is_dir() {
            return Err("A board holds cards only. Folders and boards cannot go inside it.".into());
        }
        if !is_md(&name) {
            return Err("Only markdown notes can become cards.".into());
        }
        if sub.is_some() {
            return Err("A note with sub-pages cannot become a card. Move its sub-pages out first.".into());
        }
    }
    let target = new_dir.join(&name);
    if target.exists() {
        return Err("something with that name already exists there".into());
    }
    let mut moved_sub: Option<(PathBuf, PathBuf)> = None;
    if let Some(old) = sub {
        let new = new_dir.join(stem(&name));
        if new.exists() {
            return Err("a sub-page folder with that name already exists there".into());
        }
        fs::rename(&old, &new).map_err(|e| e.to_string())?;
        moved_sub = Some((old, new));
    }
    if let Err(e) = fs::rename(path, &target) {
        if let Some((old, new)) = moved_sub {
            let _ = fs::rename(new, old);
        }
        return Err(e.to_string());
    }
    // never report success unless the item really left its old place
    if path.exists() || !target.exists() {
        return Err("the move did not complete, check both folders".into());
    }
    Ok(target)
}

/// Delete = move to `.kanban/trash/<time>/` inside the vault. Nothing is erased.
pub fn delete_entry(root: &Path, path: &Path) -> R<PathBuf> {
    if path == root {
        return Err("cannot delete the vault root".into());
    }
    if path.is_file() && file_name(path).eq_ignore_ascii_case(BOARD_FILE) {
        return Err("board.md is managed by Plank. Delete the whole board instead.".into());
    }
    if !path.exists() {
        return Err("that item no longer exists".into());
    }
    let trash = root.join(TRASH_DIR);
    let batch = trash.join(chrono::Local::now().format("%Y%m%d-%H%M%S").to_string());
    fs::create_dir_all(&batch).map_err(|e| e.to_string())?;
    let name = file_name(path);
    let (stem, ext) = match name.rsplit_once('.') {
        Some((s, e)) if path.is_file() => (s.to_string(), format!(".{e}")),
        _ => (name.clone(), String::new()),
    };
    let dest = unique_path(&batch, &stem, &ext);
    let mut moved_sub: Option<(PathBuf, PathBuf)> = None;
    if let Some(old) = subpage_folder(path) {
        let folder_dest = unique_path(&batch, &file_name(&old), "");
        fs::rename(&old, &folder_dest).map_err(|e| e.to_string())?;
        moved_sub = Some((old, folder_dest));
    }
    if let Err(e) = fs::rename(path, &dest) {
        if let Some((old, new)) = moved_sub {
            let _ = fs::rename(new, old);
        }
        return Err(e.to_string());
    }

    // keep the trash from growing forever
    let mut batches: Vec<PathBuf> = fs::read_dir(&trash)
        .map_err(|e| e.to_string())?
        .filter_map(|x| x.ok().map(|x| x.path()))
        .filter(|p| p.is_dir())
        .collect();
    batches.sort();
    while batches.len() > KEEP_TRASH_BATCHES {
        let _ = fs::remove_dir_all(batches.remove(0));
    }
    Ok(dest)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp(name: &str) -> PathBuf {
        let p = std::env::temp_dir().join(format!("plank-vault-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&p);
        fs::create_dir_all(&p).unwrap();
        p
    }

    #[test]
    fn rejects_escape_hidden_and_sorts_tree() {
        let root = tmp("tree");
        assert!(within(&root, &root.join("..").join("x")).is_err());
        assert!(within(&root, Path::new("/etc/passwd")).is_err());
        assert!(within(&root, &root.join(".kanban").join("trash")).is_err());
        assert!(within(&root, &root.join("Notes")).is_ok());

        create_folder(&root, "Notes").unwrap();
        create_note(&root, "zeta").unwrap();
        let b = board::create_board(&root, "Sales").unwrap();
        board::add_card(&b, "Backlog", "Card one").unwrap();
        let t = tree(&root).unwrap();
        assert_eq!(t[0].kind, "folder");
        assert_eq!(t[1].kind, "board");
        assert_eq!(t[1].children[0].kind, "card");
        assert_eq!(t[2].kind, "note");

        let card = b.join("Card one.md");
        let new = rename_entry(&root, &card, "Card uno").unwrap();
        assert!(new.ends_with("Card uno.md"));
        assert_eq!(board::load_board(&b).unwrap().columns[0].cards[0].file, "Card uno.md");
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn notes_can_have_subpage_folders() {
        let root = tmp("subpages");
        let note = create_note(&root, "Project").unwrap();
        let folder = ensure_subpage_folder(&root, &note).unwrap();
        assert!(folder.is_dir());
        assert_eq!(folder.file_name().unwrap().to_string_lossy(), "Project");
        let child = create_note(&folder, "Plan").unwrap();
        assert!(child.exists());

        // The tree hides the folder and hangs its contents under the note.
        let t = tree(&root).unwrap();
        assert_eq!(t.len(), 1);
        assert_eq!((t[0].kind.as_str(), t[0].name.as_str()), ("note", "Project"));
        assert_eq!(t[0].children[0].name, "Plan");

        // Calling it again reuses the same folder instead of making "Project 2".
        assert_eq!(ensure_subpage_folder(&root, &note).unwrap(), folder);

        // A folder name collision is refused instead of silently merging trees.
        let taken = create_folder(&root, "Taken").unwrap();
        assert!(rename_entry(&root, &note, "Taken").is_err());
        assert!(note.exists());
        assert!(folder.join("Plan.md").exists());
        fs::remove_dir(&taken).unwrap();

        // Renaming the note renames its folder, so the tree stays nested.
        let renamed = rename_entry(&root, &note, "Project X").unwrap();
        assert!(!folder.exists());
        let new_folder = root.join("Project X");
        assert!(new_folder.join("Plan.md").exists());
        let t = tree(&root).unwrap();
        assert_eq!(t[0].name, "Project X");
        assert_eq!(t[0].children[0].name, "Plan");

        // Moving the note moves the folder with it.
        let archive = create_folder(&root, "Archive").unwrap();
        let moved = move_entry(&root, &renamed, &archive).unwrap();
        assert!(archive.join("Project X").join("Plan.md").exists());
        assert!(!root.join("Project X").exists());
        assert!(tree(&root).unwrap()[0].children[0].children[0].name == "Plan");

        // Deleting the note takes the sub-pages with it.
        delete_entry(&root, &moved).unwrap();
        assert!(!archive.join("Project X").exists());
        assert!(!moved.exists());

        // A board can not become a sub-page folder.
        let board = board::create_board(&root, "Sales").unwrap();
        let bm = board.join("board.md");
        assert!(ensure_subpage_folder(&root, &bm).is_err());

        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn move_leaves_nothing_behind_and_follows_board_rules() {
        let root = tmp("move");
        let notes = create_folder(&root, "Notes").unwrap();
        let other = create_folder(&root, "Other").unwrap();
        let board = board::create_board(&root, "Sales").unwrap();
        let f = create_note(&notes, "idea").unwrap();

        // plain move: gone from the old place, present in the new one
        let moved = move_entry(&root, &f, &other).unwrap();
        assert!(!f.exists() && moved.exists());

        // a note can become a card
        let card = move_entry(&root, &moved, &board).unwrap();
        assert!(card.exists() && !moved.exists());
        assert_eq!(board::load_board(&board).unwrap().columns[0].cards.len(), 1);

        // a card can leave the board again, and the board forgets it
        let back = move_entry(&root, &card, &notes).unwrap();
        assert!(back.exists() && !card.exists());
        assert!(board::load_board(&board).unwrap().columns.iter().all(|c| c.cards.is_empty()));

        // folders and boards can not enter a board
        assert!(move_entry(&root, &other, &board).is_err());
        let b2 = board::create_board(&root, "Second").unwrap();
        assert!(move_entry(&root, &b2, &board).is_err());
        assert!(other.exists() && b2.exists());

        // not into itself, not onto an existing name
        assert!(move_entry(&root, &notes, &notes.join("deeper")).is_err());
        let a = create_note(&other, "dup").unwrap();
        let _b = create_note(&notes, "dup").unwrap();
        assert!(move_entry(&root, &a, &notes).is_err());
        assert!(a.exists());
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn names_and_board_rules() {
        let root = tmp("names");
        assert!(create_note(&root, "board").is_err());
        assert!(create_note(&root, "Board.md").is_err());
        let n = create_note(&root, "plain").unwrap();
        assert!(rename_entry(&root, &n, "BOARD").is_err());
        assert!(create_note(&root, "CON").unwrap().ends_with("CON_.md"));

        let board = board::create_board(&root, "Sales").unwrap();
        assert!(create_folder(&board, "nope").is_err());
        assert!(board::create_board(&board, "nested").is_err());
        assert!(board::add_card(&board, "Backlog", "board").is_err());
        // board.md can not be renamed, moved or deleted by itself
        let bm = board.join("board.md");
        assert!(rename_entry(&root, &bm, "x").is_err());
        assert!(delete_entry(&root, &bm).is_err());
        let long = "x".repeat(300);
        let p = create_note(&root, &long).unwrap();
        assert!(file_name(&p).len() <= 124);
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn delete_goes_to_trash_and_save_cannot_resurrect() {
        let root = tmp("trash");
        let f = create_note(&root, "gone").unwrap();
        write_note(&f, &Map::new(), "hello").unwrap();
        let in_trash = delete_entry(&root, &f).unwrap();
        assert!(!f.exists());
        assert!(in_trash.exists() && in_trash.starts_with(root.join(".kanban/trash")));
        // an editor that still holds the old path must not recreate the file
        assert!(write_note(&f, &Map::new(), "late save").is_err());
        assert!(!f.exists());
        // trash is invisible to the tree
        assert!(tree(&root).unwrap().is_empty());
        // folders go to trash whole
        let d = create_folder(&root, "Dir").unwrap();
        create_note(&d, "inside").unwrap();
        let t = delete_entry(&root, &d).unwrap();
        assert!(t.join("inside.md").exists());
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn drawings_are_files_with_their_own_rules() {
        let root = tmp("drawing");
        let d = create_drawing(&root, "Sketch").unwrap();
        assert!(d.ends_with("Sketch.excalidraw"));
        assert!(read_drawing(&d).unwrap().contains("\"elements\""));

        // shows in the tree as a drawing, with the extension hidden
        let t = tree(&root).unwrap();
        assert_eq!((t[0].kind.as_str(), t[0].name.as_str()), ("drawing", "Sketch"));

        // saves valid documents only
        let good = "{\"type\":\"excalidraw\",\"version\":2,\"elements\":[{\"id\":\"a\"}],\"appState\":{},\"files\":{}}";
        write_drawing(&d, good).unwrap();
        assert_eq!(read_drawing(&d).unwrap(), good);
        assert!(write_drawing(&d, "not json").is_err());
        assert!(write_drawing(&d, "{\"type\":\"other\"}").is_err());
        assert_eq!(read_drawing(&d).unwrap(), good);

        // notes are not drawings and drawings are not notes
        let n = create_note(&root, "plain").unwrap();
        assert!(read_drawing(&n).is_err());
        assert!(write_drawing(&n, good).is_err());

        // rename keeps the extension
        let r = rename_entry(&root, &d, "Wireframe").unwrap();
        assert!(r.ends_with("Wireframe.excalidraw"));

        // late save to a moved or deleted drawing must not bring it back
        let gone = delete_entry(&root, &r).unwrap();
        assert!(gone.exists() && !r.exists());
        assert!(write_drawing(&r, good).is_err() && !r.exists());

        // boards hold cards only
        let board = board::create_board(&root, "Sales").unwrap();
        assert!(create_drawing(&board, "x").is_err());
        let d2 = create_drawing(&root, "Two").unwrap();
        assert!(move_entry(&root, &d2, &board).is_err());
        assert!(d2.exists());
        let _ = fs::remove_dir_all(root);
    }
}
