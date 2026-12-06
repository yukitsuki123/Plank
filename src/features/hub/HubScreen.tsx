import { FileText, FilePlus, Folder, FolderPlus, PenTool, SquareKanban } from "lucide-react";
import { basename, findNode } from "../../lib/util";
import type { TreeNode } from "../../lib/types";
import { useApp } from "../../store/app";
import { createIn } from "../tree/actions";

function subtitle(n: TreeNode): string {
  const c = n.children.length;
  if (n.kind === "board") return `${c} ${c === 1 ? "card" : "cards"}`;
  if (n.kind === "folder") return `${c} ${c === 1 ? "item" : "items"}`;
  if (n.kind === "note" && c > 0) return `${c} ${c === 1 ? "sub-page" : "sub-pages"}`;
  return n.kind === "drawing" ? "Drawing" : "Note";
}

function Tile({ node }: { node: TreeNode }) {
  const openPath = useApp((s) => s.openPath);
  const toggleExpanded = useApp((s) => s.toggleExpanded);
  const Icon = node.kind === "board" ? SquareKanban : node.kind === "folder" ? Folder : node.kind === "drawing" ? PenTool : FileText;
  return (
    <button
      onClick={() => {
        if (node.kind === "folder") toggleExpanded(node.path, true);
        openPath(node.path, node.kind);
      }}
      className="group flex min-h-[96px] flex-col justify-between rounded-card border border-line bg-surface p-4 text-left transition-colors hover:border-line2"
    >
      <Icon size={18} className={node.kind === "board" ? "text-accent" : "text-ink3"} />
      <span>
        <span className="block truncate text-[14.5px] font-medium">{node.name}</span>
        <span className="mt-0.5 block text-[12.5px] text-ink3">{subtitle(node)}</span>
      </span>
    </button>
  );
}

/** What you see when you open a folder, or the vault itself. */
export function HubScreen({ path }: { path: string }) {
  const tree = useApp((s) => s.tree);
  const vault = useApp((s) => s.vault);
  if (!vault) return null;

  const isRoot = path === vault;
  const node = isRoot ? null : findNode(tree, path);
  const items = isRoot ? tree : (node?.children ?? []);
  const title = isRoot ? basename(vault) : (node?.name ?? "");
  const groups = items.filter((n) => n.kind === "folder" || n.kind === "board");
  const notes = items.filter((n) => n.kind === "note" || n.kind === "card" || n.kind === "drawing");

  const btn = "flex items-center gap-1.5 rounded-input border border-line2 bg-surface px-2.5 py-1.5 text-[13px] font-medium transition-colors hover:bg-sunk";
  const grid = "grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-3";

  return (
    <div className="scroll h-full px-8 py-7">
      <div className="mx-auto max-w-[980px]">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <h1 className="truncate text-[28px] font-[650] leading-tight tracking-[-0.02em]">{title}</h1>
            <p className="mt-1 text-[13px] text-ink3">
              {items.length} {items.length === 1 ? "item" : "items"}
            </p>
          </div>
          <div className="flex gap-2">
            <button className={btn} onClick={() => void createIn("note", path, false)}><FilePlus size={14} /> Note</button>
            <button className={btn} onClick={() => void createIn("drawing", path, false)}><PenTool size={14} /> Drawing</button>
            <button className={btn} onClick={() => void createIn("folder", path, false)}><FolderPlus size={14} /> Folder</button>
            <button className={btn} onClick={() => void createIn("board", path, false)}><SquareKanban size={14} /> Board</button>
          </div>
        </div>

        {items.length === 0 && (
          <p className="mt-10 max-w-[380px] text-[15px] leading-relaxed text-ink2">
            Nothing here yet. Add a note, a folder or a board. New items from the sidebar also land here while this folder is open.
          </p>
        )}

        {groups.length > 0 && (
          <section className="mt-8">
            <h2 className="mb-3 text-[12.5px] font-medium text-ink3">Folders and boards</h2>
            <div className={grid}>{groups.map((n) => <Tile key={n.path} node={n} />)}</div>
          </section>
        )}
        {notes.length > 0 && (
          <section className="mt-8">
            <h2 className="mb-3 text-[12.5px] font-medium text-ink3">Notes and drawings</h2>
            <div className={grid}>{notes.map((n) => <Tile key={n.path} node={n} />)}</div>
          </section>
        )}
      </div>
    </div>
  );
}
