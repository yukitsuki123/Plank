import { useState, type DragEvent } from "react";
import * as Ctx from "@radix-ui/react-context-menu";
import { ChevronRight, FileText, Folder, FolderOpen, Pencil, SquareKanban, Trash2, FilePlus, FolderPlus, PenTool } from "lucide-react";
import { api, errText } from "../../lib/api";
import type { NodeKind, TreeNode } from "../../lib/types";
import { nodeContainer } from "../../lib/util";
import { useApp } from "../../store/app";
import { askConfirm } from "../../store/dialog";
import { flushAll } from "../../store/flush";
import { menuContent, menuDanger, menuItem, menuSep } from "../shell/menu";
import { createIn, createSubPage } from "./actions";

const DRAG = "application/x-plank-path";

async function removeNode(node: TreeNode) {
  const app = useApp.getState();
  const what =
    node.kind === "folder" || node.kind === "board"
      ? `“${node.name}” and everything inside it`
      : node.kind === "note" && node.children.length > 0
        ? `“${node.name}” and its sub-pages`
        : `“${node.name}”`;
  const ok = await askConfirm(
    `Move ${what} to the trash?`,
    "It is moved to .kanban/trash inside your vault. Nothing is erased, and you can copy it back from there.",
    "Move to trash",
  );
  if (!ok) return;
  try {
    await flushAll();
    await api.deleteEntry(node.path);
    await app.refreshTree();
  } catch (e) {
    app.notify(errText(e));
  }
}

async function moveTo(path: string, dir: string) {
  const app = useApp.getState();
  try {
    await flushAll(); // save open edits before the file changes place
    const oldSub = await api.subpageFolder(path);
    const next = await api.moveEntry(path, dir);
    if (next !== path) {
      app.pathChanged(path, next);
      if (oldSub) {
        const newSub = await api.subpageFolder(next);
        if (newSub) app.pathChanged(oldSub, newSub);
      }
    }
    app.toggleExpanded(dir, true);
    await app.refreshTree();
  } catch (e) {
    app.notify(errText(e)); // the backend enforces the rules and says why
    await app.refreshTree();
  }
}

function Icon({ kind, open }: { kind: NodeKind; open: boolean }) {
  const cls = "shrink-0 text-ink3";
  if (kind === "board") return <SquareKanban size={15} className="shrink-0 text-accent" />;
  if (kind === "folder") return open ? <FolderOpen size={15} className={cls} /> : <Folder size={15} className={cls} />;
  if (kind === "drawing") return <PenTool size={15} className={cls} />;
  return <FileText size={15} className={cls} />;
}

