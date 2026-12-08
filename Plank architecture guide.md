# Plank architecture guide

How the app is built, and where to change things. For the user guide, see [README.md](README.md). For the optional glass look, see [GLASS.md](GLASS.md).

## 1. The idea in one minute

Plank is a desktop app. The window is a web page written in React. The brain is Rust. The database is a folder of plain files that you own.

- The page never reads or writes files directly. It asks Rust, and Rust checks every request before it acts.
- Rust watches the vault and tells the page when files change. The page reloads what it shows.
- Settings live in the app config folder. Notes, cards, boards and drawings live in your vault folder.
- The same React bundle serves two windows: the main app and Settings.

## 2. The big picture

```
 React page (src/)                         Rust (src-tauri/src/)
 -----------------                         ---------------------
 screens                                   lib.rs     commands, settings, watcher, windows
   | read and change state                   |
 store (zustand)                           vault.rs   files, folders, path rules, trash
   | calls                                   board.rs   boards and cards
 lib/api.ts ---- invoke(command) --------> note.rs    frontmatter, progress
            <--- result or error ---------  backup.rs  zip export/import, snapshots
            <--- events ------------------  glass.rs   wallpaper import, resize, read
 events: vault-changed, settings-changed,      |
         themes-changed                       files on disk
```

One rule explains most of the code: **the page asks, Rust decides**. A rule that matters (stay inside the vault, never overwrite, a board holds cards only) is enforced in Rust, so a bug in the page cannot break it.

## 3. Folder map

```
taurinote/                  the repository (the app is named Plank)
  package.json              scripts: dev, build, typecheck; Tauri CLI
  vite.config.ts            Vite, React and Tailwind, fixed port 1420
  index.html                sets the local Excalidraw asset path
  scripts/
    copy-excalidraw-assets.mjs   copies every drawing font for offline use
  src/                      the React app
    main.tsx                starts React
    App.tsx                 picks main or settings window, runs theme and glass hooks
    styles/index.css        design tokens, themes, editor look, glass look
    lib/
      types.ts              shared shapes: TreeNode, Settings, CardSummary
      api.ts                one wrapper per Rust command
      util.ts               path helpers, money format, progress count, sameNote
      wiki.ts               page collection, picker search, link resolution
      fonts.ts              font presets for Settings
      themes.ts             built-in themes, theme parsing, CSS variable application
      open.ts               opens links in the system browser
    store/
      app.ts                main state: settings, vault, tree, view
      dialog.ts             prompt, confirm and date/time dialogs
      flush.ts              save-everything-now registry
    hooks/
      useTheme.ts           applies theme, fonts, text size
      useGlass.ts           applies glass mode and wallpaper
    features/
      shell/                window layout, sidebar, title bar, dialogs, menus
      tree/                 file tree, drag and drop, create actions
      hub/                  folder page with tiles
      board/                kanban: columns, cards, drag and drop
      editor/               note page, block editor, Markdown editor, card drawer
      drawing/              Excalidraw page and asset path
      settings/             settings window, backup flow, glass section
      welcome/              first screen
  src-tauri/
    tauri.conf.json         window setup and bundle settings
    capabilities/           what each window may ask Tauri to do
    src/                    lib.rs, vault.rs, board.rs, note.rs, backup.rs, glass.rs
  README.md                 public user guide
  Plank architecture guide.md
  GLASS.md
```

## 4. What is stored on disk

```
MyVault/
  Notes/idea.md             a note
  Sketches/map.excalidraw   a drawing (JSON)
  Sales/                    a folder that holds board.md is a board
    board.md                columns, card order, colors
    Fleet telemetry.md      one card is one page
  .kanban/                  hidden: trash/ and snapshots/
```

A note or card file:

```markdown
---
stage: Doing
value: 148000
due: 2026-12-10
owner: Kai Tran
tags: [New]
---

- [x] Send quote
- [ ] Book demo
```

A board file, simplified:

```yaml
---
kanban: board
columns:
- name: Backlog
  hue: slate
  cards: []
- name: Doing
  hue: blue
  cards:
  - Fleet telemetry.md
---
```

- **Frontmatter** is optional YAML. Unknown keys are kept when Plank saves, so other tools can add their own.
- **Progress** is the count of checked leaf todos over all leaf todos. A todo with children is not counted, only its children. Code fences are skipped. The same rule exists in Rust (`note.rs`) and in TypeScript (`util.ts` `progressOf`). Change both together.
- **`board.md` decides where a card sits.** The `stage` key in the card is kept equal to its column. A new or moved-in file is appended to its `stage` column, or to the first column. Unplaced files are appended in name order.
- **A card is any visible `.md` file in a board folder** except `board.md`.
- **App settings** are not in the vault. They sit in the OS app config folder under the identifier `app.plank.desktop`: `settings.json`, a `themes/` folder, and `wallpaper/`.
- **Hidden paths** are invisible to the app. `.kanban/trash` keeps the last 100 delete batches; `.kanban/snapshots` keeps the latest 20 zip snapshots.

