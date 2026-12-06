
import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { Panel, PanelGroup, PanelResizeHandle, type ImperativePanelHandle } from "react-resizable-panels";
import { PanelLeftOpen,  } from "lucide-react";
import { api } from "../../lib/api";
import { useApp } from "../../store/app";
import { Sidebar } from "./Sidebar";
import { Welcome } from "../../features/welcome/Welcome";
import { BoardScreen } from "../../features/board/BoardScreen";
import { NotePage } from "../../features/editor/NotePage";
import { CardPeek } from "../../features/editor/CardPeek";
import { basename, findNode, joinPath } from "../../lib/util";
import { HubScreen } from "../hub/HubScreen";
const DrawingScreen = lazy(() => import("../drawing/DrawingScreen"));

function Crumbs({ path, vault }: { path: string; vault: string }) {
  const { tree, openPath, toggleExpanded } = useApp();
  const rel = path.slice(vault.length).replace(/^[\\/]+/, "");
  const parts = rel.split(/[\\/]/).filter(Boolean);
  let acc = vault;
  return (
    <nav className="flex min-w-0 items-center gap-1.5 text-[13px]">
      <button onClick={() => useApp.setState({ view: { type: "none" } })} className="shrink-0 text-ink3 hover:text-ink">
        {basename(vault)}
      </button>
      {parts.map((seg, i) => {
        acc = joinPath(acc, seg);
        const here = acc;
        const label = seg.replace(/\.(md|excalidraw)$/i, "");
        const last = i === parts.length - 1;
        // A note's sub-page folder is hidden in the tree, so link the
        // breadcrumb to the parent note instead of an invisible folder.
        const node = findNode(tree, here) ?? findNode(tree, `${here}.md`);
        return (
          <span key={here} className="flex min-w-0 items-center gap-1.5">
            <span className="text-ink3">/</span>
            {last ? (
              <span className="truncate font-medium">{label}</span>
            ) : (
              <button
                className="truncate text-ink3 hover:text-ink"
                onClick={() => {
                  if (!node) return;
                  toggleExpanded(node.path, true);
                  openPath(node.path, node.kind);
                }}
              >
                {label}
              </button>
            )}
          </span>
        );
      })}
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
                {view.type === "drawing" && (
          <Suspense fallback={<div className="h-full" />}>
            <DrawingScreen key={view.path} path={view.path} />
          </Suspense>
        )}
        {view.type === "folder" && <HubScreen key={view.path} path={view.path} />}
        {view.type === "none" && <HubScreen key="root" path={vault} />}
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
