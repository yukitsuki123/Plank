//! A board is a folder. `board.md` holds column order and card order.
//! Every other `.md` in the folder is a card. Card frontmatter `stage` is kept in sync on move.
use crate::note::{self, Progress};
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

pub type R<T> = Result<T, String>;

pub const BOARD_FILE: &str = "board.md";

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct ColumnLayout {
    pub name: String,
    #[serde(default)]
    pub hue: String,
    #[serde(default)]
    pub cards: Vec<String>,
}

#[derive(Serialize, Clone)]
pub struct CardSummary {
    pub file: String,
    pub title: String,
    pub stage: String,
    pub value: Option<f64>,
    pub due: Option<String>,
    pub due_time: Option<String>,
    pub owner: Option<String>,
    pub tags: Vec<String>,
    pub done: u32,
    pub total: u32,
    pub segments: Vec<bool>,
}

#[derive(Serialize)]
pub struct ColumnView {
    pub name: String,
    pub hue: String,
    pub cards: Vec<CardSummary>,
}

#[derive(Serialize)]
pub struct BoardView {
    pub name: String,
    pub path: String,
    pub columns: Vec<ColumnView>,
}

pub fn default_columns() -> Vec<ColumnLayout> {
    [("Backlog", "slate"), ("Doing", "blue"), ("Review", "amber"), ("Done", "green")]
        .iter()
        .map(|(n, h)| ColumnLayout { name: n.to_string(), hue: h.to_string(), cards: vec![] })
        .collect()
}

const WIN_RESERVED: [&str; 22] = [
    "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8", "COM9", "LPT1", "LPT2", "LPT3",
    "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
];

pub fn sanitize_name(raw: &str) -> String {
    let cleaned: String = raw
        .chars()
        .filter(|c| !c.is_control() && !"/\\:*?\"<>|".contains(*c))
        .collect();
    let mut cleaned = cleaned.trim().trim_matches('.').trim().to_string();
    if cleaned.chars().count() > 120 {
        cleaned = cleaned.chars().take(120).collect::<String>().trim().to_string();
    }
    if cleaned.is_empty() {
        return "Untitled".to_string();
    }
    let up = cleaned.to_uppercase();
    if WIN_RESERVED.contains(&up.split('.').next().unwrap_or("")) {
        cleaned.push('_'); // Windows cannot create a file called CON, NUL, COM1 ...
    }
    cleaned
}

/// `board.md` turns a folder into a board, so no note or card may use that name.
pub fn is_reserved_stem(stem: &str) -> bool {
    stem.trim().eq_ignore_ascii_case("board")
}

/// Name for a note or card file (without extension).
pub fn check_file_name(raw: &str) -> R<String> {
    let stem = sanitize_name(raw.trim().trim_end_matches(".md").trim_end_matches(".MD"));
    if is_reserved_stem(&stem) {
        return Err("“board” is a reserved name. Pick another one.".into());
    }
    Ok(stem)
}

pub fn is_board_dir(dir: &Path) -> bool {
    dir.join(BOARD_FILE).is_file()
}

pub fn unique_path(dir: &Path, stem: &str, ext: &str) -> PathBuf {
    let mut n = 1;
    loop {
        let name = if n == 1 { format!("{stem}{ext}") } else { format!("{stem} {n}{ext}") };
        let p = dir.join(name);
        if !p.exists() {
            return p;
        }
        n += 1;
    }
}

pub fn atomic_write(path: &Path, text: &str) -> R<()> {
    let name = path.file_name().and_then(|n| n.to_str()).ok_or("bad path")?;
    let tmp = path.with_file_name(format!(".{name}.tmp"));
    fs::write(&tmp, text).map_err(|e| e.to_string())?;
    fs::rename(&tmp, path).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        e.to_string()
    })
}

fn read_text(path: &Path) -> R<String> {
    fs::read_to_string(path).map_err(|e| format!("{}: {e}", path.display()))
}

