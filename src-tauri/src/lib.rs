mod backup;
mod board;
mod glass;
mod note;
mod vault;

use board::{BoardView, ColumnLayout, R};
use notify::{RecommendedWatcher, RecursiveMode, Watcher};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{mpsc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindowBuilder};
use vault::{NoteDto, TreeNode};

#[derive(Default)]
struct AppState {
    root: Mutex<Option<PathBuf>>,
    watcher: Mutex<Option<RecommendedWatcher>>,
}

fn e<T: ToString>(x: T) -> String {
    x.to_string()
}

fn root_of(state: &State<'_, AppState>) -> R<PathBuf> {
    state.root.lock().map_err(e)?.clone().ok_or_else(|| "No vault is open.".to_string())
}

fn inside(state: &State<'_, AppState>, p: &str) -> R<(PathBuf, PathBuf)> {
    let root = root_of(state)?;
    let path = vault::within(&root, Path::new(p))?;
    Ok((root, path))
}

// ---------- settings (app level, stored in the OS config folder) ----------

#[derive(Serialize, Deserialize, Clone)]
#[serde(default)]
struct Settings {
    theme: String,        // system | light | dark
    default_mode: String, // block | source
    editor_font_size: u32,
    ui_font: String,      // preset id, or "custom:Font Name"
    write_font: String,
    light_theme: String,
    dark_theme: String,
    last_vault: Option<String>,
    glass: bool,
    glass_blur: u32,
    glass_alpha: u32,
    wallpaper: Option<String>,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            theme: "system".into(),
            default_mode: "block".into(),
            editor_font_size: 17,
            ui_font: "schibsted".into(),
            write_font: "newsreader".into(),
            light_theme: "plank-light".into(),
            dark_theme: "plank-dark".into(),
            last_vault: None,
            glass: false,
            glass_blur: 14,
            glass_alpha: 78,
            wallpaper: None,
        }
    }
}

fn settings_path(app: &AppHandle) -> R<PathBuf> {
    let dir = app.path().app_config_dir().map_err(e)?;
    fs::create_dir_all(&dir).map_err(e)?;
    Ok(dir.join("settings.json"))
}

#[tauri::command]
fn get_settings(app: AppHandle) -> R<Settings> {
    let p = settings_path(&app)?;
    Ok(fs::read_to_string(p).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default())
}

#[tauri::command]
fn set_settings(app: AppHandle, settings: Settings) -> R<()> {
    let text = serde_json::to_string_pretty(&settings).map_err(e)?;
    board::atomic_write(&settings_path(&app)?, &text)?;
    app.emit("settings-changed", settings).map_err(e)
}

#[tauri::command]
async fn open_settings(app: AppHandle) -> R<()> {
    if let Some(w) = app.get_webview_window("settings") {
        return w.set_focus().map_err(e);
    }
    WebviewWindowBuilder::new(&app, "settings", WebviewUrl::App("index.html".into()))
        .title("Settings")
        .inner_size(780.0, 540.0)
        .min_inner_size(660.0, 460.0)
        .build()
        .map_err(e)?;
    Ok(())
}

// ---------- vault ----------

fn start_watcher(app: AppHandle, state: &State<'_, AppState>, root: PathBuf) -> R<()> {
    let (tx, rx) = mpsc::channel::<()>();
    let base = root.clone();
    let mut w = notify::recommended_watcher(move |res: notify::Result<notify::Event>| {
        let Ok(ev) = res else { return };
        let relevant = ev.paths.iter().any(|p| {
            let rel = p.strip_prefix(&base).unwrap_or(p);
            !rel.components().any(|c| c.as_os_str().to_string_lossy().starts_with('.'))
        });
        if relevant {
            let _ = tx.send(());
        }
    })
    .map_err(e)?;
    w.watch(&root, RecursiveMode::Recursive).map_err(e)?;
    std::thread::spawn(move || {
        // ends when the watcher (and its sender) is dropped
        while rx.recv().is_ok() {
            std::thread::sleep(Duration::from_millis(150));
            while rx.try_recv().is_ok() {}
            let _ = app.emit("vault-changed", ());
        }
    });
    *state.watcher.lock().map_err(e)? = Some(w);
    Ok(())
}

#[tauri::command]
fn open_vault(app: AppHandle, state: State<'_, AppState>, path: String) -> R<()> {
    let p = PathBuf::from(&path);
    if !p.is_dir() {
        return Err("That folder does not exist.".into());
    }
        if p.parent().is_none() {
        return Err("Pick a folder, not a whole drive.".into());
    }
    if let Ok(home) = app.path().home_dir() {
        if p == home {
            return Err("Pick a folder inside your home folder, not the home folder itself.".into());
        }
    }
    *state.root.lock().map_err(e)? = Some(p.clone());
    start_watcher(app, &state, p)
}

