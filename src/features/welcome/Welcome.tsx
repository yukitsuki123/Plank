import { open } from "@tauri-apps/plugin-dialog";
import { FolderOpen, ArchiveRestore } from "lucide-react";
import { useApp } from "../../store/app";
import { importFlow } from "../../features/settings/backupFlow";

export function Welcome() {
  const { openVault, settings } = useApp();

  const pick = async () => {
    const dir = await open({ directory: true, multiple: false, title: "Choose or create a vault folder" });
    if (typeof dir === "string") await openVault(dir);
  };

  return (
    <div className="flex h-full items-center px-[10vw]">
      <div className="max-w-[460px]">
        <h1 className="text-[34px] font-[650] leading-[1.1] tracking-[-0.02em]">Boards and notes, kept as plain markdown.</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-ink2">
          Pick a folder. Every note and every card becomes a <span className="font-mono text-[13px]">.md</span> file you own.
        </p>
        <div className="mt-7 flex flex-wrap gap-2.5">
          <button onClick={pick} className="flex items-center gap-2 rounded-input bg-ink px-4 py-2 text-[13.5px] font-medium text-paper hover:opacity-90">
            <FolderOpen size={15} /> Open folder
          </button>
          <button onClick={() => importFlow()} className="flex items-center gap-2 rounded-input border border-line2 px-4 py-2 text-[13.5px] font-medium hover:bg-sunk">
            <ArchiveRestore size={15} /> Import backup
          </button>
        </div>
        {settings.last_vault && (
          <button onClick={() => openVault(settings.last_vault!)} className="mt-5 block text-left text-[13px] text-ink2 hover:text-ink">
            Reopen <span className="font-mono text-[12px]">{settings.last_vault}</span>
          </button>
        )}
      </div>
    </div>
  );
}