fn card_files(dir: &Path) -> R<Vec<String>> {
    let mut out = Vec::new();
    for entry in fs::read_dir(dir).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let name = entry.file_name().to_string_lossy().to_string();
        let is_file = entry.file_type().map(|t| t.is_file()).unwrap_or(false);
        if is_file && !name.starts_with('.') && name.to_lowercase().ends_with(".md") && !name.eq_ignore_ascii_case(BOARD_FILE) {
            out.push(name);
        }
    }
    out.sort_by_key(|n| n.to_lowercase());
    Ok(out)
}

fn read_columns(meta: &Map<String, Value>) -> Vec<ColumnLayout> {
    meta.get("columns")
        .and_then(|v| serde_json::from_value::<Vec<ColumnLayout>>(v.clone()).ok())
        .filter(|c| !c.is_empty())
        .unwrap_or_else(default_columns)
}

/// Columns as saved, then fixed against the folder: drop missing files, place new files.
pub fn load_layout(dir: &Path) -> R<Vec<ColumnLayout>> {
    let board_path = dir.join(BOARD_FILE);
    let meta = if board_path.exists() { note::parse(&read_text(&board_path)?).meta } else { Map::new() };
    let mut columns = read_columns(&meta);
    let files = card_files(dir)?;
    let exists: HashSet<&String> = files.iter().collect();

    let mut placed: HashSet<String> = HashSet::new();
    for col in columns.iter_mut() {
        col.cards.retain(|f| exists.contains(f) && placed.insert(f.clone()));
    }
    for f in &files {
        if placed.contains(f) {
            continue;
        }
        let stage = note::parse(&read_text(&dir.join(f))?)
            .meta
            .get("stage")
            .and_then(|v| v.as_str().map(String::from));
        let idx = stage.and_then(|s| columns.iter().position(|c| c.name == s)).unwrap_or(0);
        columns[idx].cards.push(f.clone());
    }
    Ok(columns)
}

fn str_of(meta: &Map<String, Value>, key: &str) -> Option<String> {
    match meta.get(key) {
        Some(Value::String(s)) if !s.is_empty() => Some(s.clone()),
        Some(Value::Number(n)) => Some(n.to_string()),
        _ => None,
    }
}

fn summarize(dir: &Path, file: &str, stage: &str) -> R<CardSummary> {
    let n = note::parse(&read_text(&dir.join(file))?);
    let Progress { done, total, segments } = note::progress(&n.body);
    let value = match n.meta.get("value") {
        Some(Value::Number(x)) => x.as_f64(),
        Some(Value::String(s)) => s.trim().parse().ok(),
        _ => None,
    };
    let tags = match n.meta.get("tags") {
        Some(Value::Array(a)) => a.iter().filter_map(|t| t.as_str().map(String::from)).collect(),
        _ => vec![],
    };
    Ok(CardSummary {
        file: file.to_string(),
        title: file.trim_end_matches(".md").trim_end_matches(".MD").to_string(),
        stage: stage.to_string(),
        value,
        due: str_of(&n.meta, "due"),
        due_time: str_of(&n.meta, "due_time"),
        owner: str_of(&n.meta, "owner"),
        tags,
        done,
        total,
        segments,
    })
}

pub fn load_board(dir: &Path) -> R<BoardView> {
    let layout = load_layout(dir)?;
    let mut columns = Vec::new();
    for col in layout {
        let mut cards = Vec::new();
        for f in &col.cards {
            cards.push(summarize(dir, f, &col.name)?);
        }
        columns.push(ColumnView { name: col.name, hue: col.hue, cards });
    }
    Ok(BoardView {
        name: dir.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default(),
        path: dir.to_string_lossy().to_string(),
        columns,
    })
}