#[tauri::command]
fn list_tree(state: State<'_, AppState>) -> R<Vec<TreeNode>> {
    vault::tree(&root_of(&state)?)
}

#[tauri::command]
fn read_note(state: State<'_, AppState>, path: String) -> R<NoteDto> {
    let (_, p) = inside(&state, &path)?;
    vault::read_note(&p)
}

#[tauri::command]
fn write_note(state: State<'_, AppState>, path: String, meta: Map<String, Value>, body: String) -> R<()> {
    let (_, p) = inside(&state, &path)?;
    vault::write_note(&p, &meta, &body)
}

#[tauri::command]
fn create_note(state: State<'_, AppState>, dir: String, name: String) -> R<String> {
    let (_, d) = inside(&state, &dir)?;
    Ok(vault::create_note(&d, &name)?.to_string_lossy().to_string())
}

#[tauri::command]
fn create_folder(state: State<'_, AppState>, dir: String, name: String) -> R<String> {
    let (_, d) = inside(&state, &dir)?;
    Ok(vault::create_folder(&d, &name)?.to_string_lossy().to_string())
}

#[tauri::command]
fn ensure_subpage_folder(state: State<'_, AppState>, path: String) -> R<String> {
    let (root, p) = inside(&state, &path)?;
    Ok(vault::ensure_subpage_folder(&root, &p)?.to_string_lossy().to_string())
}

#[tauri::command]
fn subpage_folder(state: State<'_, AppState>, path: String) -> R<Option<String>> {
    let (_, p) = inside(&state, &path)?;
    Ok(vault::find_subpage_folder(&p).map(|p| p.to_string_lossy().to_string()))
}

#[tauri::command]
fn create_board(state: State<'_, AppState>, dir: String, name: String) -> R<String> {
    let (_, d) = inside(&state, &dir)?;
    Ok(board::create_board(&d, &name)?.to_string_lossy().to_string())
}

#[tauri::command]
fn rename_entry(state: State<'_, AppState>, path: String, new_name: String) -> R<String> {
    let (root, p) = inside(&state, &path)?;
    Ok(vault::rename_entry(&root, &p, &new_name)?.to_string_lossy().to_string())
}

#[tauri::command]
fn move_entry(state: State<'_, AppState>, path: String, new_dir: String) -> R<String> {
    let (root, p) = inside(&state, &path)?;
    let (_, d) = inside(&state, &new_dir)?;
    Ok(vault::move_entry(&root, &p, &d)?.to_string_lossy().to_string())
}

#[tauri::command]
fn delete_entry(state: State<'_, AppState>, path: String) -> R<()> {
    let (root, p) = inside(&state, &path)?;
    vault::delete_entry(&root, &p).map(|_| ())}

// ---------- drawings ----------

#[tauri::command]
fn create_drawing(state: State<'_, AppState>, dir: String, name: String) -> R<String> {
    let (_, d) = inside(&state, &dir)?;
    Ok(vault::create_drawing(&d, &name)?.to_string_lossy().to_string())
}

#[tauri::command]
fn read_drawing(state: State<'_, AppState>, path: String) -> R<String> {
    let (_, p) = inside(&state, &path)?;
    vault::read_drawing(&p)
}

#[tauri::command]
fn write_drawing(state: State<'_, AppState>, path: String, text: String) -> R<()> {
    let (_, p) = inside(&state, &path)?;
    vault::write_drawing(&p, &text)
}

// ---------- boards ----------

#[tauri::command]
fn load_board(state: State<'_, AppState>, dir: String) -> R<BoardView> {
    let (_, d) = inside(&state, &dir)?;
    board::load_board(&d)
}

#[tauri::command]
fn save_board_layout(state: State<'_, AppState>, dir: String, columns: Vec<ColumnLayout>) -> R<()> {
    let (_, d) = inside(&state, &dir)?;
    board::save_layout(&d, &columns)
}

#[tauri::command]
fn add_card(state: State<'_, AppState>, dir: String, column: String, title: String) -> R<String> {
    let (_, d) = inside(&state, &dir)?;
    board::add_card(&d, &column, &title)
}

// ---------- backup ----------

#[tauri::command]
fn export_backup(state: State<'_, AppState>, dest: String) -> R<u32> {
    backup::export(&root_of(&state)?, Path::new(&dest))
}