## 5. Rust side

| File | Job |
| --- | --- |
| `lib.rs` | Command wrappers, settings load and save, file watcher, settings window, theme and wallpaper commands |
| `vault.rs` | Tree listing, note read/write, drawings, create, rename, move, delete to trash, path rules |
| `board.rs` | Board layout, card summaries, add card, name rules, atomic write, card stage sync |
| `note.rs` | Split and join frontmatter, progress count |
| `backup.rs` | Zip export, import (new vault or merge), snapshots |
| `glass.rs` | Wallpaper validation, EXIF-aware resize, JPEG/PNG encode, read, clear |

**Commands** (all registered in the `generate_handler` list at the bottom of `lib.rs`):

| Group | Commands |
| --- | --- |
| Settings | `get_settings`, `set_settings`, `open_settings` |
| Vault | `open_vault`, `list_tree` |
| Notes | `read_note`, `write_note`, `create_note` |
| Files | `create_folder`, `rename_entry`, `move_entry`, `delete_entry` |
| Drawings | `create_drawing`, `read_drawing`, `write_drawing` |
| Boards | `create_board`, `load_board`, `save_board_layout`, `add_card` |
| Backup | `export_backup`, `import_backup`, `snapshot_now` |
| Themes | `themes_folder`, `list_themes`, `import_theme`, `delete_theme` |
| Wallpaper | `set_wallpaper`, `read_wallpaper`, `clear_wallpaper` |

**Rules Rust enforces** (so the page cannot get around them):

- Every path must be inside the vault. No `..`, no hidden folders, no symlink escape.
- A board holds cards only: Markdown files. No folders, boards or drawings inside it.
- A move reports success only if the item really left its old place.
- Saving never creates a file. If the file was moved or deleted, saving fails with a message.
- Delete means move to `.kanban/trash`. The last 100 batches are kept.
- Names: no board as a note name, no Windows device names, 120 characters at most.
- `board.md` cannot be renamed, moved or deleted alone. Delete the whole board instead.
- Renaming a card updates its entry in `board.md`.
- Files over 10 MB (notes) or 25 MB (drawings) do not open. Drawings over 25 MB do not save.
- Drawing saves must be valid Excalidraw JSON.
- Backup import requires a Plank manifest. Merge collisions keep both files and add `(imported)`.
- Wallpapers must be JPG, PNG or WebP, at most 15 MB. Stored names are generated and validated; `..` and separators are rejected.
- Theme files must be small valid JSON with a name, a mode and a colors object.

**Events:**

- `vault-changed` is emitted by the watcher after a short debounce. Hidden paths are ignored.
- `settings-changed` is emitted after `set_settings`. Both windows update. In the main window, a changed `last_vault` also opens that vault.
- `themes-changed` is emitted after importing or deleting a theme. Both windows reload the theme list.

## 6. Frontend side

### Two windows, one bundle

`App.tsx` reads the window label. Label `settings` shows the settings window. Anything else shows the main shell. Both windows run `useTheme` and `useGlass`, so a change shows in both at once through the `settings-changed` event.

### The store (`store/app.ts`)

- `settings`, `ready`
- `vault`: the open folder
- `tree`: the file tree from Rust
- `view`: which screen is open. One of `none`, `folder`, `board`, `note`, `drawing`
- `peek`: the card open in the side drawer
- `tick`: a number that goes up when files change, so screens reload
- `userThemes`, `expanded` folders, the current toast message

`Shell.tsx` reads `view` and shows `HubScreen` (none or folder), `BoardScreen`, `NotePage`, or `DrawingScreen`. `CardPeek` is mounted alongside a board.

### Five flows to know

1. **Open a vault.** The store calls `open_vault`. Rust starts the watcher. The store calls `list_tree` and fills `tree`.
2. **Drag a card.** `BoardScreen` moves it in local state while you drag. On drop it calls `save_board_layout`. Rust writes `board.md` and fixes the `stage` key in the card.
3. **Type in a note.** `NotePage` waits 500 ms after the last key, then calls `write_note`. The file changes, the watcher fires `vault-changed`, `tick` goes up, and `NotePage` reads the file back. It rebuilds the editor only if the file differs from what it saved (`sameNote` ignores a trailing newline and key order). Outside edits are ignored while there is unsaved local work.
4. **Move a file in the tree.** First `flushAll` saves every open page. Then `move_entry`. If Rust refuses, a toast shows the reason.
5. **Open a page link.** The link node resolves its target against the current tree, expanding the folder on the way. Missing pages stay visible as broken links and never create files.

