import { useEffect, useRef, useState } from "react";
import { Panel, PanelGroup, PanelResizeHandle, type ImperativePanelHandle } from "react-resizable-panels";
import { PanelLeftOpen } from "lucide-react";
import { api } from "../../lib/api";
import { basename } from "../../lib/util";
import { useApp } from "../../store/app";
import { Sidebar } from "./Sidebar";
import { Welcome } from "../../features/welcome/Welcome";
import { BoardScreen } from "../../features/board/BoardScreen";
import { NotePage } from "../../features/editor/NotePage";
import { CardPeek } from "../../features/editor/CardPeek";

function Crumbs({ path, vault }: { path: string; vault: string }) {
  const rel = path.slice(vault.length).replace(/^[\\/]+/, "");
  const parts = rel.split(/[\\/]/).filter(Boolean).map((p) => p.replace(/\.md$/i, ""));
  return (
    <nav className="flex min-w-0 items-center gap-1.5 text-[13px]">
      {parts.map((p, i) => (
        <span key={i} className={`truncate ${i === parts.length - 1 ? "font-medium" : "text-ink3"}`}>
          {i > 0 && <span className="mr-1.5 text-ink3">/</span>}
          {p}
        </span>
      ))}
    </nav>
  );
}

function Main({ sidebarHidden, onShowSidebar }: { sidebarHidden: boolean; onShowSidebar: () => void }) {
  const { view, vault } = useApp();
  if (!vault) return null;
  return (
    <div className="relative flex h-full min-w-0 flex-col overflow-hidden">
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-line px-4">
        {sidebarHidden && (
          <button onClick={onShowSidebar} title="Show sidebar (Ctrl/Cmd+B)" className="flex size-7 items-center justify-center rounded-chip text-ink2 hover:bg-sunk hover:text-ink">
            <PanelLeftOpen size={15} />
          </button>
        )}
        {view.type === "none" ? <span className="text-[13px] text-ink3">{basename(vault)}</span> : <Crumbs path={view.path} vault={vault} />}
      </header>
      <div className="relative min-h-0 flex-1">
        {view.type === "board" && <BoardScreen key={view.path} path={view.path} />}
        {view.type === "note" && <NotePage key={view.path} path={view.path} />}
        {view.type === "none" && (
          <div className="flex h-full items-center px-[8vw]">
            <p className="max-w-90 text-[15px] leading-relaxed text-ink2">Choose a note or board in the sidebar, or make a new one with the buttons above the file list.</p>
          </div>
        )}
        {view.type === "board" && <CardPeek />}
      </div>
    </div>
  );
}

export function Shell() {
  const { vault, ready } = useApp();
  const side = useRef<ImperativePanelHandle>(null);
    const [collapsed, setCollapsed] = useState(false);
  const [animate, setAnimate] = useState(false);

  const toggle = () => {
    const p = side.current;
    if (!p) return;
    setAnimate(true);
    if (p.isCollapsed()) p.expand();
    else p.collapse();
    window.setTimeout(() => setAnimate(false), 300);
  };

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "b") { e.preventDefault(); toggle(); }
      if (mod && e.key === ",") { e.preventDefault(); void api.openSettings(); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  if (!ready) return null;
  if (!vault) return <Welcome />;

  return (
    <PanelGroup direction="horizontal" autoSaveId="plank-shell" className={`h-full ${animate ? "panel-anim" : ""}`}>      <Panel
        ref={side}
        id="sidebar"
        order={1}
        defaultSize={22}
        minSize={14}
        maxSize={42}
        collapsible
        collapsedSize={0}
        className="bg-side"
        onCollapse={() => setCollapsed(true)}
        onExpand={() => setCollapsed(false)}
      >
        <Sidebar onCollapse={toggle} />
      </Panel>
      <PanelResizeHandle className="resize-handle" />
      <Panel id="main" order={2} minSize={40}>
        <Main sidebarHidden={collapsed} onShowSidebar={toggle} />
      </Panel>
    </PanelGroup>
  );
}
