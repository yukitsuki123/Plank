
export interface TreeNode {
  name: string;
  path: string;
  kind: NodeKind;
  children: TreeNode[];
}
export type NodeKind = "folder" | "board" | "note" | "card" | "drawing";
export type Meta = Record<string, unknown>;
export interface NoteDto { meta: Meta; body: string }

export interface CardSummary {
  file: string;
  title: string;
  stage: string;
  value: number | null;
  due: string | null;
  due_time: string | null;
  owner: string | null;
  tags: string[];
  done: number;
  total: number;
  segments: boolean[];
}
export interface ColumnView { name: string; hue: string; cards: CardSummary[] }
export interface BoardView { name: string; path: string; columns: ColumnView[] }
export interface ColumnLayout { name: string; hue: string; cards: string[] }

export type ThemePref = "system" | "light" | "dark";
export interface Settings {
  theme: ThemePref;
  default_mode: "block" | "source";
  editor_font_size: number;
  ui_font: string;
  write_font: string;
  last_vault: string | null;
  light_theme: string;
  dark_theme: string;
  glass: boolean;
  glass_blur: number;
  glass_alpha: number;
  wallpaper: string | null;
}

export const HUES = ["slate", "blue", "violet", "amber", "rose", "green"] as const;