### Autosave and the flush registry (`store/flush.ts`)

Every open page registers a save function. Before move, rename or delete, the code calls `flushAll`, so a late autosave can never write to the old path. Rust also refuses to create a file on save, as a second guard. Drawings use the same registry.

### The editor (`features/editor`)

- **NotePage**: title rename, card properties, progress bar, mode switch, autosave. Card-only properties are Stage, Value, Due, Due time, Owner, Tags, and checklist progress.
- **BlockEditor**: Tiptap with Markdown in and out. It has the slash menu, the block drag handle, the table toolbar, and the page-link picker.
- **SourceEditor**: CodeMirror for raw Markdown. `Ctrl/Cmd+/` switches mode.
- **CardPeek**: the resizable side drawer that slides in on the board and holds a compact `NotePage`. `Esc` closes it.
- **TightTaskList**: keeps todo lists free of blank lines in the saved Markdown.

Custom editor blocks:

- **Callout** (`Callout.tsx`): Obsidian-compatible `> [!type] Title` blockquotes. Types are note, info, tip, warning, danger, success and quote. The type and title are editable in the block; the saved form stays a blockquote.
- **HTML block** (`HtmlBlock.tsx`): raw HTML with a source/preview switch, line numbers, copy, and starter templates. Preview is sanitized: scripts, styles, objects, embeds, meta, base and link elements are removed; event handlers and `javascript:` URLs are stripped; iframes must be HTTP(S) and get a sandbox.
- **Date and time** (`DateTimeNode.tsx`): inline date, time or date-time chips, stored as `<time data-datetime-kind=... data-datetime-value=...>` so the Markdown remains readable.
- **Wiki link** (`WikiLink.tsx`): inline atomic node for `[[Page]]` and `[[Page|Label]]`. It serializes to wiki text when possible, or to an inline HTML span when the target or label contains brackets, pipes or newlines.

### Page links (`lib/wiki.ts`)

- `collectWikiPages(tree)` walks notes and cards only. Drawings and folders are not link targets.
- The picker starts when `[[` is typed. `splitWikiInput` splits at the first `|` into query and label, so typing a label never filters the list.
- `searchWikiPages` ranks exact names, prefixes, substrings and paths, and adds a bonus for the current folder.
- `resolveWikiPage` tries the full target first, then retries without `#section`. Exact names are preferred in the current folder. `Folder/Page` matches by path suffix, and `/Page` is anchored at the vault root.
- `linkTargetFor` writes a plain name when it is unique, or a vault-relative path (or `/Name` at the root) when two pages share a name.
- Markdown parsing installs a markdown-it inline rule once per parser instance. The input rule turns typed `[[...]]` into a node; the picker inserts the same node directly.

### Themes and looks

- `styles/index.css` defines colors as CSS variables (`paper`, `side`, `surface`, `sunk`, `ink`, `ink-2`, `ink-3`, `line`, `line-2`, `accent`, `accent-ink`, `danger`, and a background/foreground pair per column hue).
- Tailwind names map to them: `bg-paper`, `text-ink`, `border-line`, `bg-hue-bg`.
- A theme file only overrides those variables at runtime (`lib/themes.ts`, `hooks/useTheme.ts`). Light or dark comes from `data-theme` on the `<html>` tag.
- There are 12 built-in themes: six light and six dark. Every built-in fills every theme key, so switching never leaves a stale variable behind.
- Custom themes are imported from Settings or dropped into the app config `themes/` folder. Imported files are validated, and color values are checked before being applied.
- Font presets live in `lib/fonts.ts`; a custom font name is written as `custom:Font Name`.
- Glass look is switched by `data-glass` on the `<html>` tag. It is plain CSS at the end of `index.css`. One blurred wallpaper layer sits behind translucent panels; panels do not run `backdrop-filter` individually, though a dialog gets one for readability. The wallpaper blob URL is cached per window, and raw bytes travel over IPC as an `ArrayBuffer`. See `GLASS.md`.

### Motion

Only CSS transitions on `transform` and `opacity`, the native `dialog` element, and the browser built-in drag overlay. No animation library. Reduced-motion settings turn all of it off.

## 7. How to add things

**A new Rust command**

1. Write the function in the right module (`vault.rs` for files, `board.rs` for boards).
2. Add a thin wrapper in `lib.rs`. Check the path with the `inside` helper.
3. Add the name to the `generate_handler` list.
4. Add one line in `src/lib/api.ts`.

Own commands need no change in `capabilities`.

**A new file type** (copy what drawings did)

