import { create } from "zustand";
import { listen } from "@tauri-apps/api/event";
import { api, errText } from "../lib/api";
import type { NodeKind, Settings, TreeNode } from "../lib/types";
import { findNode } from "../lib/util";
import { parseTheme, type Theme } from "../lib/themes";

export type View =
  | { type: "none" }
  | { type: "folder"; path: string }
  | { type: "board"; path: string }
  | { type: "note"; path: string }
  | { type: "drawing"; path: string };

export const DEFAULT_SETTINGS: Settings = {
  theme: "system",
  default_mode: "block",
  editor_font_size: 17,
  ui_font: "schibsted",
  write_font: "newsreader",
  last_vault: null,
  light_theme: "plank-light",
  dark_theme: "plank-dark",
  glass: false,
  glass_blur: 14,
  glass_alpha: 78,
  wallpaper: null,
};

interface AppState {
  settings: Settings;
  ready: boolean;
  vault: string | null;
  tree: TreeNode[];
  view: View;
  peek: string | null;
  tick: number;
  toast: { id: number; text: string } | null;
  expanded: Set<string>;

  init: (role: "main" | "settings") => Promise<void>;
  openVault: (path: string) => Promise<boolean>;
  refreshTree: () => Promise<void>;
  openPath: (path: string, kind: NodeKind) => void;
  openPeek: (path: string | null) => void;
  toggleExpanded: (path: string, force?: boolean) => void;
  patchSettings: (patch: Partial<Settings>) => Promise<void>;
  pathChanged: (from: string, to: string) => void;
  notify: (text: string) => void;
  userThemes: Theme[];
  loadThemes: () => Promise<void>;
}

const loadExpanded = (): Set<string> => {
  try {
    return new Set(JSON.parse(localStorage.getItem("plank.expanded") ?? "[]") as string[]);
  } catch {
    return new Set();
  }
};
const saveExpanded = (s: Set<string>) => {
  try {
    localStorage.setItem("plank.expanded", JSON.stringify([...s]));
  } catch { /* storage can be unavailable */ }
};

let toastId = 0;
let started = false;

export const useApp = create<AppState>((set, get) => ({
  settings: DEFAULT_SETTINGS,
  ready: false,
  vault: null,
  tree: [],
  view: { type: "none" },
  peek: null,
  tick: 0,
  toast: null,
  expanded: loadExpanded(),

  notify: (text) => {
    const id = ++toastId;
    set({ toast: { id, text } });
    setTimeout(() => get().toast?.id === id && set({ toast: null }), 4200);
  },
    userThemes: [],

  loadThemes: async () => {
    try {
      const rows = await api.listThemes();
      set({ userThemes: rows.map(([f, t]) => parseTheme(t, f)).filter((x): x is Theme => x !== null) });
    } catch (e) {
      get().notify(errText(e));
    }
  },
  init: async (role) => {
    if (started) return;
    started = true;
    let settings = DEFAULT_SETTINGS;
    try {
      settings = { ...DEFAULT_SETTINGS, ...(await api.getSettings()) };
    } catch (e) {
      get().notify(errText(e));
    }
    set({ settings });
    await get().loadThemes();
    await listen("themes-changed", () => void get().loadThemes());
    await listen<Settings>("settings-changed", (ev) => {
      set({ settings: ev.payload });
      const next = ev.payload.last_vault;
      if (role === "main" && next && next !== get().vault) void get().openVault(next);
    });
    if (role === "main") {
      await listen("vault-changed", () => {
        set((s) => ({ tick: s.tick + 1 }));
        void get().refreshTree();
      });
      if (settings.last_vault) await get().openVault(settings.last_vault);
    }
    set({ ready: true });
  },

  openVault: async (path) => {
    try {
      await api.openVault(path);
      set({ vault: path, view: { type: "none" }, peek: null });
      await get().refreshTree();
      if (get().settings.last_vault !== path) await get().patchSettings({ last_vault: path });
      return true;
    } catch (e) {
      get().notify(errText(e));
      return false;
    }
  },

  refreshTree: async () => {
    if (!get().vault) return;
    try {
      const tree = await api.listTree();
      const { view, peek } = get();
      const viewGone = view.type !== "none" && !findNode(tree, view.path);
      const peekGone = peek !== null && !findNode(tree, peek);
      set({
        tree,
        ...(viewGone ? { view: { type: "none" } as View } : {}),
        ...(peekGone ? { peek: null } : {}),
      });
    } catch (e) {
      get().notify(errText(e));
    }
  },

  openPath: (path, kind) => {
    if (kind === "board") set({ view: { type: "board", path }, peek: null });
    else if (kind === "folder") set({ view: { type: "folder", path }, peek: null });
    else if (kind === "note" || kind === "card") set({ view: { type: "note", path }, peek: null });
    else if (kind === "drawing") set({ view: { type: "drawing", path }, peek: null });
  },

  openPeek: (path) => set({ peek: path }),

  toggleExpanded: (path, force) => {
    const next = new Set(get().expanded);
    const open = force ?? !next.has(path);
    if (open) next.add(path);
    else next.delete(path);
    saveExpanded(next);
    set({ expanded: next });
  },

  patchSettings: async (patch) => {
    const next = { ...get().settings, ...patch };
    set({ settings: next });
    try {
      await api.setSettings(next);
    } catch (e) {
      get().notify(errText(e));
    }
  },

  pathChanged: (from, to) => {
    const swap = (p: string) => (p === from || p.startsWith(from + "/") || p.startsWith(from + "\\") ? to + p.slice(from.length) : p);
    const { view, peek, expanded } = get();
    let expandedChanged = false;
    const nextExpanded = new Set<string>();
    for (const p of expanded) {
      const q = swap(p);
      nextExpanded.add(q);
      if (q !== p) expandedChanged = true;
    }
    if (expandedChanged) saveExpanded(nextExpanded);
    set({
      view: view.type === "none" ? view : { ...view, path: swap(view.path) },
      peek: peek ? swap(peek) : null,
      ...(expandedChanged ? { expanded: nextExpanded } : {}),
    });
  },
}));
