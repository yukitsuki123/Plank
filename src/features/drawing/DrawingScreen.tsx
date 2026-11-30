import "./excalidrawAssets";
import "@excalidraw/excalidraw/index.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CaptureUpdateAction, Excalidraw, serializeAsJSON, THEME } from "@excalidraw/excalidraw";
import type { BinaryFiles, ExcalidrawImperativeAPI, ExcalidrawInitialDataState } from "@excalidraw/excalidraw/types";
import { api, errText } from "../../lib/api";
import { basename } from "../../lib/util";
import { useApp } from "../../store/app";
import { registerFlush } from "../../store/flush";

type Sig = string;

function parse(text: string): { data: ExcalidrawInitialDataState; sig: Sig } | null {
  try {
    const v = JSON.parse(text);
    const elements = Array.isArray(v.elements) ? v.elements : [];
    const files = v.files && typeof v.files === "object" ? v.files : {};
    const bg: string = v.appState?.viewBackgroundColor || "#ffffff";
    return {
      data: { elements, files, appState: { viewBackgroundColor: bg } },
      sig: signature(elements, files, bg),
    };
  } catch {
    return null;
  }
}

// Saves only when the drawing really changed, not on pan, zoom or selection.
function signature(elements: readonly { id: string; version: number }[], files: BinaryFiles, bg: string): Sig {
  const parts = elements.map((e) => `${e.id}:${e.version}`);
  // Object.keys alone misses an image that is replaced under the same id.
  const fileParts = Object.values(files)
    .map((f) => `${f.id}:${f.mimeType}:${f.lastRetrieved ?? 0}:${f.dataURL?.length ?? 0}`)
    .sort();
  return [...parts, ...fileParts].join(",") + "|" + bg;
}

function useIsDark(): boolean {
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === "dark");
  useEffect(() => {
    const el = document.documentElement;
    const obs = new MutationObserver(() => setDark(el.dataset.theme === "dark"));
    obs.observe(el, { attributes: true, attributeFilter: ["data-theme"] });
    return () => obs.disconnect();
  }, []);
  return dark;
}

export default function DrawingScreen({ path }: { path: string }) {
  const tick = useApp((s) => s.tick);
  const notify = useApp((s) => s.notify);
  const dark = useIsDark();

  const [initial, setInitial] = useState<ExcalidrawInitialDataState | null>(null);
  const [rev, setRev] = useState(0);

  const lastText = useRef("");
  const sig = useRef<Sig>("");
  const pending = useRef<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const flushRef = useRef<() => Promise<void>>(async () => {});
  const excalidraw = useRef<ExcalidrawImperativeAPI | null>(null);

  const uiOptions = useMemo(
    () => ({ canvasActions: { loadScene: false, saveToActiveFile: false, toggleTheme: false } }),
    [],
  );
  const topRight = useCallback(() => null, []);
  const captureApi = useCallback((api: ExcalidrawImperativeAPI) => {
    excalidraw.current = api;
  }, []);

  const apply = useCallback((text: string) => {
    const p = parse(text);
    if (!p) return false;
    lastText.current = text;
    sig.current = p.sig;
    pending.current = null;
    setInitial(p.data);
    setRev((r) => r + 1);
    return true;
  }, []);

  /* load, and save pending work when leaving */
  useEffect(() => {
    let alive = true;
    setInitial(null);
    const flush = async () => {
      window.clearTimeout(timer.current);
      const text = pending.current;
      if (text === null) return;
      pending.current = null;
      try {
        await api.writeDrawing(path, text);
        lastText.current = text;
      } catch (e) {
        pending.current = text;
        notify(errText(e));
      }
    };
    flushRef.current = flush;
    api.readDrawing(path).then(
      (text) => {
        if (alive && !apply(text)) notify("This drawing file could not be read.");
      },
      (e) => notify(errText(e)),
    );
    return () => {
      alive = false;
      void flush();
    };
  }, [path, apply, notify]);

  useEffect(() => registerFlush(() => flushRef.current()), []);

  /* follow the app theme without remounting (and losing unsaved strokes) */
  useEffect(() => {
    excalidraw.current?.updateScene({
      appState: { theme: dark ? THEME.DARK : THEME.LIGHT },
      captureUpdate: CaptureUpdateAction.NEVER,
    });
  }, [dark, rev]);

  /* pick up outside edits when nothing is waiting to be saved */
  useEffect(() => {
    if (initial === null || pending.current !== null) return;
    api.readDrawing(path).then(
      (text) => {
        if (pending.current === null && text !== lastText.current) apply(text);
      },
      () => {},
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick]);

  if (initial === null) return <div className="h-full" />;

  return (
    <div className="h-full w-full">
      <Excalidraw
        key={rev}
        name={basename(path).replace(/\.excalidraw$/i, "")}
        initialData={initial}
        theme={dark ? THEME.DARK : THEME.LIGHT}
        handleKeyboardGlobally={false}
        aiEnabled={false}
        renderTopRightUI={topRight}
        UIOptions={uiOptions}
        excalidrawAPI={captureApi}
        onChange={(elements, appState, files) => {
          const next = signature(elements, files, appState.viewBackgroundColor || "#ffffff");
          if (next === sig.current) return;
          sig.current = next;
          pending.current = serializeAsJSON(elements, appState, files, "database");
          window.clearTimeout(timer.current);
          timer.current = window.setTimeout(() => void flushRef.current(), 800);
        }}
      />
    </div>
  );
}