pub fn save_layout(dir: &Path, columns: &[ColumnLayout]) -> R<()> {
    let board_path = dir.join(BOARD_FILE);
    let mut existing = if board_path.exists() {
        note::parse(&read_text(&board_path)?)
    } else {
        note::Note { meta: Map::new(), body: String::new() }
    };
    existing.meta.insert("kanban".into(), json!("board"));
    existing.meta.insert("columns".into(), serde_json::to_value(columns).map_err(|e| e.to_string())?);
    atomic_write(&board_path, &note::serialize(&existing.meta, &existing.body))?;

    // keep each card's `stage` equal to its column
    for col in columns {
        for f in &col.cards {
            let p = dir.join(f);
            if !p.is_file() {
                continue;
            }
            let mut n = note::parse(&read_text(&p)?);
            if n.meta.get("stage").and_then(|v| v.as_str()) != Some(col.name.as_str()) {
                n.meta.insert("stage".into(), json!(col.name));
                atomic_write(&p, &note::serialize(&n.meta, &n.body))?;
            }
        }
    }
    Ok(())
}

pub fn create_board(parent: &Path, name: &str) -> R<PathBuf> {
    if is_board_dir(parent) {
        return Err("A board holds cards only. Create the new board in a folder instead.".into());
    }
    let dir = unique_path(parent, &sanitize_name(name), "");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    save_layout(&dir, &default_columns())?;
    Ok(dir)
}

pub fn add_card(dir: &Path, column: &str, title: &str) -> R<String> {
    let mut layout = load_layout(dir)?;
    let idx = layout.iter().position(|c| c.name == column).ok_or("column not found")?;
    let path = unique_path(dir, &check_file_name(title)?, ".md");
    let file = path.file_name().unwrap().to_string_lossy().to_string();
    let mut meta = Map::new();
    meta.insert("stage".into(), json!(column));
    atomic_write(&path, &note::serialize(&meta, ""))?;
    layout[idx].cards.push(file.clone());
    save_layout(dir, &layout)?;
    Ok(file)
}

/// Keep board.md pointing at a renamed card.
pub fn rename_card_ref(dir: &Path, old: &str, new: &str) -> R<()> {
    let board_path = dir.join(BOARD_FILE);
    if !board_path.exists() {
        return Ok(());
    }
    let mut layout = load_layout(dir)?;
    for col in layout.iter_mut() {
        for f in col.cards.iter_mut() {
            if f == old {
                *f = new.to_string();
            }
        }
    }
    save_layout(dir, &layout)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp(name: &str) -> PathBuf {
        let p = std::env::temp_dir().join(format!("plank-test-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&p);
        fs::create_dir_all(&p).unwrap();
        p
    }

    #[test]
    fn board_lifecycle() {
        let root = tmp("board");
        let dir = create_board(&root, "Sales").unwrap();
        let a = add_card(&dir, "Backlog", "Alpha").unwrap();
        let b = add_card(&dir, "Backlog", "Beta").unwrap();
        fs::write(dir.join("Gamma.md"), "---\nstage: Review\n---\n\n- [x] one\n- [ ] two\n").unwrap();

        let board = load_board(&dir).unwrap();
        assert_eq!(board.columns[0].cards.len(), 2);
        let review = &board.columns[2].cards[0];
        assert_eq!(review.title, "Gamma");
        assert_eq!((review.done, review.total), (1, 2));

        // move Beta to Done, ahead of nothing
        let mut layout = load_layout(&dir).unwrap();
        layout[0].cards.retain(|f| f != &b);
        layout[3].cards.push(b.clone());
        save_layout(&dir, &layout).unwrap();
        let moved = note::parse(&fs::read_to_string(dir.join(&b)).unwrap());
        assert_eq!(moved.meta["stage"], "Done");

        // rename keeps order and column
        fs::rename(dir.join(&a), dir.join("Alpha2.md")).unwrap();
        rename_card_ref(&dir, &a, "Alpha2.md").unwrap();
        let board = load_board(&dir).unwrap();
        assert_eq!(board.columns[0].cards[0].file, "Alpha2.md");

        // deleted file disappears
        fs::remove_file(dir.join("Alpha2.md")).unwrap();
        assert!(load_board(&dir).unwrap().columns[0].cards.is_empty());
        let _ = fs::remove_dir_all(root);
    }
}
