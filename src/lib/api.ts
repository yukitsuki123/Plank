import { invoke } from "@tauri-apps/api/core";
import type { BoardView, ColumnLayout, Meta, NoteDto, Settings, TreeNode } from "./types";

export const api = {
  getSettings: () => invoke<Settings>("get_settings"),
  setSettings: (settings: Settings) => invoke<void>("set_settings", { settings }),
  openSettings: () => invoke<void>("open_settings"),
  createDrawing: (dir: string, name: string) => invoke<string>("create_drawing", { dir, name }),
  readDrawing: (path: string) => invoke<string>("read_drawing", { path }),
  writeDrawing: (path: string, text: string) => invoke<void>("write_drawing", { path, text }),
  openVault: (path: string) => invoke<void>("open_vault", { path }),
  listTree: () => invoke<TreeNode[]>("list_tree"),
  readNote: (path: string) => invoke<NoteDto>("read_note", { path }),
  writeNote: (path: string, meta: Meta, body: string) => invoke<void>("write_note", { path, meta, body }),
  createNote: (dir: string, name: string) => invoke<string>("create_note", { dir, name }),
  createFolder: (dir: string, name: string) => invoke<string>("create_folder", { dir, name }),
  ensureSubpageFolder: (path: string) => invoke<string>("ensure_subpage_folder", { path }),
  subpageFolder: (path: string) => invoke<string | null>("subpage_folder", { path }),
  createBoard: (dir: string, name: string) => invoke<string>("create_board", { dir, name }),
  renameEntry: (path: string, newName: string) => invoke<string>("rename_entry", { path, newName }),
  moveEntry: (path: string, newDir: string) => invoke<string>("move_entry", { path, newDir }),
  deleteEntry: (path: string) => invoke<void>("delete_entry", { path }),

  loadBoard: (dir: string) => invoke<BoardView>("load_board", { dir }),
  saveBoardLayout: (dir: string, columns: ColumnLayout[]) => invoke<void>("save_board_layout", { dir, columns }),
  addCard: (dir: string, column: string, title: string) => invoke<string>("add_card", { dir, column, title }),

  exportBackup: (dest: string) => invoke<number>("export_backup", { dest }),
  importBackup: (zipPath: string, target: string | null, merge: boolean) =>
    invoke<number>("import_backup", { zipPath, target, merge }),
  snapshotNow: () => invoke<string>("snapshot_now"),
  themesFolder: () => invoke<string>("themes_folder"),
  listThemes: () => invoke<[string, string][]>("list_themes"),
  importTheme: (path: string) => invoke<string>("import_theme", { path }),
  deleteTheme: (file: string) => invoke<void>("delete_theme", { file }),
  setWallpaper: (path: string) => invoke<string>("set_wallpaper", { path }),
  readWallpaper: (name: string) => invoke<Uint8Array>("read_wallpaper", { name }),
  clearWallpaper: () => invoke<void>("clear_wallpaper"),
};

export function errText(e: unknown): string {
  return typeof e === "string" ? e : e instanceof Error ? e.message : "Something went wrong.";
}
