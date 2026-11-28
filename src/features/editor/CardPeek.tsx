import { useEffect, useRef, useState } from "react";
import { useApp } from "../../store/app";
import { NotePage } from "./NotePage";

const KEY = "plank.peekW";
const readW = () => {
  try { return Number(localStorage.getItem(KEY)) || 540; } catch { return 540; }
};

/** Right-hand drawer. Slides with transform only. */
export function CardPeek() {
  const peek = useApp((s) => s.peek);
  const openPeek = useApp((s) => s.openPeek);
  const openPath = useApp((s) => s.openPath);
  const [last, setLast] = useState<string | null>(null);
  const [width, setWidth] = useState(readW);
  const drawer = useRef<HTMLElement>(null);
  const open = peek !== null;

  useEffect(() => { if (peek) setLast(peek); }, [peek]);

  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (document.querySelector("dialog[open], [role=menu]")) return;
      openPeek(null);
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, openPeek]);

  const startResize = (e: React.PointerEvent) => {
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const startX = e.clientX;
    const startW = width;
    const max = (drawer.current?.parentElement?.clientWidth ?? 1200) * 0.85;
    let w = startW;
    const move = (ev: PointerEvent) => {
      w = Math.min(max, Math.max(380, startW + (startX - ev.clientX)));
      setWidth(w);
    };
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      try { localStorage.setItem(KEY, String(Math.round(w))); } catch { /* ignore */ }
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
  };

  return (
    <aside
      ref={drawer}
      inert={!open}
      aria-hidden={!open}
      onTransitionEnd={(e) => { if (!open && e.propertyName === "transform") setLast(null); }}
      style={{ width, transform: open ? "none" : "translateX(100%)" }}
      className={`absolute bottom-0 right-0 top-0 z-20 max-w-full border-l border-line bg-surface transition-transform duration-[220ms] ease-[var(--ease)] ${
        open ? "shadow-[-14px_0_36px_rgb(0_0_0/0.10)]" : ""
      }`}
    >
      <div onPointerDown={startResize} className="absolute -left-[3px] top-0 z-10 h-full w-[7px] cursor-col-resize transition-colors hover:bg-accent/40" />
      {last && (
        <NotePage
          key={last}
          path={last}
          compact
          onClose={() => openPeek(null)}
          onExpand={() => { openPath(last, "card"); }}
        />
      )}
    </aside>
  );
}
