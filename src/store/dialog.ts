import { create } from "zustand";

export interface DialogButton { id: string; label: string; variant?: "primary" | "danger" | "plain" }
export interface DialogField {
  key: string;
  label?: string;
  type?: string;
  placeholder?: string;
  initial?: string;
  min?: string;
  max?: string;
  step?: string;
}
export interface DialogCfg {
  title: string;
  body?: string;
  input?: { placeholder?: string; initial?: string };
  fields?: DialogField[];
  buttons: DialogButton[];
}
export interface DialogResult { id: string; value: string; values: Record<string, string> }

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

export async function askFields(
  title: string,
  fields: DialogField[],
  opts: { body?: string; confirm?: string } = {},
): Promise<Record<string, string> | null> {
  const r = await openDialog({
    title,
    body: opts.body,
    fields,
    buttons: [
      { id: "cancel", label: "Cancel", variant: "plain" },
      { id: "ok", label: opts.confirm ?? "Insert", variant: "primary" },
    ],
  });
  return r?.id === "ok" ? r.values : null;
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

export type DateTimeKind = "date" | "time" | "datetime";

const pad = (n: number) => String(n).padStart(2, "0");
export const todayValue = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
export const nowValue = () => {
  const d = new Date();
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
export const nowDateTimeValue = () => `${todayValue()}T${nowValue()}`;

export async function askDateTime(kind: DateTimeKind, initial?: string): Promise<string | null> {
  const fallback = kind === "date" ? todayValue() : kind === "time" ? nowValue() : nowDateTimeValue();
  const title = kind === "date" ? "Pick a date" : kind === "time" ? "Pick a time" : "Pick a date and time";
  const label = kind === "date" ? "Date" : kind === "time" ? "Time" : "Date and time";
  const r = await askFields(title, [
    {
      key: "value",
      label,
      type: kind === "date" ? "date" : kind === "time" ? "time" : "datetime-local",
      initial: initial || fallback,
    },
  ]);
  return r?.value || null;
}

export async function askLink(initialText = ""): Promise<{ text: string; url: string } | null> {
  const r = await askFields("Insert link", [
    { key: "text", label: "Text", placeholder: "Link text", initial: initialText },
    { key: "url", label: "URL", type: "url", placeholder: "https://example.com" },
  ]);
  if (!r) return null;
  const raw = r.url.trim();
  if (!raw) return null;
  const url = /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`;
  return { text: r.text.trim() || raw, url };
}
