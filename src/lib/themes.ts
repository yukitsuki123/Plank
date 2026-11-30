import { HUES } from "./types";

export type Mode = "light" | "dark";
export interface Theme { id: string; name: string; mode: Mode; colors: Record<string, string>; builtin: boolean; file?: string }

export const THEME_KEYS = [
  "paper", "side", "surface", "sunk", "ink", "ink-2", "ink-3", "line", "line-2", "accent", "accent-ink", "danger",
  ...HUES.flatMap((h) => [`${h}-bg`, `${h}-fg`]),
];

// letters, digits and a few symbols only, so a theme file cannot inject other CSS
const SAFE = /^[#\w(),.%\s\/-]{1,64}$/;

// Every built-in fills all THEME_KEYS, so switching themes never leaves a
// stale variable behind from the previous theme.
const HUE_LIGHT: Record<string, string> = {
  "slate-bg": "#eeeeec", "slate-fg": "#6b6e76",
  "blue-bg": "#ecf0fa", "blue-fg": "#3558d6",
  "violet-bg": "#f0ecf8", "violet-fg": "#7048c9",
  "amber-bg": "#f8f1e2", "amber-fg": "#b5750e",
  "rose-bg": "#f8ecec", "rose-fg": "#c1454f",
  "green-bg": "#e9f4ec", "green-fg": "#2f8a55",
};

const HUE_DARK: Record<string, string> = {
  "slate-bg": "#212328", "slate-fg": "#9a9da6",
  "blue-bg": "#1b2233", "blue-fg": "#7c97f5",
  "violet-bg": "#231e33", "violet-fg": "#a58cf2",
  "amber-bg": "#2a2418", "amber-fg": "#e0a63f",
  "rose-bg": "#2f1e21", "rose-fg": "#ee8088",
  "green-bg": "#1b2a21", "green-fg": "#5cc389",
};

export const BUILTIN: Theme[] = [
  {
    id: "plank-light", name: "Plank Light", mode: "light", builtin: true,
    colors: {
      paper: "#f6f6f4", side: "#eeeeeb", surface: "#ffffff", sunk: "#ebebe7",
      ink: "#1b1c1f", "ink-2": "#5f6168", "ink-3": "#8a8c93",
      line: "#e2e2de", "line-2": "#cfcfc9",
      accent: "#3558d6", "accent-ink": "#ffffff", danger: "#c4372c",
      ...HUE_LIGHT,
    },
  },
  {
    id: "mist", name: "Mist", mode: "light", builtin: true,
    colors: {
      paper: "#f2f5f8", side: "#e8edf2", surface: "#ffffff", sunk: "#e3e9ef",
      ink: "#14202b", "ink-2": "#566574", "ink-3": "#8593a1",
      line: "#dbe2e9", "line-2": "#c6d0da",
      accent: "#0f6fb5", "accent-ink": "#ffffff", danger: "#c4372c",
      ...HUE_LIGHT,
    },
  },
  {
    id: "sage", name: "Sage", mode: "light", builtin: true,
    colors: {
      paper: "#f3f5f1", side: "#e9ede5", surface: "#fcfdfb", sunk: "#e4e9dd",
      ink: "#1c231c", "ink-2": "#5a645a", "ink-3": "#8a948a",
      line: "#dde3d6", "line-2": "#c9d1c0",
      accent: "#2f7d4f", "accent-ink": "#ffffff", danger: "#c1454f",
      ...HUE_LIGHT,
    },
  },
  {
    id: "linen", name: "Linen", mode: "light", builtin: true,
    colors: {
      paper: "#faf6ef", side: "#f0e9dc", surface: "#fffdf8", sunk: "#ebe2d3",
      ink: "#2b211a", "ink-2": "#6d5c4c", "ink-3": "#9c8b7a",
      line: "#e7dccb", "line-2": "#d6c7b1",
      accent: "#a25a2c", "accent-ink": "#ffffff", danger: "#b3342b",
      ...HUE_LIGHT,
    },
  },
  {
    id: "sky", name: "Sky", mode: "light", builtin: true,
    colors: {
      paper: "#f0f8fc", side: "#e2f0f7", surface: "#ffffff", sunk: "#d8ebf4",
      ink: "#102b3a", "ink-2": "#4c6d7e", "ink-3": "#7e9aa8",
      line: "#d3e6f0", "line-2": "#bcd6e4",
      accent: "#087ea4", "accent-ink": "#ffffff", danger: "#c4372c",
      ...HUE_LIGHT,
    },
  },
  {
    id: "blossom", name: "Blossom", mode: "light", builtin: true,
    colors: {
      paper: "#fdf4f6", side: "#f6e7ec", surface: "#fffafb", sunk: "#f1dde5",
      ink: "#33202a", "ink-2": "#745765", "ink-3": "#a48b96",
      line: "#efdfe5", "line-2": "#dec5d0",
      accent: "#b43c6e", "accent-ink": "#ffffff", danger: "#b3342b",
      ...HUE_LIGHT,
    },
  },
  {
    id: "plank-dark", name: "Plank Dark", mode: "dark", builtin: true,
    colors: {
      paper: "#16171a", side: "#121316", surface: "#1e2024", sunk: "#101114",
      ink: "#e8e9ec", "ink-2": "#a3a6ae", "ink-3": "#747780",
      line: "#2b2d33", "line-2": "#3a3d45",
      accent: "#7c97f5", "accent-ink": "#101216", danger: "#ee7a70",
      ...HUE_DARK,
    },
  },
  {
    id: "midnight", name: "Midnight", mode: "dark", builtin: true,
    colors: {
      paper: "#0e1218", side: "#0a0d12", surface: "#141a22", sunk: "#080b0f",
      ink: "#e4e9f0", "ink-2": "#98a3b3", "ink-3": "#687386",
      line: "#1f2732", "line-2": "#2c3644",
      accent: "#6aa6ff", "accent-ink": "#07111f", danger: "#ee7a70",
      ...HUE_DARK,
    },
  },
  {
    id: "graphite", name: "Graphite", mode: "dark", builtin: true,
    colors: {
      paper: "#1a1a1a", side: "#141414", surface: "#222222", sunk: "#0f0f0f",
      ink: "#ececec", "ink-2": "#a8a8a8", "ink-3": "#787878",
      line: "#2e2e2e", "line-2": "#3d3d3d",
      accent: "#e5b567", "accent-ink": "#1b1405", danger: "#ee7a70",
      ...HUE_DARK,
    },
  },
  {
    id: "ocean", name: "Ocean", mode: "dark", builtin: true,
    colors: {
      paper: "#0d181b", side: "#091215", surface: "#132126", sunk: "#070f12",
      ink: "#dcebef", "ink-2": "#91aab2", "ink-3": "#627f88",
      line: "#1e3036", "line-2": "#2c434b",
      accent: "#4ec9c1", "accent-ink": "#06201f", danger: "#ee7a70",
      ...HUE_DARK,
    },
  },
  {
    id: "ember", name: "Ember", mode: "dark", builtin: true,
    colors: {
      paper: "#1b1412", side: "#150f0e", surface: "#241a17", sunk: "#100b0a",
      ink: "#f2e6df", "ink-2": "#b79f94", "ink-3": "#8a7067",
      line: "#33251f", "line-2": "#49352c",
      accent: "#ef9161", "accent-ink": "#1c0d07", danger: "#ff746b",
      ...HUE_DARK,
    },
  },
  {
    id: "orchid", name: "Orchid", mode: "dark", builtin: true,
    colors: {
      paper: "#17131f", side: "#110e18", surface: "#201a2b", sunk: "#0d0a13",
      ink: "#ece6f5", "ink-2": "#ab9fc0", "ink-3": "#7e7296",
      line: "#2b2339", "line-2": "#3b3050",
      accent: "#b69cff", "accent-ink": "#130b25", danger: "#ee7a70",
      ...HUE_DARK,
    },
  },
];

/** Starting point for your own theme. Every key is optional. */
export const TEMPLATE = {
  name: "My Theme",
  mode: "dark",
  colors: {
    paper: "#16171a", side: "#121316", surface: "#1e2024", sunk: "#101114",
    ink: "#e8e9ec", "ink-2": "#a3a6ae", "ink-3": "#747780",
    line: "#2b2d33", "line-2": "#3a3d45",
    accent: "#7c97f5", "accent-ink": "#101216", danger: "#ee7a70",
    "slate-bg": "#212328", "slate-fg": "#9a9da6",
    "blue-bg": "#1b2233", "blue-fg": "#7c97f5",
    "violet-bg": "#231e33", "violet-fg": "#a58cf2",
    "amber-bg": "#2a2418", "amber-fg": "#e0a63f",
    "rose-bg": "#2f1e21", "rose-fg": "#ee8088",
    "green-bg": "#1b2a21", "green-fg": "#5cc389",
  },
};

export const PREVIEW_BASE: Record<Mode, Record<string, string>> = {
  light: { paper: "#f6f6f4", surface: "#ffffff", ink: "#1b1c1f", accent: "#3558d6", line: "#e2e2de" },
  dark: { paper: "#16171a", surface: "#1e2024", ink: "#e8e9ec", accent: "#7c97f5", line: "#2b2d33" },
};

export function parseTheme(text: string, file: string): Theme | null {
  try {
    const v = JSON.parse(text);
    if (typeof v?.name !== "string" || (v.mode !== "light" && v.mode !== "dark") || typeof v.colors !== "object" || !v.colors) return null;
    const colors: Record<string, string> = {};
    for (const k of THEME_KEYS) {
      const c = v.colors[k];
      if (typeof c === "string" && SAFE.test(c)) colors[k] = c.trim();
    }
    return { id: `user:${file}`, name: v.name.slice(0, 40), mode: v.mode, colors, builtin: false, file };
  } catch {
    return null;
  }
}

export function resolveTheme(all: Theme[], mode: Mode, id: string): Theme | undefined {
  return all.find((t) => t.id === id && t.mode === mode) ?? all.find((t) => t.mode === mode);
}

let applied: string[] = [];
export function applyTheme(t: Theme | undefined) {
  const s = document.documentElement.style;
  applied.forEach((k) => s.removeProperty(`--${k}`));
  applied = [];
  if (!t) return;
  for (const [k, v] of Object.entries(t.colors)) {
    s.setProperty(`--${k}`, v);
    applied.push(k);
  }
}