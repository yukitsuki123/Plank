import { create } from "zustand";

export interface DialogButton { id: string; label: string; variant?: "primary" | "danger" | "plain" }
export interface DialogCfg {
  title: string;
  body?: string;
  input?: { placeholder?: string; initial?: string };
  buttons: DialogButton[];
}
export interface DialogResult { id: string; value: string }

interface DialogState { cfg: DialogCfg | null; resolve: ((r: DialogResult | null) => void) | null }
export const useDialog = create<DialogState>(() => ({ cfg: null, resolve: null }));

export function openDialog(cfg: DialogCfg): Promise<DialogResult | null> {
  return new Promise((resolve) => {
    useDialog.getState().resolve?.(null); // never leave an older prompt hanging
    useDialog.setState({ cfg, resolve });
  });
}

export function closeDialog(result: DialogResult | null) {
  const { resolve } = useDialog.getState();
  useDialog.setState({ cfg: null, resolve: null });
  resolve?.(result);
}

export async function askText(
  title: string,
  opts: { initial?: string; placeholder?: string; confirm?: string; body?: string } = {},
): Promise<string | null> {
  const r = await openDialog({
    title,
    body: opts.body,
    input: { initial: opts.initial, placeholder: opts.placeholder },
    buttons: [
      { id: "cancel", label: "Cancel", variant: "plain" },
      { id: "ok", label: opts.confirm ?? "Create", variant: "primary" },
    ],
  });
  const v = r?.id === "ok" ? r.value.trim() : "";
  return v || null;
}

export async function askConfirm(title: string, body: string, confirm = "Delete"): Promise<boolean> {
  const r = await openDialog({
    title,
    body,
    buttons: [
      { id: "cancel", label: "Cancel", variant: "plain" },
      { id: "ok", label: confirm, variant: "danger" },
    ],
  });
  return r?.id === "ok";
}

export async function askChoice(title: string, body: string, choices: DialogButton[]): Promise<string | null> {
  const r = await openDialog({ title, body, buttons: [{ id: "cancel", label: "Cancel", variant: "plain" }, ...choices] });
  return r && r.id !== "cancel" ? r.id : null;
}
