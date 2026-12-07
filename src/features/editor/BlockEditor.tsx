import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { Extension } from "@tiptap/core";
import { useEditor, EditorContent, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import Placeholder from "@tiptap/extension-placeholder";
import Image from "@tiptap/extension-image";
import { TableKit } from "@tiptap/extension-table";
import { Markdown } from "tiptap-markdown";
import { NodeSelection } from "@tiptap/pm/state";
import {
  GripVertical,
  Type,
  Heading1,
  Heading2,
  Heading3,
  Heading4,
  Heading5,
  Heading6,
  List,
  ListOrdered,
  ListTodo,
  Quote,
  Code2,
  Minus,
  FileCode2,
  StickyNote,
  Table2,
  Image as ImageIcon,
  Link2,
  CalendarDays,
  Clock3,
  CalendarClock,
  Rows,
  Columns3,
  Trash2,
  FileText,
} from "lucide-react";
import { HtmlBlock } from "./HtmlBlock";
import { Callout } from "./Callout";
import { DateTime, localNow } from "./DateTimeNode";
import { WikiLink } from "./WikiLink";
import { askDateTime, askLink, askText } from "../../store/dialog";
import { openExternal } from "../../lib/open";
import { useApp } from "../../store/app";
import { collectWikiPages, linkTargetFor, pageFolder, searchWikiPages, splitWikiInput, type WikiPage } from "../../lib/wiki";

type Range = { from: number; to: number };
interface SlashItem {
  id: string;
  label: string;
  hint: string;
  keys: string;
  icon: typeof Type;
  run: (e: Editor, r: Range) => void;
}

const ITEMS: SlashItem[] = [
  { id: "text", label: "Text", hint: "Plain paragraph", keys: "paragraph p text", icon: Type, run: (e, r) => e.chain().focus().deleteRange(r).setParagraph().run() },
  { id: "h1", label: "Heading 1", hint: "Large section title", keys: "h1 heading1 title", icon: Heading1, run: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 1 }).run() },
  { id: "h2", label: "Heading 2", hint: "Medium section title", keys: "h2 heading2", icon: Heading2, run: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 2 }).run() },
  { id: "h3", label: "Heading 3", hint: "Small section title", keys: "h3 heading3", icon: Heading3, run: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 3 }).run() },
  { id: "h4", label: "Heading 4", hint: "Smaller section title", keys: "h4 heading4", icon: Heading4, run: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 4 }).run() },
  { id: "h5", label: "Heading 5", hint: "Minor section title", keys: "h5 heading5", icon: Heading5, run: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 5 }).run() },
  { id: "h6", label: "Heading 6", hint: "Tiny section title", keys: "h6 heading6", icon: Heading6, run: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 6 }).run() },
  { id: "todo", label: "To-do list", hint: "Track tasks with checkboxes", keys: "todo task check checkbox", icon: ListTodo, run: (e, r) => e.chain().focus().deleteRange(r).toggleTaskList().run() },
  { id: "bullet", label: "Bulleted list", hint: "Simple bulleted list", keys: "bullet ul unordered list", icon: List, run: (e, r) => e.chain().focus().deleteRange(r).toggleBulletList().run() },
  { id: "number", label: "Numbered list", hint: "Ordered numbered list", keys: "number ol ordered list", icon: ListOrdered, run: (e, r) => e.chain().focus().deleteRange(r).toggleOrderedList().run() },
  { id: "quote", label: "Quote", hint: "Quote a passage", keys: "quote blockquote", icon: Quote, run: (e, r) => e.chain().focus().deleteRange(r).toggleBlockquote().run() },
  { id: "callout", label: "Callout", hint: "Note, tip, warning or danger box", keys: "callout admonition note tip warning danger info", icon: StickyNote, run: (e, r) => e.chain().focus().deleteRange(r).insertContent({ type: "callout", attrs: { type: "note", title: "Note" }, content: [{ type: "paragraph" }] }).run() },
  { id: "code", label: "Code block", hint: "Monospace code block", keys: "code pre codeblock fence", icon: Code2, run: (e, r) => e.chain().focus().deleteRange(r).toggleCodeBlock().run() },
  { id: "table", label: "Table", hint: "Insert a table with a header row", keys: "table grid cells rows columns", icon: Table2, run: (e, r) => e.chain().focus().deleteRange(r).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
  { id: "image", label: "Image", hint: "Embed an image from a URL", keys: "image picture photo url", icon: ImageIcon, run: async (e, r) => {
    const url = await askText("Image URL", { placeholder: "https://example.com/image.png", confirm: "Insert" });
    if (!url) return;
    e.chain().focus().deleteRange(r).setImage({ src: url }).run();
  } },
  { id: "link", label: "Link", hint: "Insert a link", keys: "link url anchor href", icon: Link2, run: async (e, r) => {
    const picked = await askLink();
    if (!picked) return;
    e.chain().focus().deleteRange(r).insertContent({
      type: "text",
      text: picked.text,
      marks: [{ type: "link", attrs: { href: picked.url } }],
    }).run();
  } },
  { id: "date", label: "Date", hint: "Insert a date with a picker", keys: "date calendar day today", icon: CalendarDays, run: async (e, r) => {
    const value = await askDateTime("date", localNow("date"));
    if (!value) return;
    e.chain().focus().deleteRange(r).insertContent({ type: "dateTime", attrs: { kind: "date", value } }).run();
  } },
  { id: "time", label: "Time", hint: "Insert a time with a picker", keys: "time clock hour minute", icon: Clock3, run: async (e, r) => {
    const value = await askDateTime("time", localNow("time"));
    if (!value) return;
    e.chain().focus().deleteRange(r).insertContent({ type: "dateTime", attrs: { kind: "time", value } }).run();
  } },
  { id: "datetime", label: "Date & time", hint: "Insert a date and time chip", keys: "datetime timestamp date time", icon: CalendarClock, run: async (e, r) => {
    const value = await askDateTime("datetime", localNow("datetime"));
    if (!value) return;
    e.chain().focus().deleteRange(r).insertContent({ type: "dateTime", attrs: { kind: "datetime", value } }).run();
  } },
  { id: "html", label: "HTML block", hint: "Embed raw HTML (Obsidian-style)", keys: "html embed raw iframe div", icon: FileCode2, run: (e, r) => e.chain().focus().deleteRange(r).insertContent({ type: "htmlBlock", attrs: { html: "" } }).run() },
  { id: "rule", label: "Divider", hint: "Horizontal rule", keys: "divider hr rule horizontal line separator", icon: Minus, run: (e, r) => e.chain().focus().deleteRange(r).setHorizontalRule().run() },
];