1. `vault.rs`: list it in the tree with a new kind, add create, read and write with checks.
2. `types.ts`: add the kind. `store/app.ts`: add a view type and handle it in `openPath`.
3. Make a screen in `features`. Show it in `Shell.tsx`. Load heavy libraries with `lazy` so startup stays fast.
4. Add an icon in `FileTree.tsx` and `HubScreen.tsx`, and a create entry in `actions.ts`.
5. Register a flush function in the screen if it autosaves.

**A new setting**

1. `lib.rs`: add the field to the `Settings` struct and to `Default`.
2. `types.ts` `Settings` and `DEFAULT_SETTINGS` in `store/app.ts`: add the same field.
3. Add a control in `features/settings`. Use `patchSettings`.
4. If it changes the look, apply it in `useTheme.ts` or a similar hook.

**A new card property**

1. `board.rs`: read the key in `summarize` and add it to `CardSummary`.
2. `types.ts` `CardSummary`: add it.
3. `CardTile.tsx` shows it on the board. `NotePage.tsx` adds a Prop row to edit it with `editMeta`.

**A new theme color**

1. `index.css`: add the variable in `:root` and in `:root[data-theme="dark"]`.
2. Add a line in the `@theme inline` block so Tailwind gets a class.
3. Add the key to `THEME_KEYS` in `lib/themes.ts` so theme files can set it.

**A new block in the editor**

- For a standard Tiptap command, add one item to the `ITEMS` list at the top of `BlockEditor.tsx`. It appears in the slash menu by itself.
- For a custom node, follow the pattern of `Callout.tsx`, `HtmlBlock.tsx`, `DateTimeNode.tsx` or `WikiLink.tsx`:
  1. Create the Tiptap `Node`, the React node view, and the `markdown` storage serializer/parser.
  2. Add the extension to the `extensions` list in `BlockEditor.tsx`.
  3. Add the slash-menu item in `ITEMS` when it needs one.
  4. Add styles in `index.css` using theme variables, not hard-coded colors.
  5. Make sure the Markdown round trip is stable; external editors must still be able to read the note.

**A shortcut**

Add it in the keydown handler in `Shell.tsx`. Keep editor shortcuts inside the editor files.

## 8. Rules that keep it stable

- Put rules in Rust first, then show them in the page.
- Never write to a file without calling `flushAll` first when a path changes.
- Do not make save create files.
- `board.md` is the single source of truth for card order.
- Keep Rust and TypeScript progress counting the same.
- Keep Markdown round trips stable, including custom block serializers.
- Keep motion to transform and opacity.
- Lazy-load anything big.
- Anything optional (glass, wallpaper) must default to off and must fail back to the normal look.
- Theme colors and imported HTML are untrusted input. Keep the existing validation and sanitizing paths.

## 9. Checks to run after a change

- In `src-tauri`, run `cargo test`. It covers notes, boards, moves, trash, backup, drawings and wallpaper import.
- In the project root, run `bun run typecheck`.
- Run `bun run build` to catch production-only TypeScript or bundling problems.
- Then run `bun run tauri dev` and try: create, drag a card, type then pause, move a file, delete, create a page link, export a backup, toggle glass.

There is no frontend unit-test runner. For a small pure helper, a `bun -e` check is the quickest option.

## 10. Known limits and ideas

- A drag inside a todo list moves the whole list, not one item.
- `[[Page#Section]]` preserves the section text but does not scroll to the heading yet.
- Page links target notes and cards only. Missing pages are not created automatically.
- Currency on cards is displayed with a dollar sign. Make it a setting if you need another.
- Images in the editor are inserted by URL. A native file picker and copied local assets would be a good next step.
- Drawings open as their own page. Embedding a drawing inside a note is a good next step.
- A board holds Markdown cards only. Nested folders need a normal folder.
- There is no full-text search or graph view yet.
- Restoring from `.kanban/trash` is manual: copy the file back.
- Real window blur (Mica or Acrylic) needs a Rust crate and a see-through window. The glass look avoids that on purpose.

## Appendix: how Excalidraw fits

- File type: `.excalidraw`, plain JSON, shown in the tree as a drawing.
- Rust: `create_drawing`, `read_drawing`, `write_drawing` in `vault.rs`. Saves only valid Excalidraw JSON and never creates a file.
- Page: `features/drawing/DrawingScreen.tsx`, loaded lazily from `Shell.tsx`. It saves 0.8 seconds after a real change, not on pan or zoom.
- It tracks a signature of element versions, file metadata and background color, so selection and viewport changes do not write.
- It flushes pending changes when leaving the page and through `store/flush.ts`, and ignores watcher reloads while a local save is pending.
- Fonts: copied by `scripts/copy-excalidraw-assets.mjs` into `public/excalidraw-assets`, so it works offline. `index.html` sets the asset path before modules load.
- Theme: follows the app theme through `data-theme` and `updateScene`, without remounting the canvas.
- AI: the Excalidraw AI entry point and top-right AI UI are disabled.
