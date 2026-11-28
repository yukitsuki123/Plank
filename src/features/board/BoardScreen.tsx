import { useCallback, useEffect, useRef, useState } from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  getFirstCollision,
  pointerWithin,
  rectIntersection,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  horizontalListSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import * as Ctx from "@radix-ui/react-context-menu";
import * as Drop from "@radix-ui/react-dropdown-menu";
import { Ellipsis, Pencil, Plus, Trash2, ExternalLink } from "lucide-react";
import { api, errText } from "../../lib/api";
import { HUES, type CardSummary, type ColumnView } from "../../lib/types";
import { joinPath, money, toLayout } from "../../lib/util";
import { useApp } from "../../store/app";
import { askConfirm, askText } from "../../store/dialog";
import { menuContent, menuDanger, menuItem, menuSep } from "../../features/shell/menu";
import { CardTile } from "./CardTile";
import { flushAll } from "../../store/flush";

const colId = (c: ColumnView) => `col:${c.name}`;
const cardId = (k: CardSummary) => `card:${k.file}`;
const findCol = (id: string, list: ColumnView[]) =>
  id.startsWith("col:") ? list.find((c) => colId(c) === id) : list.find((c) => c.cards.some((k) => cardId(k) === id));

/* ---------- card ---------- */

function SortableCard({ card, selected, onOpen, onDelete }: { card: CardSummary; selected: boolean; onOpen: () => void; onDelete: () => void }) {
  const { setNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({ id: cardId(card), data: { type: "card" } });
  return (
    <Ctx.Root>
      <Ctx.Trigger asChild>
        <CardTile
          ref={setNodeRef}
          card={card}
          selected={selected}
          ghost={isDragging}
          style={{ transform: CSS.Translate.toString(transform), transition }}
          {...attributes}
          {...listeners}
          onClick={onOpen}
          onKeyDown={(e) => {
            listeners?.onKeyDown?.(e);
            if (e.key === "Enter") onOpen();
          }}
        />
      </Ctx.Trigger>
      <Ctx.Portal>
        <Ctx.Content className={menuContent}>
          <Ctx.Item className={menuItem} onSelect={onOpen}><ExternalLink size={14} /> Open</Ctx.Item>
          <Ctx.Separator className={menuSep} />
          <Ctx.Item className={`${menuItem} ${menuDanger}`} onSelect={onDelete}><Trash2 size={14} /> Delete card</Ctx.Item>
        </Ctx.Content>
      </Ctx.Portal>
    </Ctx.Root>
  );
}

/* ---------- column ---------- */

interface ColumnProps {
  col: ColumnView;
  peekPath: string | null;
  boardPath: string;
  onOpen: (file: string) => void;
  onDeleteCard: (file: string) => void;
  onAddCard: (title: string) => void;
  onRename: () => void;
  onHue: (hue: string) => void;
  onDelete: () => void;
}

type SortableApi = ReturnType<typeof useSortable>;

/** Presentational. The drag overlay renders it without any sortable hooks, so ids never collide. */
function ColumnShell(props: ColumnProps & { overlay?: boolean; sortable?: SortableApi }) {
  const { col, peekPath, boardPath, onOpen, onDeleteCard, onAddCard, onRename, onHue, onDelete, overlay, sortable } = props;
  const [adding, setAdding] = useState(false);
  const total = col.cards.reduce((n, c) => n + (c.value ?? 0), 0);
  const hasValue = col.cards.some((c) => c.value !== null);

  return (
    <section
      ref={sortable?.setNodeRef}
      data-hue={col.hue}
      style={sortable ? { transform: CSS.Translate.toString(sortable.transform), transition: sortable.transition } : undefined}
      className={`flex max-h-full w-[300px] shrink-0 flex-col rounded-col bg-hue-bg ${sortable?.isDragging ? "opacity-40" : ""} ${overlay ? "shadow-[0_12px_32px_rgb(0_0_0/0.2)]" : ""}`}
    >
      <header className="flex items-center gap-2 px-3 pb-2 pt-3" {...(sortable ? { ...sortable.attributes, ...sortable.listeners } : {})}>
        <h3 className="min-w-0 truncate text-[14px] font-[650] text-hue">{col.name}</h3>
        <span className="text-[12px] text-ink3 [font-variant-numeric:tabular-nums]">{col.cards.length}</span>
        <span className="flex-1" />
        {hasValue && <span className="text-[12.5px] font-[650] [font-variant-numeric:tabular-nums]">{money(total)}</span>}
        <Drop.Root>
          <Drop.Trigger
            onPointerDown={(e) => e.stopPropagation()}
            className="flex size-6 items-center justify-center rounded-chip text-ink3 transition-colors hover:bg-black/5 hover:text-ink data-[state=open]:bg-black/5 dark:hover:bg-white/10"
            aria-label="Column options"
          >
            <Ellipsis size={15} />
          </Drop.Trigger>
          <Drop.Portal>
            <Drop.Content align="end" sideOffset={4} className={menuContent}>
              <Drop.Item className={menuItem} onSelect={onRename}><Pencil size={14} /> Rename</Drop.Item>
              <div className="flex items-center gap-1.5 px-2 py-1.5">
                {HUES.map((h) => (
                  <Drop.Item key={h} asChild onSelect={() => onHue(h)}>
                    <button
                      data-hue={h}
                      title={h}
                      className={`size-4 rounded-full bg-hue outline-none ring-offset-2 ring-offset-surface data-[highlighted]:ring-2 ring-ink3 ${col.hue === h ? "ring-2 ring-ink" : ""}`}
                    />
                  </Drop.Item>
                ))}
              </div>
              <Drop.Separator className={menuSep} />
              <Drop.Item className={`${menuItem} ${menuDanger}`} onSelect={onDelete}><Trash2 size={14} /> Delete column</Drop.Item>
            </Drop.Content>
          </Drop.Portal>
        </Drop.Root>
      </header>

      {overlay ? (
        <div className="flex flex-col gap-2 px-2 pb-1">
          {col.cards.map((card) => <CardTile key={card.file} card={card} />)}
        </div>
      ) : (
        <SortableContext items={col.cards.map(cardId)} strategy={verticalListSortingStrategy}>
          <div className="scroll flex min-h-[8px] flex-col gap-2 px-2 pb-1">
            {col.cards.map((card) => (
              <SortableCard
                key={card.file}
                card={card}
                selected={peekPath === joinPath(boardPath, card.file)}
                onOpen={() => onOpen(card.file)}
                onDelete={() => onDeleteCard(card.file)}
              />
            ))}
          </div>
        </SortableContext>
      )}

      <div className="p-2 pt-1">
        {adding ? (
          <input
            autoFocus
            placeholder="Card title"
            onBlur={() => setAdding(false)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setAdding(false);
              if (e.key === "Enter" && e.currentTarget.value.trim()) {
                onAddCard(e.currentTarget.value.trim());
                e.currentTarget.value = "";
              }
            }}
            className="w-full rounded-card border border-accent bg-surface px-3 py-2 text-[14px] outline-none"
          />
        ) : (
          <button
            onClick={() => setAdding(true)}
            className="flex w-full items-center gap-1.5 rounded-card px-2.5 py-1.5 text-[13px] text-ink2 transition-colors hover:bg-black/5 hover:text-ink dark:hover:bg-white/10"
          >
            <Plus size={14} /> Add card
          </button>
        )}
      </div>
    </section>
  );
}

