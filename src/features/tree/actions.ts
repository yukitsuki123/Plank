import { api, errText } from "../../lib/api";
import { dirname, findNode } from "../../lib/util";
import { useApp } from "../../store/app";
import { askText } from "../../store/dialog";

export type CreateKind = "note" | "folder" | "board" | "drawing";

/** Where "new" goes: the selected folder, the selected board (cards only),
 *  the folder of the open note, or the vault root. */
export function createTarget(): { dir: string; inBoard: boolean } | null {
  const { view, vault, tree } = useApp.getState();
  if (!vault) return null;
  if (view.type === "none") return { dir: vault, inBoard: false };
  if (view.type === "folder") return { dir: view.path, inBoard: false };
  if (view.type === "board") return { dir: view.path, inBoard: true };
  const parent = dirname(view.path);
  return { dir: parent, inBoard: findNode(tree, parent)?.kind === "board" };
}

/** Create something inside a note's sibling sub-page folder (Obsidian folder note). */
export async function createSubPage(notePath: string, kind: CreateKind = "note") {
  const app = useApp.getState();
  const label = kind === "note" ? "New sub-page" : kind === "folder" ? "New folder" : kind === "board" ? "New board" : "New drawing";
  const name = await askText(label, { placeholder: "Name" });
  if (!name) return;
  try {
    const dir = await api.ensureSubpageFolder(notePath);
    const path =
      kind === "note"
        ? await api.createNote(dir, name)
        : kind === "folder"
          ? await api.createFolder(dir, name)
          : kind === "board"
            ? await api.createBoard(dir, name)
            : await api.createDrawing(dir, name);
    app.toggleExpanded(notePath, true);
    await app.refreshTree();
    app.openPath(path, kind === "note" ? "note" : kind === "board" ? "board" : kind === "drawing" ? "drawing" : "folder");
  } catch (e) {
    app.notify(errText(e));
  }
}

export async function createIn(kind: CreateKind, dir?: string, inBoard?: boolean) {
  const app = useApp.getState();
  const target = dir !== undefined ? { dir, inBoard: inBoard ?? findNode(app.tree, dir)?.kind === "board" } : createTarget();
  if (!target) return;
  if (target.inBoard && kind !== "note") {
    app.notify("A board holds cards only. Select a folder to add a folder or a board.");
    return;
  }
  const label =
    kind === "note" ? (target.inBoard ? "New card" : "New note") : kind === "folder" ? "New folder" : kind === "board" ? "New board" : "New drawing";
  const name = await askText(label, { placeholder: "Name" });
  if (!name) return;
  try {
    const path =
      kind === "note"
        ? await api.createNote(target.dir, name)
        : kind === "folder"
          ? await api.createFolder(target.dir, name)
          : kind === "board"
            ? await api.createBoard(target.dir, name)
            : await api.createDrawing(target.dir, name);
    app.toggleExpanded(target.dir, true);
    await app.refreshTree();
    app.openPath(path, kind === "note" ? "note" : kind === "board" ? "board" : kind === "drawing" ? "drawing" : "folder");
  } catch (e) {
    app.notify(errText(e));
  }
}
