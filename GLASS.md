# Glass look

An optional, CSS-only frosted look for Plank. It is off by default. It does **not** use a
transparent native window, Mica or Acrylic; ordinary webview CSS draws a wallpaper behind
translucent panels.

## Behavior

- `useGlass()` runs in both windows (main and settings) and sets `data-glass="on"` on
  `<html>` when `settings.glass` is true.
- The wallpaper is drawn on `body`. If none is set, or the stored file is missing, a
  theme-aware gradient is used instead, so the app always looks normal.
- Structural surfaces (resizable panels, `bg-side`, `bg-paper`, `bg-surface`, `bg-sunk`
  and `dialog.sheet`) get a translucent background plus `backdrop-filter: blur(...)`.
- Text, chips and the Excalidraw canvas are not blurred; only the panels behind them are.
- Browsers without `backdrop-filter` get a mostly opaque tint instead of a broken layout.

## Settings

Stored in `settings.json` in the OS app-config folder. Missing fields use these defaults:

| Field | Default | Meaning |
| --- | --- | --- |
| `glass` | `false` | Master switch. |
| `glass_blur` | `14` | Blur radius in px, 0-40 in Settings. |
| `glass_alpha` | `78` | Panel opacity in percent, 35-95 in Settings. |
| `wallpaper` | `null` | Stored file name, e.g. `wallpaper-1730000000.png`. |

The store and Rust `Settings` struct use the same names and defaults. `settings-changed`
events keep the two windows in sync.

## Wallpaper files

Rust owns the image. The page never gets filesystem access to it.

- `set_wallpaper(path)` copies a JPG, PNG or WebP (max 15 MB) into
  `app_config_dir/wallpaper/` and returns a generated `wallpaper-<timestamp>.<ext>` name.
  Older wallpaper files are removed.
- `read_wallpaper(name)` returns the bytes. Names are validated: no separators, no `..`,
  and the extension must be one of the four allowed ones.
- `clear_wallpaper()` removes stored wallpaper files.
- The frontend turns the bytes into a blob URL, sets `--wallpaper`, and revokes the URL
  when it changes or the hook unmounts.

## Files

| Layer | File |
| --- | --- |
| Frontend hook | `src/hooks/useGlass.ts` |
| Settings UI | `src/features/settings/GlassSection.tsx` |
| Styling | `src/styles/index.css` (end of file) |
| Shared types/defaults | `src/lib/types.ts`, `src/store/app.ts` |
| Commands | `src/lib/api.ts` |
| Rust commands | `src-tauri/src/lib.rs` |
| Rust file rules/tests | `src-tauri/src/glass.rs` |

## Checks

`cargo test` covers copy, replace, clear and path rejection. Frontend checks are
`bun run typecheck` and `bun run build`. Visual check: Settings → Appearance → Glass look.