function SortableColumn(props: ColumnProps) {
  const sortable = useSortable({ id: colId(props.col), data: { type: "col" } });
  return <ColumnShell {...props} sortable={sortable} />;
}

/* ---------- board ---------- */

export function BoardScreen({ path }: { path: string }) {
  const tick = useApp((s) => s.tick);
  const peek = useApp((s) => s.peek);
  const openPeek = useApp((s) => s.openPeek);
  const notify = useApp((s) => s.notify);

  const [cols, setCols] = useState<ColumnView[] | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const colsRef = useRef<ColumnView[] | null>(null);
  colsRef.current = cols;
  const dragging = useRef(false);
  const startLayout = useRef("");

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const load = useCallback(async () => {
    try {
      const b = await api.loadBoard(path);
      if (!dragging.current) setCols(b.columns);
    } catch (e) {
      notify(errText(e));
    }
  }, [path, notify]);

  useEffect(() => { setCols(null); }, [path]);
  useEffect(() => { void load(); }, [load, tick]);

  const persist = async (next: ColumnView[]) => {
    try {
      await api.saveBoardLayout(path, toLayout({ columns: next }));
    } catch (e) {
      notify(errText(e));
      void load();
    }
  };
  const mutate = (fn: (c: ColumnView[]) => ColumnView[]) => {
    const cur = colsRef.current;
    if (!cur) return;
    const next = fn(cur);
    setCols(next);
    void persist(next);
  };

  const collision: CollisionDetection = (args) => {
    const list = colsRef.current ?? [];
    if (activeId?.startsWith("col:")) {
      return closestCenter({ ...args, droppableContainers: args.droppableContainers.filter((c) => String(c.id).startsWith("col:")) });
    }
    const pointer = pointerWithin(args);
    const hits = pointer.length ? pointer : rectIntersection(args);
    const overId = getFirstCollision(hits, "id");
    if (overId == null) return [];
    if (String(overId).startsWith("col:")) {
      const col = findCol(String(overId), list);
      if (col && col.cards.length) {
        const ids = new Set(col.cards.map(cardId));
        return closestCenter({ ...args, droppableContainers: args.droppableContainers.filter((c) => ids.has(String(c.id))) });
      }
    }
    return [{ id: overId }];
  };

  const onDragStart = (e: DragStartEvent) => {
    dragging.current = true;
    startLayout.current = JSON.stringify(toLayout({ columns: colsRef.current ?? [] }));
    setActiveId(String(e.active.id));
  };

  const onDragOver = (e: DragOverEvent) => {
    const { active, over } = e;
    if (!over) return;
    const aid = String(active.id);
    const oid = String(over.id);
    if (!aid.startsWith("card:")) return;
    setCols((prev) => {
      if (!prev) return prev;
      const from = findCol(aid, prev);
      const to = findCol(oid, prev);
      if (!from || !to || from === to) return prev;
      const card = from.cards.find((k) => cardId(k) === aid)!;
      const overIdx = to.cards.findIndex((k) => cardId(k) === oid);
      let idx = to.cards.length;
      if (overIdx >= 0) {
        const t = active.rect.current.translated;
        const below = !!t && t.top > over.rect.top + over.rect.height / 2;
        idx = overIdx + (below ? 1 : 0);
      }
      return prev.map((c) => {
        if (c === from) return { ...c, cards: c.cards.filter((k) => k !== card) };
        if (c === to) {
          const cards = [...c.cards];
          cards.splice(idx, 0, card);
          return { ...c, cards };
        }
        return c;
      });
    });
  };

  const onDragEnd = (e: DragEndEvent) => {
    dragging.current = false;
    setActiveId(null);
    const { active, over } = e;
    const cur = colsRef.current;
    if (!cur) return;
    if (!over) { void load(); return; }
    const aid = String(active.id);
    const oid = String(over.id);
    let next = cur;

    if (aid.startsWith("col:")) {
      const from = cur.findIndex((c) => colId(c) === aid);
      const to = cur.findIndex((c) => colId(c) === oid);
      if (from < 0 || to < 0) return;
      next = arrayMove(cur, from, to);
    } else {
      const col = findCol(aid, cur);
      if (col && col === findCol(oid, cur)) {
        const from = col.cards.findIndex((k) => cardId(k) === aid);
        const to = col.cards.findIndex((k) => cardId(k) === oid);
        if (to >= 0 && from !== to) next = cur.map((c) => (c === col ? { ...c, cards: arrayMove(c.cards, from, to) } : c));
      }
    }
    if (JSON.stringify(toLayout({ columns: next })) === startLayout.current) return;
    setCols(next);
    void persist(next);
  };

  const onCancel = () => { dragging.current = false; setActiveId(null); void load(); };

  /* column + card actions */
  const addColumn = async () => {
    const name = await askText("New column", { placeholder: "Column name" });
    if (!name) return;
    if (cols?.some((c) => c.name.toLowerCase() === name.toLowerCase())) return notify("A column with that name already exists.");
    mutate((c) => [...c, { name, hue: HUES[c.length % HUES.length], cards: [] }]);
  };
  const renameColumn = async (col: ColumnView) => {
    const name = await askText("Rename column", { initial: col.name, confirm: "Rename" });
    if (!name || name === col.name) return;
    if (cols?.some((c) => c !== col && c.name.toLowerCase() === name.toLowerCase())) return notify("A column with that name already exists.");
    mutate((c) => c.map((x) => (x === col ? { ...x, name } : x)));
  };
  const deleteColumn = async (col: ColumnView) => {
    if (!cols || cols.length <= 1) return notify("A board needs at least one column.");
    const where = col.cards.length ? " Its cards move to the neighbouring column." : "";
    if (!(await askConfirm(`Delete column “${col.name}”?`, `The cards are kept.${where}`))) return;
    mutate((c) => {
      const i = c.indexOf(col);
      const rest = c.filter((x) => x !== col);
      const target = rest[Math.max(0, i - 1)];
      return rest.map((x) => (x === target ? { ...x, cards: [...x.cards, ...col.cards] } : x));
    });
  };
  const addCard = async (col: ColumnView, title: string) => {
    try {
      await api.addCard(path, col.name, title);
      await load();
    } catch (e) {
      notify(errText(e));
    }
  };
    const deleteCard = async (file: string) => {
    const ok = await askConfirm(
      `Move “${file.replace(/\.md$/i, "")}” to the trash?`,
      "It goes to .kanban/trash inside your vault. Nothing is erased.",
      "Move to trash",
    );
    if (!ok) return;
    try {
      await flushAll();
      await api.deleteEntry(joinPath(path, file));
      await load();
    } catch (e) {
      notify(errText(e));
    }
  };

  if (!cols) return <div className="h-full" />;

  const activeCol = activeId?.startsWith("col:") ? findCol(activeId, cols) : undefined;
  const activeCardCol = activeId?.startsWith("card:") ? findCol(activeId, cols) : undefined;
  const activeCard = activeCardCol?.cards.find((k) => cardId(k) === activeId);

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collision}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragEnd={onDragEnd}
      onDragCancel={onCancel}
    >
      <div className="scroll flex h-full items-start gap-3 overflow-x-auto p-4">
        <SortableContext items={cols.map(colId)} strategy={horizontalListSortingStrategy}>
          {cols.map((col) => (
            <SortableColumn
              key={col.name}
              col={col}
              boardPath={path}
              peekPath={peek}
              onOpen={(f) => openPeek(joinPath(path, f))}
              onDeleteCard={(f) => void deleteCard(f)}
              onAddCard={(t) => void addCard(col, t)}
              onRename={() => void renameColumn(col)}
              onHue={(h) => mutate((c) => c.map((x) => (x === col ? { ...x, hue: h } : x)))}
              onDelete={() => void deleteColumn(col)}
            />
          ))}
        </SortableContext>
        <button
          onClick={() => void addColumn()}
          className="flex h-9 shrink-0 items-center gap-1.5 rounded-input border border-line2 bg-surface px-3 text-[13px] font-medium text-ink2 transition-colors hover:text-ink"
        >
          <Plus size={14} /> Column
        </button>
      </div>

      <DragOverlay dropAnimation={{ duration: 180, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" }}>
        {activeCard && activeCardCol ? (
          <div data-hue={activeCardCol.hue} className="w-[284px]"><CardTile card={activeCard} floating /></div>
        ) : activeCol ? (
          <ColumnShell
            overlay
            col={activeCol}
            boardPath={path}
            peekPath={null}
            onOpen={() => {}}
            onDeleteCard={() => {}}
            onAddCard={() => {}}
            onRename={() => {}}
            onHue={() => {}}
            onDelete={() => {}}
          />
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
