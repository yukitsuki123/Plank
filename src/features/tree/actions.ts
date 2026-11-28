import { api, errText } from "../../lib/api";
import { useApp } from "../../store/app";
import { askText } from "../../store/dialog";

export type CreateKind = "note" | "folder" | "board";

export async function createIn(kind: CreateKind, dir: string, isBoardDir = false) {
  const app = useApp.getState();
  const label = kind === "note" ? (isBoardDir ? "New card" : "New note") : kind === "folder" ? "New folder" : "New board";
  const name = await askText(label, { placeholder: "Name" });
  if (!name) return;
  try {
    const path =
      kind === "note" ? await api.createNote(dir, name) : kind === "folder" ? await api.createFolder(dir, name) : await api.createBoard(dir, name);
    app.toggleExpanded(dir, true);
    await app.refreshTree();
    app.openPath(path, kind === "note" ? "note" : kind === "board" ? "board" : "folder");
  } catch (e) {
    app.notify(errText(e));
  }
}