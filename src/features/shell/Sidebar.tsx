import { open } from "@tauri-apps/plugin-dialog";
import { FilePlus, FolderPlus, Settings, SquareKanban, ArrowLeftRight, PanelLeftClose,PenTool } from "lucide-react";
import { api } from "../../lib/api";
import { basename } from "../../lib/util";
import { useApp } from "../../store/app";

import { FileTree } from "../tree/FileTree";
import { createIn, createTarget } from "../tree/actions";


const iconBtn = "flex size-7 items-center justify-center rounded-chip text-ink2 transition-colors hover:bg-sunk hover:text-ink";

export function Sidebar({ onCollapse }: { onCollapse: () => void }) {
  const { vault, openVault } = useApp();
  if (!vault) return null;
  const target = createTarget();
  const inBoard = target?.inBoard ?? false;
  const where = target ? basename(target.dir) : "";
  const switchVault = async () => {
    const dir = await open({ directory: true, multiple: false, title: "Open another vault" });
    if (typeof dir === "string") await openVault(dir);
  };

  return (
    <div className="flex h-full min-w-50 flex-col">      
    <div className="flex h-12 shrink-0 items-center justify-between gap-1 px-3">
        <button onClick={switchVault} title={vault} className="flex min-w-0 items-center gap-1.5 rounded-chip px-1.5 py-1 text-[14px] font-[650] hover:bg-sunk">
          <span className="truncate">{basename(vault)}</span>
          <ArrowLeftRight size={12} className="shrink-0 text-ink3" />
        </button>
        <button onClick={onCollapse} title="Hide sidebar (Ctrl/Cmd+B)" className={iconBtn}>
          <PanelLeftClose size={15} />
        </button>
      </div>

      <div className="flex items-center gap-0.5 px-3 pb-2">
        <button title={inBoard ? `New card in ${where}` : `New note in ${where}`} className={iconBtn} onClick={() => void createIn("note")}><FilePlus size={15} /></button>
        <button title={inBoard ? "Boards hold cards only" : `New folder in ${where}`} disabled={inBoard} className={`${iconBtn} disabled:pointer-events-none disabled:opacity-35`} onClick={() => void createIn("folder")}><FolderPlus size={15} /></button>
        <button title={inBoard ? "Boards hold cards only" : `New board in ${where}`} disabled={inBoard} className={`${iconBtn} disabled:pointer-events-none disabled:opacity-35`} onClick={() => void createIn("board")}><SquareKanban size={15} /></button>
                <button
          title={inBoard ? "Boards hold cards only" : `New drawing in ${where}`}
          disabled={inBoard}
          className={`${iconBtn} disabled:pointer-events-none disabled:opacity-35`}
          onClick={() => void createIn("drawing")}
        ><PenTool size={15} /></button>
        <span className="ml-auto min-w-0 truncate pl-2 text-[12px] text-ink3" title={target?.dir}>in {where}</span>
      </div>

      <FileTree />

      <div className="flex shrink-0 items-center justify-between border-t border-line px-3 py-2">
        <button onClick={() => void api.openSettings()} className="flex items-center gap-2 rounded-chip px-1.5 py-1 text-[13px] text-ink2 hover:bg-sunk hover:text-ink">
          <Settings size={15} /> Settings
        </button>
      </div>
    </div>
  );
}
