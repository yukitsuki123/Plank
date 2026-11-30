# Plank review

Date: 2026-11-30

## Summary

Tauri can now build and run. Excalidraw is fully local, the built-in theme list is larger,
the optional glass look is wired end to end, and several autosave/type bugs are fixed.
`GLASS.md` was empty at the start, so the implemented glass behavior was recorded there
using `Plank architecture guide.md` as the source of truth.

## Why Tauri would not run

- The GNU Rust toolchain first failed with `dlltool.exe: program not found`, then
  `ld: cannot find crt2.o`. WinLibs MinGW was extracted to
  `C:\Users\MYPC\AppData\Local\Programs\mingw64`, and its `bin` folder was added to PATH.
- With GNU linking, `cdylib` produced `export ordinal too large: 89558`.
  `src-tauri/Cargo.toml` now uses `crate-type = ["staticlib", "rlib"]`; Tauri needs the
  staticlib for the desktop binary and does not need cdylib here.
- A later `bun run tauri dev` was blocked by a stale Vite process (PID 8672) holding port
  1420. That leftover process tree from an earlier session was stopped.

## Excalidraw offline

- `scripts/copy-excalidraw-assets.mjs` now copies **every** font folder from
  `node_modules/@excalidraw/excalidraw/dist/prod/fonts`, including the ~12 MB `Xiaolai`
  folder that the old script skipped. It fails loudly if required fonts are missing.
- `package.json` runs the copy script before both `dev` and `build`, and adds
  `typecheck`. Generated files stay gitignored under `public/excalidraw-assets`.
- `index.html` sets `window.EXCALIDRAW_ASSET_PATH = "/excalidraw-assets/"` in an inline
  script before any module loads. `src/features/drawing/excalidrawAssets.ts` keeps the
  same value as a fallback for contexts without `index.html`.
- `DrawingScreen.tsx` now:
  - disables Excalidraw's AI entry point and hides the top-right AI button;
  - syncs light/dark with the app theme through `updateScene` without remounting;
  - saves only when elements, file data or background actually change (pan, zoom and
    selection no longer trigger writes);
  - flushes pending changes when leaving the page and via `store/flush.ts`;
  - ignores watcher reloads while a local save is pending, preventing lost strokes.
- The bundle still contains Excalidraw's CDN fallback string, but it is no longer reached
  because the local path is set before load and all nine font folders exist. `dist/` was
  checked and contains `Excalifont`, `Virgil`, `Cascadia`, `Xiaolai` and the other fonts.

## Themes

`src/lib/themes.ts` now provides 12 built-in themes instead of 6. Added: **Linen**, **Sky**,
**Blossom** (light) and **Ocean**, **Ember**, **Orchid** (dark). Every built-in theme fills
all 24 `THEME_KEYS` values, including the six hue background/foreground pairs and
`danger`, so switching themes cannot leave a stale variable from the previous theme.

## Glass look

Implemented to match `Plank architecture guide.md` and documented in `GLASS.md`:

- `Settings` fields and defaults in both TypeScript and Rust: `glass: false`,
  `glass_blur: 14`, `glass_alpha: 78`, `wallpaper: null`.
- Rust commands in `src-tauri/src/lib.rs`: `set_wallpaper`, `read_wallpaper`,
  `clear_wallpaper`, backed by the existing validation in `src-tauri/src/glass.rs`.
- `src/lib/api.ts` exposes those commands; `useGlass()` runs in both windows from
  `App.tsx`; `GlassSection` is rendered under Settings → Appearance.
- Blob URLs are copied into an `ArrayBuffer`-backed `Uint8Array` before being given to
  `Blob`, and revoked on change/unmount.
- CSS at the end of `src/styles/index.css` draws the wallpaper (or a theme-aware gradient
  fallback) behind translucent panels using `backdrop-filter`. No transparent native
  window is required, and the effect degrades to a tint if blur is unsupported.

## Other fixes

- `View` now includes the `drawing` variant, and `App.tsx` uses typed Zustand selectors
  instead of `any`.
- Fixed the `useGlass` wallpaper byte conversion that would otherwise fail in the webview.
- Corrected shared settings defaults and minor formatting issues in the store and Rust
  settings struct.

## Verification

| Check | Result |
| --- | --- |
| `bun run typecheck` | Pass |
| `cargo test` (in `src-tauri`) | 12 passed, 0 failed |
| `bun run build` | Pass; `dist/excalidraw-assets/fonts` has all 9 folders |
| `bun scripts/copy-excalidraw-assets.mjs` | Copied 9 folders |
| `bun run tauri dev` | After clearing the stale Vite lock, Vite was ready, Cargo finished, and a responsive `Plank` window opened. A duplicate app process from the earlier session was stopped. |

Note: `GLASS.md` was 0 bytes before this pass. It now contains the glass specification that
was implemented. `Plank architecture guide.md` was left unchanged.