/// merge = true imports into the open vault (after a safety snapshot).
/// merge = false imports into `target`, which must be empty. The caller then opens it.
#[tauri::command]
fn import_backup(state: State<'_, AppState>, zip_path: String, target: Option<String>, merge: bool) -> R<u32> {
    if merge {
        let root = root_of(&state)?;
        backup::snapshot(&root)?;
        backup::import(Path::new(&zip_path), &root, true)
    } else {
        let t = target.ok_or("Choose a folder for the imported vault.")?;
        backup::import(Path::new(&zip_path), Path::new(&t), false)
    }
}

#[tauri::command]
fn snapshot_now(state: State<'_, AppState>) -> R<String> {
    Ok(backup::snapshot(&root_of(&state)?)?.to_string_lossy().to_string())
}

// ---------- themes ----------

fn themes_dir(app: &AppHandle) -> R<PathBuf> {
    let d = app.path().app_config_dir().map_err(e)?.join("themes");
    fs::create_dir_all(&d).map_err(e)?;
    Ok(d)
}

#[tauri::command]
fn themes_folder(app: AppHandle) -> R<String> {
    Ok(themes_dir(&app)?.to_string_lossy().to_string())
}

#[tauri::command]
fn list_themes(app: AppHandle) -> R<Vec<(String, String)>> {
    let mut out = Vec::new();
    for entry in fs::read_dir(themes_dir(&app)?).map_err(e)? {
        let p = entry.map_err(e)?.path();
        if p.extension().map_or(false, |x| x == "json") {
            if let (Some(name), Ok(text)) = (p.file_name().map(|n| n.to_string_lossy().to_string()), fs::read_to_string(&p)) {
                out.push((name, text));
            }
        }
    }
    out.sort();
    Ok(out)
}

#[tauri::command]
fn import_theme(app: AppHandle, path: String) -> R<String> {
    let src = PathBuf::from(&path);
    let text = fs::read_to_string(&src).map_err(e)?;
    if text.len() > 64 * 1024 {
        return Err("Theme file is too large.".into());
    }
    let v: Value = serde_json::from_str(&text).map_err(|_| "That file is not valid JSON.".to_string())?;
    let ok = v.get("name").and_then(|x| x.as_str()).is_some()
        && matches!(v.get("mode").and_then(|x| x.as_str()), Some("light" | "dark"))
        && v.get("colors").map_or(false, |c| c.is_object());
    if !ok {
        return Err("A theme needs a name, a mode (light or dark) and colors.".into());
    }
    let stem = board::sanitize_name(src.file_stem().and_then(|s| s.to_str()).unwrap_or("theme"));
    let dest = board::unique_path(&themes_dir(&app)?, &stem, ".json");
    fs::write(&dest, &text).map_err(e)?;
    app.emit("themes-changed", ()).map_err(e)?;
    Ok(dest.file_name().unwrap().to_string_lossy().to_string())
}

#[tauri::command]
fn delete_theme(app: AppHandle, file: String) -> R<()> {
    if file.contains('/') || file.contains('\\') || !file.ends_with(".json") {
        return Err("Bad file name.".into());
    }
    fs::remove_file(themes_dir(&app)?.join(&file)).map_err(e)?;
    app.emit("themes-changed", ()).map_err(e)
}

// ---------- wallpaper (optional glass look) ----------

fn wallpaper_dir(app: &AppHandle) -> R<PathBuf> {
    Ok(app.path().app_config_dir().map_err(e)?.join("wallpaper"))
}

#[tauri::command]
fn set_wallpaper(app: AppHandle, path: String) -> R<String> {
    glass::copy_wallpaper(Path::new(&path), &wallpaper_dir(&app)?)
}

#[tauri::command]
fn read_wallpaper(app: AppHandle, name: String) -> R<Vec<u8>> {
    glass::read_wallpaper(&wallpaper_dir(&app)?, &name)
}

#[tauri::command]
fn clear_wallpaper(app: AppHandle) -> R<()> {
    glass::clear_wallpaper(&wallpaper_dir(&app)?)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(AppState::default())
        .invoke_handler(tauri::generate_handler![
            create_drawing,
            read_drawing,
            write_drawing,
            get_settings,
            set_settings,
            open_settings,
            open_vault,
            list_tree,
            read_note,
            write_note,
            create_note,
            create_folder,
            ensure_subpage_folder,
            subpage_folder,
            create_board,
            rename_entry,
            move_entry,
            delete_entry,
            load_board,
            save_board_layout,
            add_card,
            export_backup,
            import_backup,
            snapshot_now,
            themes_folder,
            list_themes,
            import_theme,
            delete_theme,
            set_wallpaper,
            read_wallpaper,
            clear_wallpaper
        ])
        .run(tauri::generate_context!())
        .expect("error while running Plank");
}
