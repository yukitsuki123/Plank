import { useCallback, useEffect, useRef, useState } from "react";
import { FilePlus, Maximize2, X } from "lucide-react";
import { api, errText } from "../../lib/api";
import type { ColumnView, Meta } from "../../lib/types";
import { basename, dirname, findNode, progressOf, stem, toLayout, sameNote } from "../../lib/util";
import { useApp } from "../../store/app";
import { ProgressBar } from "../../features/board/ProgressBar";
import { BlockEditor } from "./BlockEditor";
import { SourceEditor } from "./SourceEditor";
import { registerFlush } from "../../store/flush";
import { todayValue } from "../../store/dialog";
import { createSubPage } from "../tree/actions";

type Mode = "block" | "source";
interface Snap { meta: Meta; body: string }

const field =
  "w-full rounded-chip border border-transparent bg-transparent px-1.5 py-1 text-[13px] outline-none transition-colors hover:border-line focus:border-accent focus:bg-paper";

function Prop({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="grid grid-cols-[84px_1fr] items-center gap-2">
      <span className="text-[12.5px] text-ink3">{label}</span>
      {children}
    </label>
  );
}

export function NotePage({ path, compact, onClose, onExpand }: { path: string; compact?: boolean; onClose?: () => void; onExpand?: () => void }) {
  const tick = useApp((s) => s.tick);
  const tree = useApp((s) => s.tree);
  const settings = useApp((s) => s.settings);
  const { notify, pathChanged, refreshTree } = useApp.getState();

  const isCard = findNode(tree, path)?.kind === "card";

  const [ready, setReady] = useState(false);
  const [mode, setMode] = useState<Mode>(settings.default_mode);
  const [meta, setMeta] = useState<Meta>({});
  const [initial, setInitial] = useState("");
  const [bodyLive, setBodyLive] = useState("");
  const [rev, setRev] = useState(0);
  const [cols, setCols] = useState<ColumnView[]>([]);
  const [saving, setSaving] = useState(false);

  const latest = useRef<Snap>({ meta: {}, body: "" });
  const lastSaved = useRef<Snap | null>(null);
  const dirty = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const flushRef = useRef<() => Promise<void>>(async () => {});

  const apply = useCallback((n: Snap) => {
    latest.current = n;
    lastSaved.current = n;
    dirty.current = false;
    setMeta(n.meta);
    setInitial(n.body);
    setBodyLive(n.body);
    setRev((r) => r + 1);
    setReady(true);
  }, []);

  /* load + flush on leave */
  useEffect(() => {
    let alive = true;
    setReady(false);

    const flush = async () => {
      window.clearTimeout(timer.current);
      if (!dirty.current) return;
      const snap = latest.current;
      dirty.current = false;
      lastSaved.current = snap;
            // only show "Saving…" if the write is slow
      const slow = window.setTimeout(() => { if (alive) setSaving(true); }, 700);
      try {
        await api.writeNote(path, snap.meta, snap.body);
      } catch (e) {
        dirty.current = true;
        notify(errText(e));
      } finally {
        window.clearTimeout(slow);
        if (alive) setSaving(false);
      }
    };
    flushRef.current = flush;

    api.readNote(path).then(
      (n) => { if (alive) apply(n); },
      (e) => notify(errText(e)),
    );
    return () => {
      alive = false;
      void flush();
    };
  }, [path, apply, notify]);
  useEffect(() => registerFlush(() => flushRef.current()), []);
  /* pick up outside edits when we have no unsaved work */
  useEffect(() => {
    if (!ready || dirty.current) return;
    api.readNote(path).then((n) => {
      if (!dirty.current && !sameNote(n, lastSaved.current)) apply(n)
    }, () => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick]);

  /* board columns for the stage picker */
  useEffect(() => {
    if (!isCard) return;
    api.loadBoard(dirname(path)).then((b) => setCols(b.columns), () => {});
  }, [isCard, path, tick]);

  const touch = () => {
    dirty.current = true;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flushRef.current(), 500);
  };
  const editBody = (body: string) => {
    latest.current = { ...latest.current, body };
    setBodyLive(body);
    touch();
  };
  const editMeta = (key: string, value: unknown) => {
    const next = { ...latest.current.meta };
    if (value === undefined || value === "" || (Array.isArray(value) && value.length === 0)) delete next[key];
    else next[key] = value;
    latest.current = { ...latest.current, meta: next };
    setMeta(next);
    touch();
  };

  const switchMode = useCallback((m: Mode) => {
    setInitial(latest.current.body);
    setRev((r) => r + 1);
    setMode(m);
  }, []);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "/") {
        e.preventDefault();
        switchMode(mode === "block" ? "source" : "block");
      }
    };
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
  }, [mode, switchMode]);

  const rename = async (value: string) => {
    const v = value.trim();
    if (!v || v === stem(basename(path))) return;
    await flushRef.current();
    try {
      const oldSub = await api.subpageFolder(path);
      const next = await api.renameEntry(path, v);
      pathChanged(path, next);
      if (oldSub) {
        const newSub = await api.subpageFolder(next);
        if (newSub) pathChanged(oldSub, newSub);
      }
      await refreshTree();
    } catch (e) {
      notify(errText(e));
    }
  };

  const moveToStage = async (stage: string) => {
    await flushRef.current();
    try {
      const dir = dirname(path);
      const file = basename(path);
      const board = await api.loadBoard(dir);
      const layout = toLayout(board).map((c) => ({ ...c, cards: c.cards.filter((f) => f !== file) }));
      const target = layout.find((c) => c.name === stage);
      if (!target) return;
      target.cards.push(file);
      await api.saveBoardLayout(dir, layout);
      apply(await api.readNote(path));
    } catch (e) {
      notify(errText(e));
    }
  };

  const stage = cols.find((c) => c.cards.some((k) => k.file === basename(path)))?.name ?? "";
  const prog = progressOf(bodyLive);
  const pad = compact ? "px-6" : "px-10";
  const tags = Array.isArray(meta.tags) ? (meta.tags as unknown[]).map(String) : [];

  return (
    <div className="flex h-full min-h-0 flex-col bg-surface">
      <div className={`flex h-11 shrink-0 items-center justify-between gap-2 border-b border-line ${compact ? "px-4" : "px-6"}`}>
        <div className="flex items-center gap-2 text-[12.5px] text-ink3">
          {compact && (
            <>
              <button onClick={onClose} title="Close (Esc)" className="flex size-7 items-center justify-center rounded-chip hover:bg-sunk hover:text-ink"><X size={15} /></button>
              <button onClick={onExpand} title="Open as full page" className="flex size-7 items-center justify-center rounded-chip hover:bg-sunk hover:text-ink"><Maximize2 size={14} /></button>
            </>
          )}
          <span aria-live="polite" className={`min-w-16 transition-opacity duration-150 ${saving ? "opacity-100" : "opacity-0"}`}>Saving…</span>
          {!isCard && (
            <button
              onClick={() => void createSubPage(path)}
              title="New sub-page"
              className="flex items-center gap-1 rounded-chip px-1.5 py-1 text-ink3 transition-colors hover:bg-sunk hover:text-ink"
            >
              <FilePlus size={14} /> <span className="text-[12px]">Sub-page</span>
            </button>
          )}
        </div>
        <div role="tablist" aria-label="Editor mode" className="flex rounded-input border border-line p-0.5 text-[12.5px]">
          {(["block", "source"] as const).map((m) => (
            <button
              key={m}
              role="tab"
              aria-selected={mode === m}
              onClick={() => mode !== m && switchMode(m)}
              title="Ctrl/Cmd+/"
              className={`rounded-chip px-2.5 py-0.5 transition-colors ${mode === m ? "bg-ink text-paper" : "text-ink2 hover:text-ink"}`}
            >
              {m === "block" ? "Blocks" : "Markdown"}
            </button>
          ))}
        </div>
      </div>

      <div className="scroll min-h-0 flex-1">
        {ready && (
          <div className={`mx-auto w-full ${compact ? "max-w-none" : "max-w-195"} ${pad} pb-10 pt-7`}>
            <input
              key={path}
              defaultValue={stem(basename(path))}
              onBlur={(e) => void rename(e.currentTarget.value)}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
              spellCheck={false}
              aria-label="Title"
              className="w-full bg-transparent text-[28px] font-[650] leading-tight tracking-[-0.02em] outline-none"
            />

            {isCard && (
              <div className="mt-4 grid gap-0.5 border-y border-line py-3">
                <Prop label="Stage">
                  <select value={stage} onChange={(e) => void moveToStage(e.target.value)} className={`${field} cursor-default`}>
                    {cols.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
                  </select>
                </Prop>
                <Prop label="Value">
                  <input
                    inputMode="decimal"
                    placeholder="Empty"
                    defaultValue={typeof meta.value === "number" ? String(meta.value) : ""}
                    onBlur={(e) => {
                      const n = Number(e.currentTarget.value.replace(/[$,\s]/g, ""));
                      editMeta("value", e.currentTarget.value.trim() === "" || Number.isNaN(n) ? undefined : n);
                    }}
                    className={field}
                  />
                </Prop>
                <Prop label="Due">
                  <div className="flex items-center gap-1.5">
                    <input
                      type="date"
                      value={typeof meta.due === "string" ? meta.due : ""}
                      onChange={(e) => {
                        const date = e.target.value;
                        editMeta("due", date);
                        if (!date) editMeta("due_time", "");
                      }}
                      className={field}
                    />
                    <input
                      type="time"
                      aria-label="Due time"
                      value={typeof meta.due_time === "string" ? meta.due_time : ""}
                      onChange={(e) => {
                        const time = e.target.value;
                        if (time && typeof meta.due !== "string") editMeta("due", todayValue());
                        editMeta("due_time", time);
                      }}
                      className={`${field} max-w-30`}
                    />
                  </div>
                </Prop>
                <Prop label="Owner">
                  <input placeholder="Empty" value={typeof meta.owner === "string" ? meta.owner : ""} onChange={(e) => editMeta("owner", e.target.value)} className={field} />
                </Prop>
                <Prop label="Tags">
                  <input
                    placeholder="Comma separated"
                    defaultValue={tags.join(", ")}
                    onBlur={(e) => editMeta("tags", e.currentTarget.value.split(",").map((t) => t.trim()).filter(Boolean))}
                    className={field}
                  />
                </Prop>
                {prog.total > 0 && (
                  <div data-hue="blue" className="mt-2 grid grid-cols-[84px_1fr] items-center gap-2">
                    <span className="text-[12.5px] text-ink3">Progress</span>
                    <div className="flex items-center gap-3 px-1.5">
                      <ProgressBar segments={prog.segments} total={prog.total} done={prog.done} />
                      <span className="shrink-0 text-[12px] text-ink2 [font-variant-numeric:tabular-nums]">{prog.done} of {prog.total}</span>
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="mt-5" style={mode === "source" ? { height: "max(60vh, 420px)" } : undefined}>
              {mode === "block" ? (
                <BlockEditor key={`b${rev}`} value={initial} onChange={editBody} />              ) : (
                <SourceEditor key={`s${rev}`} value={initial} onChange={editBody} />
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
