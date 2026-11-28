import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { Extension } from "@tiptap/core";
import { useEditor, EditorContent, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import Link from "@tiptap/extension-link";
import Placeholder from "@tiptap/extension-placeholder";
import { Markdown } from "tiptap-markdown";
import { NodeSelection } from "@tiptap/pm/state";
import { GripVertical } from "lucide-react";

type Range = { from: number; to: number };
interface SlashItem { id: string; label: string; hint: string; keys: string; run: (e: Editor, r: Range) => void }

const ITEMS: SlashItem[] = [
  { id: "text", label: "Text", hint: "Plain paragraph", keys: "paragraph p", run: (e, r) => e.chain().focus().deleteRange(r).setParagraph().run() },
  { id: "h1", label: "Heading 1", hint: "Large section title", keys: "h1 title", run: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 1 }).run() },
  { id: "h2", label: "Heading 2", hint: "Section title", keys: "h2", run: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 2 }).run() },
  { id: "h3", label: "Heading 3", hint: "Small title", keys: "h3", run: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 3 }).run() },
  { id: "todo", label: "To-do list", hint: "Track tasks, counts as progress", keys: "todo task check", run: (e, r) => e.chain().focus().deleteRange(r).toggleTaskList().run() },
  { id: "bullet", label: "Bulleted list", hint: "Simple list", keys: "bullet ul", run: (e, r) => e.chain().focus().deleteRange(r).toggleBulletList().run() },
  { id: "number", label: "Numbered list", hint: "Ordered list", keys: "number ol", run: (e, r) => e.chain().focus().deleteRange(r).toggleOrderedList().run() },
  { id: "quote", label: "Quote", hint: "Set a passage apart", keys: "quote blockquote", run: (e, r) => e.chain().focus().deleteRange(r).toggleBlockquote().run() },
  { id: "code", label: "Code block", hint: "Monospace block", keys: "code pre", run: (e, r) => e.chain().focus().deleteRange(r).toggleCodeBlock().run() },
  { id: "rule", label: "Divider", hint: "Horizontal line", keys: "divider hr rule", run: (e, r) => e.chain().focus().deleteRange(r).setHorizontalRule().run() },
];

const filterItems = (q: string) => ITEMS.filter((i) => !q || i.label.toLowerCase().includes(q) || i.keys.includes(q));

interface Slash { open: boolean; query: string; index: number; x: number; y: number; range: Range }
const CLOSED: Slash = { open: false, query: "", index: 0, x: 0, y: 0, range: { from: 0, to: 0 } };

/** tiptap-markdown only tightens bullet/ordered lists. Without this, todo lists save with blank lines between items. */
const TightTaskList = Extension.create({
  name: "tightTaskList",
  addGlobalAttributes() {
    return [{ types: ["taskList"], attributes: { tight: { default: true, parseHTML: () => true, renderHTML: () => ({}) } } }];
  },
});

const getMd = (e: Editor) => (e.storage as unknown as { markdown: { getMarkdown(): string } }).markdown.getMarkdown();

export function BlockEditor({ value, onChange }: { value: string; onChange: (md: string) => void }) {
  const wrap = useRef<HTMLDivElement>(null);
  const cb = useRef(onChange);
  cb.current = onChange;

  const [slash, setSlash] = useState<Slash>(CLOSED);
  const slashRef = useRef<Slash>(CLOSED);
  slashRef.current = slash;
  const suppress = useRef<number | null>(null);
  const edRef = useRef<Editor | null>(null);

  const [handle, setHandle] = useState<{ top: number; pos: number } | null>(null);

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

  const editor = useEditor({
    content: value,
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3] } }),
      TaskList,
      TightTaskList,
      TaskItem.configure({ nested: true }),
      Link.configure({ openOnClick: false, autolink: true }),
      Placeholder.configure({ placeholder: "Write here. Type / for blocks." }),
      Markdown.configure({ html: false, tightLists: true, bulletListMarker: "-", linkify: false, breaks: false, transformPastedText: true }),
    ],
    editorProps: {
      handleKeyDown: (_view, e) => {
        const s = slashRef.current;
        const ed = edRef.current;
        if (!s.open || !ed) return false;
        const list = filterItems(s.query);
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          const step = e.key === "ArrowDown" ? 1 : -1;
          setSlash({ ...s, index: (s.index + step + list.length) % list.length });
          return true;
        }
        if (e.key === "Enter") {
          list[s.index]?.run(ed, s.range);
          setSlash(CLOSED);
          return true;
        }
        if (e.key === "Escape") {
          suppress.current = s.range.from;
          setSlash(CLOSED);
          return true;
        }
        return false;
      },
    },
    onUpdate: ({ editor: ed }) => {
      cb.current(getMd(ed));
      syncSlash(ed);
    },
    onSelectionUpdate: ({ editor: ed }) => syncSlash(ed),
  });
  edRef.current = editor;

  useEffect(() => { editor?.commands.focus("end"); }, [editor]);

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

      <EditorContent editor={editor} className="page"   />

      {slash.open && editor && (
        <div
          role="listbox"
          style={{ left: slash.x + 24, top: slash.y }}
          className="absolute z-30 w-65 rounded-input border border-line2 bg-surface p-1 text-[13px] shadow-[0_8px_28px_rgb(0_0_0/0.16)] transition-[opacity,transform] duration-100 starting:translate-y-1 starting:opacity-0"
        >
          {items.map((it, i) => (
            <button
              key={it.id}
              role="option"
              aria-selected={i === slash.index}
              onMouseDown={(e) => { e.preventDefault(); it.run(editor, slash.range); setSlash(CLOSED); }}
              onMouseEnter={() => setSlash((s) => ({ ...s, index: i }))}
              className={`flex w-full flex-col rounded-chip px-2.5 py-1.5 text-left ${i === slash.index ? "bg-sunk" : ""}`}
            >
              <span className="font-medium">{it.label}</span>
              <span className="text-[12px] text-ink3">{it.hint}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