function Row({ node, depth, parent }: { node: TreeNode; depth: number; parent: string }) {
  const { view, expanded, toggleExpanded, openPath, pathChanged, refreshTree, notify } = useApp();
  const [renaming, setRenaming] = useState(false);
  const [over, setOver] = useState(false);
  const container = nodeContainer(node);
  const isDir = container !== null;
  const open = expanded.has(node.path);
  const selected = view.type !== "none" && view.path === node.path;

  const commitRename = async (value: string) => {
    setRenaming(false);
    const v = value.trim();
    if (!v || v === node.name) return;
    try {
      await flushAll();
      const oldSub = node.kind === "note" ? await api.subpageFolder(node.path) : null;
      const next = await api.renameEntry(node.path, v);
      pathChanged(node.path, next);
      if (oldSub) {
        const newSub = await api.subpageFolder(next);
        if (newSub) pathChanged(oldSub, newSub);
      }
      await refreshTree();
    } catch (e) {
      notify(errText(e));
    }
  };

  // Dropping on a folder or board moves into it. Dropping on a file moves next to it (same folder).
  const onDrop = (e: DragEvent) => {
    setOver(false);
    const from = e.dataTransfer.getData(DRAG);
    if (!from) return;
    e.preventDefault();
    e.stopPropagation();
    void moveTo(from, container ?? parent);
  };

  return (
    <li>
      <Ctx.Root>
        <Ctx.Trigger asChild>
          <div
            role="treeitem"
            aria-selected={selected}
            aria-expanded={isDir ? open : undefined}
            draggable={!renaming}
            onDragStart={(e) => {
              e.dataTransfer.setData(DRAG, node.path);
              e.dataTransfer.effectAllowed = "move";
            }}
            onDragOver={(e) => {
              if (!e.dataTransfer.types.includes(DRAG)) return;
              e.preventDefault();
              e.stopPropagation();
              if (isDir) setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={onDrop}
            onClick={() => openPath(node.path, node.kind)}
            style={{ paddingLeft: 8 + depth * 14 }}
            className={`group mx-1.5 flex h-7 items-center gap-1.5 rounded-chip pr-2 text-[13.5px] ${
              selected ? "bg-surface font-medium shadow-[inset_0_0_0_1px_var(--line)]" : "hover:bg-sunk"
            } ${over ? "bg-sunk shadow-[inset_0_0_0_1.5px_var(--accent)]" : ""} ${node.kind === "card" ? "text-ink2" : ""}`}
          >
            <span className="flex w-4 shrink-0 justify-center">
              {isDir && node.children.length > 0 && (
                <button
                  type="button"
                  aria-label={open ? "Collapse" : "Expand"}
                  draggable={false}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleExpanded(node.path);
                  }}
                  className="flex size-4 items-center justify-center rounded-chip text-ink3 hover:bg-black/5 hover:text-ink dark:hover:bg-white/10"
                >
                  <ChevronRight size={13} className={`transition-transform duration-150 ${open ? "rotate-90" : ""}`} />
                </button>
              )}
            </span>
            <Icon kind={node.kind} open={open} />
            {renaming ? (
              <input
                autoFocus
                defaultValue={node.name}
                onFocus={(e) => e.currentTarget.select()}
                onClick={(e) => e.stopPropagation()}
                onBlur={(e) => void commitRename(e.currentTarget.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                  if (e.key === "Escape") {
                    e.currentTarget.value = node.name;
                    e.currentTarget.blur();
                  }
                }}
                className="min-w-0 flex-1 rounded-chip border border-accent bg-paper px-1 text-[13.5px] outline-none"
              />
            ) : (
              <span className="truncate">{node.name}</span>
            )}
          </div>
        </Ctx.Trigger>
        <Ctx.Portal>
          <Ctx.Content className={menuContent}>
            {(node.kind === "folder" || node.kind === "board") && (
              <>
                <Ctx.Item className={menuItem} onSelect={() => void createIn("note", node.path, node.kind === "board")}>
                  <FilePlus size={14} /> {node.kind === "board" ? "New card" : "New note"}
                </Ctx.Item>
                {node.kind === "folder" && (
                  <>
                    <Ctx.Item className={menuItem} onSelect={() => void createIn("folder", node.path, false)}>
                      <FolderPlus size={14} /> New folder
                    </Ctx.Item>
                    <Ctx.Item className={menuItem} onSelect={() => void createIn("drawing", node.path, false)}>
                      <PenTool size={14} /> New drawing
                    </Ctx.Item>
                    <Ctx.Item className={menuItem} onSelect={() => void createIn("board", node.path, false)}>
                      <SquareKanban size={14} /> New board
                    </Ctx.Item>
                  </>
                )}
                <Ctx.Separator className={menuSep} />
              </>
            )}
            {node.kind === "note" && (
              <>
                <Ctx.Item className={menuItem} onSelect={() => void createSubPage(node.path, "note")}>
                  <FilePlus size={14} /> New sub-page
                </Ctx.Item>
                <Ctx.Item className={menuItem} onSelect={() => void createSubPage(node.path, "folder")}>
                  <FolderPlus size={14} /> New folder
                </Ctx.Item>
                <Ctx.Item className={menuItem} onSelect={() => void createSubPage(node.path, "drawing")}>
                  <PenTool size={14} /> New drawing
                </Ctx.Item>
                <Ctx.Item className={menuItem} onSelect={() => void createSubPage(node.path, "board")}>
                  <SquareKanban size={14} /> New board
                </Ctx.Item>
                <Ctx.Separator className={menuSep} />
              </>
            )}
            <Ctx.Item className={menuItem} onSelect={() => setRenaming(true)}>
              <Pencil size={14} /> Rename
            </Ctx.Item>
            <Ctx.Item className={`${menuItem} ${menuDanger}`} onSelect={() => void removeNode(node)}>
              <Trash2 size={14} /> Move to trash
            </Ctx.Item>
          </Ctx.Content>
        </Ctx.Portal>
      </Ctx.Root>
      {isDir && open && node.children.length > 0 && (
        <ul role="group">
          {node.children.map((c) => (
            <Row key={c.path} node={c} depth={depth + 1} parent={container ?? node.path} />
          ))}
        </ul>
      )}
    </li>
  );
}

export function FileTree() {
  const { tree, vault } = useApp();
  if (!vault) return null;
  return (
    <Ctx.Root>
      <Ctx.Trigger asChild>
        <ul
          role="tree"
          className="scroll min-h-0 flex-1 pb-6"
          onClick={(e) => {
            const el = e.target as HTMLElement;
            if (el === e.currentTarget || el.dataset.empty === "1") useApp.setState({ view: { type: "none" }, peek: null });
          }}
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes(DRAG)) e.preventDefault();
          }}
          onDrop={(e) => {
            const from = e.dataTransfer.getData(DRAG);
            if (from) {
              e.preventDefault();
              void moveTo(from, vault);
            }
          }}
        >
          {tree.map((n) => (
            <Row key={n.path} node={n} depth={0} parent={vault} />
          ))}
          {tree.length === 0 && (
            <li data-empty="1" className="px-4 py-3 text-[13px] leading-relaxed text-ink3">
              Empty vault. Right-click here or use the buttons above to add a note, folder, board, or drawing.
            </li>
          )}
        </ul>
      </Ctx.Trigger>
      <Ctx.Portal>
        <Ctx.Content className={menuContent}>
          <Ctx.Item className={menuItem} onSelect={() => void createIn("note", vault, false)}>
            <FilePlus size={14} /> New note
          </Ctx.Item>
          <Ctx.Item className={menuItem} onSelect={() => void createIn("folder", vault, false)}>
            <FolderPlus size={14} /> New folder
          </Ctx.Item>
          <Ctx.Item className={menuItem} onSelect={() => void createIn("board", vault, false)}>
            <SquareKanban size={14} /> New board
          </Ctx.Item>
          <Ctx.Item className={menuItem} onSelect={() => void createIn("drawing", vault, false)}>
            <PenTool size={14} /> New drawing
          </Ctx.Item>
        </Ctx.Content>
      </Ctx.Portal>
    </Ctx.Root>
  );
}
