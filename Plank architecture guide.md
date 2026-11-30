# Plank architecture guide

How the app is built, and where to change things.

## 1. The idea in one minute

Plank is a desktop app. The window is a web page written in React. The brain is Rust. The database is a folder of plain files that you own.

- The page never touches the disk. It asks Rust, and Rust checks every request before it acts.
- Rust tells the page when files change, and the page reloads what it shows.
- Settings live in the app config folder. Notes, cards and drawings live in your vault folder.

## 2. The big picture

```
 React page (src/)                         Rust (src-tauri/src/)
 -----------------                         ---------------------
 screens                                   lib.rs  commands, settings, watcher
   | read and change state                   |
 store (zustand)                           vault.rs  files, folders, rules, trash
   | calls                                   board.rs  boards and cards
 lib/api.ts  ---- invoke(command) ---->    note.rs   frontmatter, progress
             <---- result or error -----   backup.rs zip export and import
             <---- events ---------------  glass.rs  wallpaper
                                             |
 events: vault-changed                     files on disk
         settings-changed
         themes-changed
```

One rule explains most of the code: **the page asks, Rust decides**. A rule that matters (no folders in a board, never overwrite, stay inside the vault) is enforced in Rust, so a bug in the page cannot break it.

## 3. Folder map

```
plank/
  package.json            scripts: dev, build, typecheck
  vite.config.ts          build config and the @ alias
  scripts/copy-excalidraw-assets.mjs   copies drawing fonts so it works offline
  src/                    the React app
    main.tsx              starts React
    App.tsx               picks main or settings window, runs the theme and glass hooks
    styles/index.css      design tokens, themes, editor look, glass look
    lib/
      types.ts            shared shapes: TreeNode, Settings, CardSummary
      api.ts              one wrapper per Rust command
      util.ts             path helpers, money format, progress count, sameNote
      fonts.ts            font presets for Settings
      themes.ts           built-in themes and the theme file parser
    store/
      app.ts              main state: settings, vault, tree, current view
      dialog.ts           prompt and confirm boxes
      flush.ts            save-everything-now registry
    hooks/
      useTheme.ts         applies theme, fonts, text size
      useGlass.ts         applies glass mode and wallpaper
    features/
      shell/              window layout, sidebar, title bar, dialogs, menus
      tree/               file tree and the create actions
      hub/                folder page with tiles
      board/              kanban: columns, cards, drag and drop
      editor/             note page, block editor, markdown editor, card drawer
      drawing/            Excalidraw page
      settings/           settings window, backup flow, glass section
      welcome/            first screen
  src-tauri/
    tauri.conf.json       window setup
    capabilities/         what each window may ask Tauri to do
    src/                  lib.rs, vault.rs, board.rs, note.rs, backup.rs, glass.rs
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

A card file:

```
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

- **Progress** is the count of checked leaf todos over all leaf todos. A todo with children is not counted, only its children. Code fences are skipped. The same rule exists in Rust (note.rs) and in TypeScript (util.ts progressOf). Change both together.
- **Unknown frontmatter keys are kept** when Plank saves, so other tools can add their own.
- **board.md decides where a card sits.** The stage key in the card is kept equal to its column. A new or moved-in file is placed by its stage, or in the first column.
- **App settings** are not in the vault. They sit in the app config folder: settings.json, a themes folder, and the wallpaper copy.

## 5. Rust side

| File | Job |
| --- | --- |
| lib.rs | Command wrappers, settings load and save, file watcher, settings window |
| vault.rs | Tree listing, read and write, create, rename, move, delete to trash, path rules, drawings |
| board.rs | Board layout, card summaries, add card, name rules, atomic write |
| note.rs | Split and join frontmatter, progress count |
| backup.rs | Zip export, import (new vault or merge), snapshots |
| glass.rs | Copy and read the wallpaper image |

**Commands** (all registered in the generate\_handler list at the bottom of lib.rs):

| Group | Commands |
| --- | --- |
| Settings | get\_settings, set\_settings, open\_settings |
| Vault | open\_vault, list\_tree |
| Notes | read\_note, write\_note, create\_note |
| Files | create\_folder, rename\_entry, move\_entry, delete\_entry |
| Drawings | create\_drawing, read\_drawing, write\_drawing |
| Boards | create\_board, load\_board, save\_board\_layout, add\_card |
| Backup | export\_backup, import\_backup, snapshot\_now |
| Themes | themes\_folder, list\_themes, import\_theme, delete\_theme |
| Wallpaper | set\_wallpaper, read\_wallpaper, clear\_wallpaper |

**Rules Rust enforces** (so the page cannot get around them):

- Every path must be inside the vault. No dot-dot, no hidden folders, no symlink escape.
- A board holds cards only: markdown files. No folders, boards or drawings inside it.
- A move reports success only if the item really left its old place.
- Saving never creates a file. If the file was moved or deleted, saving fails with a message.
- Delete means move to .kanban/trash. The last 100 batches are kept.
- Names: no board as a note name, no Windows device names, 120 characters at most.
- board.md cannot be renamed, moved or deleted alone.
- Files over 10 MB (notes) or 25 MB (drawings) do not open.
- Drawing saves must be valid Excalidraw JSON.

## 6. Frontend side

### Two windows, one bundle

App.tsx reads the window label. Label settings shows the settings window. Anything else shows the main shell. Both windows run the theme and glass hooks, so a change shows in both at once through the settings-changed event.

### The store (store/app.ts)

- settings, ready
- vault: the open folder
- tree: the file tree from Rust
- view: which screen is open. One of none, folder, board, note, drawing
- peek: the card open in the side drawer
- tick: a number that goes up when files change, so screens reload
- userThemes, expanded folders, the current toast message

