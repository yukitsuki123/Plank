import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useApp } from "./store/app";
import { useTheme } from "./hooks/useTheme";
import { useGlass } from "./hooks/useGlass";
import { Shell } from "./features/shell/Shell";
import { DialogHost, Toast } from "./features/shell/DialogHost";
import { SettingsWindow } from "./features/settings/SettingsWindow";

const inTauri = "__TAURI_INTERNALS__" in window;

export default function App() {
  const role = inTauri && getCurrentWindow().label === "settings" ? "settings" : "main";
  const init = useApp((s) => s.init);
  const ready = useApp((s) => s.ready);
  const [failed, setFailed] = useState(false);
  useTheme();
  useGlass();

  useEffect(() => {
    if (!inTauri) return;
    init(role).catch(() => setFailed(true));
  }, [init, role]);

  if (!inTauri) {
    return (
      <div className="flex h-full items-center justify-center p-10 text-center text-[14px] text-ink2">
        Plank needs its desktop shell. Run <code className="mx-1 font-mono">bun run tauri dev</code>.
      </div>
    );
  }
  if (failed) return <div className="p-10 text-[14px] text-danger">Plank could not start.</div>;

  return (
    <>
      {role === "settings" ? (ready ? <SettingsWindow /> : null) : <Shell />}
      <DialogHost />
      <Toast />
    </>
  );
}
