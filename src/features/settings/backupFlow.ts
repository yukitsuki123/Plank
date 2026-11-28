import { open, save } from "@tauri-apps/plugin-dialog";
import { api, errText } from "../../lib/api";
import { useApp } from "../../store/app";
import { askChoice } from "../../store/dialog";

const say = (t: string) => useApp.getState().notify(t);

export async function exportFlow() {
  try {
    const day = new Date().toISOString().slice(0, 10);
    const dest = await save({
      defaultPath: `plank-backup-${day}.zip`,
      filters: [{ name: "Plank backup", extensions: ["zip"] }],
    });
    if (!dest) return;
    const n = await api.exportBackup(dest);
    say(`Backup saved. ${n} files.`);
  } catch (e) {
    say(errText(e));
  }
}

export async function snapshotFlow() {
  try {
    await api.snapshotNow();
    say("Snapshot saved in .kanban/snapshots inside your vault.");
  } catch (e) {
    say(errText(e));
  }
}

export async function importFlow() {
  try {
    const zip = await open({
      multiple: false,
      title: "Choose a Plank backup",
      filters: [{ name: "Plank backup", extensions: ["zip"] }],
    });
    if (typeof zip !== "string") return;

    const hasVault = !!useApp.getState().settings.last_vault;
    let mode: string | null = "new";
    if (hasVault) {
      mode = await askChoice(
        "Import this backup",
        "Merge adds the files to your open vault. If a file already exists, both are kept. A snapshot is saved first.",
        [
          { id: "merge", label: "Merge into this vault", variant: "plain" },
          { id: "new", label: "Open as a new vault", variant: "primary" },
        ],
      );
      if (!mode) return;
    }

    if (mode === "merge") {
      const n = await api.importBackup(zip, null, true);
      say(`Merged ${n} files.`);
      return;
    }
    const dir = await open({ directory: true, multiple: false, title: "Choose an empty folder for the imported vault" });
    if (typeof dir !== "string") return;
    const n = await api.importBackup(zip, dir, false);
    say(`Imported ${n} files.`);
    await useApp.getState().patchSettings({ last_vault: dir });
  } catch (e) {
    say(errText(e));
  }
}