Shell.tsx reads view and shows: HubScreen (none, folder), BoardScreen, NotePage, or DrawingScreen.

### Four flows to know

1. **Open a vault.** The store calls open\_vault. Rust starts the watcher. The store calls list\_tree and fills tree.
2. **Drag a card.** BoardScreen moves it in local state while you drag. On drop it calls save\_board\_layout. Rust writes board.md and fixes the stage key in the card.
3. **Type in a note.** NotePage waits 500 ms after the last key, then calls write\_note. The file changes, the watcher fires vault-changed, tick goes up, NotePage reads the file back. It rebuilds the editor only if the file differs from what it saved (sameNote ignores a trailing newline and key order).
4. **Move a file in the tree.** First flushAll saves every open page. Then move\_entry. If Rust refuses, a toast shows the reason.

### Autosave and the flush registry (store/flush.ts)

Every open page registers a save function. Before move, rename or delete, the code calls flushAll, so a late autosave can never write to the old path. Rust also refuses to create a file on save, as a second guard.

### The editor (features/editor)

- NotePage: title, card properties, progress bar, mode switch, autosave.
- BlockEditor: Tiptap with markdown in and out. It has the slash menu and the block drag handle. TightTaskList keeps todo lists free of blank lines.
- SourceEditor: CodeMirror for raw markdown. Ctrl or Cmd plus slash switches mode.
- CardPeek: the side drawer that slides in on the board and holds a NotePage.

### Themes and looks

- styles/index.css defines colors as CSS variables (paper, side, surface, ink, line, accent, and a pair per column color).
- Tailwind names map to them: bg-paper, text-ink, border-line, bg-hue-bg.
- A theme file only overrides those variables at runtime (lib/themes.ts, hooks/useTheme.ts). Light or dark comes from data-theme on the html tag.
- Glass look is switched by data-glass on the html tag. It is plain CSS at the end of index.css. It needs no see-through window.

### Motion

Only CSS transitions on transform and opacity, the native dialog element, and the browser built-in drag overlay. No animation library. Reduced-motion settings turn all of it off.

## 7. How to add things

**A new Rust command**

1. Write the function in the right module (vault.rs for files).
2. Add a thin wrapper in lib.rs. Check the path with the inside helper.
3. Add the name to the generate\_handler list.
4. Add one line in src/lib/api.ts.

Own commands need no change in capabilities.

**A new file type** (copy what drawings did)

1. vault.rs: list it in the tree with a new kind, add create, read and write with checks.
2. types.ts: add the kind. store/app.ts: add a view type and handle it in openPath.
3. Make a screen in features. Show it in Shell.tsx. Load heavy libraries with lazy so startup stays fast.
4. Add an icon in FileTree.tsx and HubScreen.tsx, and a create entry in actions.ts.
5. Register a flush function in the screen if it autosaves.

**A new setting**

1. lib.rs: add the field to the Settings struct and to Default.
2. types.ts Settings and DEFAULT\_SETTINGS in store/app.ts: add the same field.
3. Add a control in features/settings. Use patchSettings.
4. If it changes the look, apply it in useTheme.ts or a similar hook.

**A new card property**

1. board.rs: read the key in summarize and add it to CardSummary.
2. types.ts CardSummary: add it.
3. CardTile.tsx shows it on the board. NotePage.tsx adds a Prop row to edit it with editMeta.

**A new theme color**

1. index.css: add the variable in root and in the dark block.
2. Add a line in the theme block named theme inline so Tailwind gets a class.
3. Add the key to THEME\_KEYS in lib/themes.ts so theme files can set it.

**A new block in the editor**

Add one item to the ITEMS list at the top of BlockEditor.tsx. It shows in the slash menu by itself.

**A shortcut**

Add it in the keydown handler in Shell.tsx. Keep editor shortcuts inside the editor files.

## 8. Rules that keep it stable

- Put rules in Rust first, then show them in the page.
- Never write to a file without calling flushAll first when a path changes.
- Do not make save create files.
- The board.md file is the single source of truth for card order.
- Keep Rust and TypeScript progress counting the same.
- Keep motion to transform and opacity.
- Lazy-load anything big.
- Anything optional (glass, wallpaper) must default to off and must fail back to the normal look.

## 9. Checks to run after a change

- In src-tauri, run cargo test. It covers notes, boards, moves, trash, backup, drawings and wallpaper.
- In the project root, run npm run typecheck.
- Then run npm run tauri dev and try: create, drag a card, type then pause, move a file, delete, export a backup.

## 10. Known limits and ideas

- A drag inside a todo list moves the whole list, not one item.
- Wiki links and block links are not built yet.
- Currency on cards is a dollar sign. Make it a setting if you need another.
- Drawings open as their own page. Embedding a drawing inside a note is a good next step.
- Real window blur (Mica or Acrylic) needs a Rust crate and a see-through window. The glass look avoids that on purpose.

## Appendix: how Excalidraw fits

- File type: .excalidraw, plain JSON, shown in the tree as a drawing.
- Rust: create\_drawing, read\_drawing, write\_drawing in vault.rs. Saves only valid Excalidraw JSON and never creates a file.
- Page: features/drawing/DrawingScreen.tsx, loaded lazily from Shell.tsx. It saves 0.8 seconds after a real change, not on pan or zoom.
- Fonts: copied by scripts/copy-excalidraw-assets.mjs into public/excalidraw-assets, so it works offline.
- Theme: follows the app theme through the data-theme attribute.
