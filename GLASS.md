# Glass look

An optional, CSS-only frosted look for Plank. It is off by default. It does **not** use a
transparent native window, Mica or Acrylic; ordinary webview CSS draws a wallpaper behind
translucent panels.

## Behavior

- `useGlass()` runs in both windows (main and settings) and sets `data-glass="on"` on
  `<html>` when `settings.glass` is true.
- The wallpaper is drawn on a fixed layer behind the app. If none is set, or the stored
  file is missing, a theme-aware gradient is used instead, so the app always looks normal.
- That layer is blurred once with `filter: blur(...)`. Structural surfaces (resizable
  panels, `bg-side`, `bg-paper`, `bg-surface`, `bg-sunk`) are just translucent; they do
  not run `backdrop-filter` individually. A dialog gets one `backdrop-filter` so text
  behind it cannot bleed through. This keeps the glass look while avoiding dozens of GPU
  samples of the same large image.
- Text, chips and the Excalidraw canvas are not blurred.
- The blob URL for the wallpaper is cached for the life of the window, so toggling glass or
  changing blur/opacity does not read and decode the file again. Replacing the wallpaper
  swaps the URL after the new bytes arrive, so there is no blank flash.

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

- `set_wallpaper(path)` accepts a JPG, PNG or WebP (max 15 MB) and stores it in
  `app_config_dir/wallpaper/`. Images whose longest edge is over 2560 px are decoded,
  rotated from EXIF, shrunk to fit 2560 px and stored as JPEG at quality 82 (PNG when the
  image has real transparency). Small images are copied byte for byte. Older wallpaper
  files are removed, and the generated `wallpaper-<milliseconds>.<ext>` name is returned.
- Processing runs on a blocking worker, so picking a large photo does not freeze the UI.
- `read_wallpaper(name)` returns raw bytes as an `ArrayBuffer` (`tauri::ipc::Response`),
  not a JSON number array. Names are validated: no separators, no `..`, and the extension
  must be one of the four allowed ones.
- `clear_wallpaper()` removes stored wallpaper files.
- The frontend turns the bytes into a blob URL, sets `--wallpaper`, and revokes the URL
  when the wallpaper changes or the window closes.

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