const filterItems = (q: string) => {
  const s = q.trim().toLowerCase();
  if (!s) return ITEMS;
  return ITEMS.filter((i) => i.label.toLowerCase().includes(s) || i.keys.includes(s) || i.id.includes(s));
};

interface Slash { open: boolean; query: string; index: number; x: number; y: number; range: Range }
const CLOSED: Slash = { open: false, query: "", index: 0, x: 0, y: 0, range: { from: 0, to: 0 } };

interface WikiMenu { open: boolean; query: string; label: string; index: number; x: number; y: number; range: Range }
const WIKI_CLOSED: WikiMenu = { open: false, query: "", label: "", index: 0, x: 0, y: 0, range: { from: 0, to: 0 } };

/** tiptap-markdown only tightens bullet/ordered lists. Without this, todo lists save with blank lines between items. */
const TightTaskList = Extension.create({
  name: "tightTaskList",
  addGlobalAttributes() {
    return [{ types: ["taskList"], attributes: { tight: { default: true, parseHTML: () => true, renderHTML: () => ({}) } } }];
  },
});

const getMd = (e: Editor) => (e.storage as unknown as { markdown: { getMarkdown(): string } }).markdown.getMarkdown();

export function BlockEditor({ value, onChange, path }: { value: string; onChange: (md: string) => void; path: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const cb = useRef(onChange);
  cb.current = onChange;

  const tree = useApp((s) => s.tree);
  const vault = useApp((s) => s.vault);
  const pages = useMemo(() => collectWikiPages(tree), [tree]);

  const [slash, setSlash] = useState<Slash>(CLOSED);
  const slashRef = useRef<Slash>(CLOSED);
  slashRef.current = slash;
  const suppress = useRef<number | null>(null);
  const edRef = useRef<Editor | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const [wiki, setWiki] = useState<WikiMenu>(WIKI_CLOSED);
  const wikiRef = useRef<WikiMenu>(WIKI_CLOSED);
  wikiRef.current = wiki;
  const suppressWiki = useRef<number | null>(null);
  const wikiListRef = useRef<HTMLDivElement>(null);
  const pagesRef = useRef(pages);
  pagesRef.current = pages;
  const pathRef = useRef(path);
  pathRef.current = path;
  const vaultRef = useRef(vault);
  vaultRef.current = vault;

  const [handle, setHandle] = useState<{ top: number; pos: number } | null>(null);
  const [tableActive, setTableActive] = useState(false);

  const syncSlash = (ed: Editor) => {
    const { selection } = ed.state;
    const $f = selection.$from;
    const text = $f.parent.textContent;
    const m = selection.empty && $f.parent.type.name === "paragraph" && $f.parentOffset === text.length ? /^\/([a-z0-9]*)$/i.exec(text) : null;
    if (!m) {
      suppress.current = null;
      if (slashRef.current.open) setSlash(CLOSED);
      return;
    }
    if (suppress.current === $f.start()) return;
    const query = m[1].toLowerCase();
    if (filterItems(query).length === 0) { setSlash(CLOSED); return; }
    const c = ed.view.coordsAtPos($f.pos);
    const box = wrap.current!.getBoundingClientRect();
    const prev = slashRef.current;
    setSlash({
      open: true,
      query,
      index: prev.open && prev.query === query ? prev.index : 0,
      x: c.left - box.left,
      y: c.bottom - box.top + 6,
      range: { from: $f.start(), to: $f.pos },
    });
  };

  /** Opens the page picker while the cursor sits after an unclosed `[[`. */
  const syncWiki = (ed: Editor) => {
    const { selection } = ed.state;
    const $f = selection.$from;
    if (!selection.empty || !$f.parent.isTextblock || $f.parent.type.spec.code) {
      suppressWiki.current = null;
      if (wikiRef.current.open) setWiki(WIKI_CLOSED);
      return;
    }
    const text = $f.parent.textBetween(0, $f.parentOffset, undefined, "\uFFFC");
    const at = text.lastIndexOf("[[");
    if (at === -1) {
      suppressWiki.current = null;
      if (wikiRef.current.open) setWiki(WIKI_CLOSED);
      return;
    }
    const raw = text.slice(at + 2);
    if (raw.includes("[[") || raw.includes("]]")) {
      if (wikiRef.current.open) setWiki(WIKI_CLOSED);
      return;
    }
    const { query, label } = splitWikiInput(raw);
    const from = $f.start() + at;
    if (suppressWiki.current === from) return;
    if (searchWikiPages(pagesRef.current, query, pathRef.current).length === 0) {
      if (wikiRef.current.open) setWiki(WIKI_CLOSED);
      return;
    }
    const box = wrap.current?.getBoundingClientRect();
    if (!box) return;
    const c = ed.view.coordsAtPos($f.pos);
    const prev = wikiRef.current;
    setWiki({
      open: true,
      query,
      label,
      index: prev.open && prev.query === query ? prev.index : 0,
      x: c.left - box.left,
      y: c.bottom - box.top + 6,
      range: { from, to: $f.pos },
    });
  };

  const insertWiki = (ed: Editor, range: Range, page: WikiPage, label = "") => {
    const target = linkTargetFor(page, pagesRef.current, vaultRef.current);
    ed.chain().focus().deleteRange(range).insertContent({ type: "wikiLink", attrs: { target, label: label.trim() } }).run();
    setWiki(WIKI_CLOSED);
  };

  const editor = useEditor({
    content: value,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3, 4, 5, 6] },
        // StarterKit already ships Link; configuring it here avoids a duplicate extension.
        link: {
          openOnClick: false,
          autolink: true,
          HTMLAttributes: { class: "editor-link", title: "Ctrl+click to open" },
        },
      }),
      TaskList,
      TightTaskList,
      TaskItem.configure({ nested: true }),
      Image.configure({ inline: false, allowBase64: true }),
      TableKit.configure({ table: { resizable: true, lastColumnResizable: false } }),
      Callout,
      DateTime,
      HtmlBlock,
      WikiLink.configure({ currentPath: path }),
      Placeholder.configure({ placeholder: "Type '/' for commands, '[[' to link a page..." }),
      Markdown.configure({ html: true, tightLists: true, bulletListMarker: "-", linkify: false, breaks: false, transformPastedText: true }),
    ],
    editorProps: {
      handleClick: (_view, _pos, event) => {
        if (!(event.metaKey || event.ctrlKey)) return false;
        const anchor = (event.target as HTMLElement | null)?.closest("a");
        const href = anchor?.getAttribute("href");
        if (!href || !openExternal(href)) return false;
        event.preventDefault();
        return true;
      },
      handleKeyDown: (_view, e) => {
        const ed = edRef.current;
        const w = wikiRef.current;
        if (ed && w.open) {
          const hits = searchWikiPages(pagesRef.current, w.query, pathRef.current);
          if (hits.length > 0 && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
            e.preventDefault();
            const step = e.key === "ArrowDown" ? 1 : -1;
            const idx = Math.min(w.index, hits.length - 1);
            setWiki({ ...w, index: (idx + step + hits.length) % hits.length });
            return true;
          }
          if (hits.length > 0 && e.key === "Enter") {
            e.preventDefault();
            insertWiki(ed, w.range, hits[Math.min(w.index, hits.length - 1)], w.label);
            return true;
          }
          if (e.key === "Escape") {
            e.preventDefault();
            suppressWiki.current = w.range.from;
            setWiki(WIKI_CLOSED);
            return true;
          }
        }
        const s = slashRef.current;
        if (!s.open || !ed) return false;
        const list = filterItems(s.query);
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          const step = e.key === "ArrowDown" ? 1 : -1;
          const idx = Math.min(s.index, list.length - 1);
          setSlash({ ...s, index: (idx + step + list.length) % list.length });
          return true;
        }
        if (e.key === "Enter") {
          e.preventDefault();
          const idx = Math.min(s.index, list.length - 1);
          list[idx]?.run(ed, s.range);
          setSlash(CLOSED);
          return true;
        }
        if (e.key === "Escape") {
          e.preventDefault();
          suppress.current = s.range.from;
          setSlash(CLOSED);
          return true;
        }
        return false;
      },
    },
    onCreate: ({ editor: ed }) => setTableActive(ed.isActive("table")),
    onUpdate: ({ editor: ed }) => {
      cb.current(getMd(ed));
      syncSlash(ed);
      syncWiki(ed);
      setTableActive(ed.isActive("table"));
    },
    onSelectionUpdate: ({ editor: ed }) => {
      syncSlash(ed);
      syncWiki(ed);
      setTableActive(ed.isActive("table"));
    },
  });
  edRef.current = editor;

  useEffect(() => { editor?.commands.focus("end"); }, [editor]);

  useEffect(() => {
    if (!slash.open) return;
    const el = listRef.current?.querySelector<HTMLElement>("[aria-selected='true']");
    el?.scrollIntoView({ block: "nearest" });
  }, [slash.open, slash.index, slash.query]);

  useEffect(() => {
    if (!wiki.open) return;
    const el = wikiListRef.current?.querySelector<HTMLElement>("[aria-selected='true']");
    el?.scrollIntoView({ block: "nearest" });
  }, [wiki.open, wiki.index, wiki.query]);

  /* block drag handle */
  const onMove = (e: React.MouseEvent) => {
    if (!editor || !wrap.current) return;
    const view = editor.view;
    const left = view.dom.getBoundingClientRect().left + 12;
    const at = view.posAtCoords({ left, top: e.clientY });
    if (!at) return;
    const $p = view.state.doc.resolve(at.pos);
    const start = $p.depth >= 1 ? $p.before(1) : at.pos;
    const dom = view.nodeDOM(start);
    if (!(dom instanceof HTMLElement)) return;
    const lh = parseFloat(getComputedStyle(dom).lineHeight) || 28;
    const top = dom.getBoundingClientRect().top - wrap.current.getBoundingClientRect().top + lh / 2 - 11;
    setHandle((h) => (h && h.pos === start && h.top === top ? h : { top, pos: start }));
  };

  const onHandleDragStart = (e: DragEvent) => {
    if (!editor || !handle) return;
    const view = editor.view;
    const sel = NodeSelection.create(view.state.doc, handle.pos);
    view.dispatch(view.state.tr.setSelection(sel));
    view.dragging = { slice: sel.content(), move: true };
    const dom = view.nodeDOM(handle.pos);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", " ");
    if (dom instanceof HTMLElement) e.dataTransfer.setDragImage(dom, 0, 0);
  };

  const items = useMemo(() => filterItems(slash.query), [slash.query]);
  const safeIndex = items.length === 0 ? 0 : Math.min(slash.index, items.length - 1);
  const wikiItems = useMemo(
    () => (wiki.open ? searchWikiPages(pages, wiki.query, path) : []),
    [wiki.open, wiki.query, pages, path],
  );
  const wikiIndex = wikiItems.length === 0 ? 0 : Math.min(wiki.index, wikiItems.length - 1);

  return (
    <div ref={wrap} className="relative -ml-6 pl-6" onMouseMove={onMove} onMouseLeave={() => setHandle(null)}>
      <div
        draggable
        contentEditable={false}
        onDragStart={onHandleDragStart}
        title="Drag to move block"
        style={{ top: handle?.top ?? 0 }}
        className={`absolute left-0 flex h-5.5 w-6 items-center justify-center rounded-chip text-ink3 transition-[opacity,background] duration-100 hover:bg-sunk hover:text-ink ${
          handle ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      >
        <GripVertical size={15} />
      </div>

      {tableActive && editor && (
        <div
          contentEditable={false}
          className="sticky top-2 z-20 mb-3 flex flex-wrap items-center gap-0.5 rounded-input border border-line2 bg-surface px-2 py-1.5 text-[12px] shadow-[0_4px_16px_rgb(0_0_0/0.08)]"
        >
          <span className="mr-1 flex items-center gap-1 font-medium text-ink3"><Table2 size={13} /> Table</span>
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().addRowAfter().run()} title="Add row below" className="table-tool">
            <Rows size={13} /> Row
          </button>
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().addColumnAfter().run()} title="Add column to the right" className="table-tool">
            <Columns3 size={13} /> Column
          </button>
          <span className="mx-1 h-4 w-px bg-line" />
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().deleteRow().run()} title="Delete row" className="table-tool">
            <Trash2 size={13} /> Row
          </button>
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().deleteColumn().run()} title="Delete column" className="table-tool">
            <Trash2 size={13} /> Column
          </button>
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().deleteTable().run()} title="Delete table" className="table-tool table-tool-danger">
            <Trash2 size={13} /> Table
          </button>
        </div>
      )}

      <EditorContent editor={editor} className="page" />

      {wiki.open && editor && wikiItems.length > 0 && (
        <div
          style={{ left: wiki.x + 24, top: wiki.y }}
          className="absolute z-30 flex max-h-80 w-76 flex-col overflow-hidden rounded-input border border-line2 bg-surface p-1 text-[13px] shadow-[0_8px_28px_rgb(0_0_0/0.16)] transition-[opacity,transform] duration-100 starting:translate-y-1 starting:opacity-0"
        >
          <div className="shrink-0 px-2.5 pb-1 pt-1.5 text-[11px] font-medium uppercase tracking-wide text-ink3">Link to page</div>
          <div ref={wikiListRef} role="listbox" aria-label="Link to page" className="min-h-0 flex-1 overflow-y-auto">
            {wikiItems.map((p, i) => (
              <button
                key={p.path}
                type="button"
                role="option"
                aria-selected={i === wikiIndex}
                onMouseDown={(e) => {
                  e.preventDefault();
                  insertWiki(editor, wiki.range, p, wiki.label);
                }}
                onMouseEnter={() => setWiki((s) => ({ ...s, index: i }))}
                className={`flex w-full items-center gap-2.5 rounded-chip px-2.5 py-1.5 text-left ${i === wikiIndex ? "bg-sunk" : ""}`}
              >
                <span className="flex size-7 shrink-0 items-center justify-center rounded-input border border-line bg-paper text-ink2">
                  <FileText size={14} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium leading-tight">{p.name}</span>
                  <span className="block truncate text-[12px] text-ink3">{pageFolder(vault, p, path)}</span>
                </span>
              </button>
            ))}
          </div>
          <div className="mt-1 flex shrink-0 items-center justify-between gap-2 border-t border-line px-2.5 pb-1 pt-1.5 text-[11px] text-ink3">
            <span>↑ ↓ to move · Enter to link</span>
            <span>| adds a label</span>
          </div>
        </div>
      )}

      {slash.open && editor && items.length > 0 && (
        <div
          style={{ left: slash.x + 24, top: slash.y }}
          className="absolute z-30 flex max-h-80 w-72 flex-col overflow-hidden rounded-input border border-line2 bg-surface p-1 text-[13px] shadow-[0_8px_28px_rgb(0_0_0/0.16)] transition-[opacity,transform] duration-100 starting:translate-y-1 starting:opacity-0"
        >
          <div className="shrink-0 px-2.5 pb-1 pt-1.5 text-[11px] font-medium uppercase tracking-wide text-ink3">Blocks</div>
          <div ref={listRef} role="listbox" aria-label="Insert block" className="min-h-0 flex-1 overflow-y-auto">
            {items.map((it, i) => {
              const Icon = it.icon;
              return (
                <button
                  key={it.id}
                  role="option"
                  aria-selected={i === safeIndex}
                  onMouseDown={(e) => { e.preventDefault(); it.run(editor, slash.range); setSlash(CLOSED); }}
                  onMouseEnter={() => setSlash((s) => ({ ...s, index: i }))}
                  className={`flex w-full items-center gap-2.5 rounded-chip px-2.5 py-1.5 text-left ${i === safeIndex ? "bg-sunk" : ""}`}
                >
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-input border border-line bg-paper text-ink2">
                    <Icon size={14} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium leading-tight">{it.label}</span>
                    <span className="block truncate text-[12px] text-ink3">{it.hint}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
