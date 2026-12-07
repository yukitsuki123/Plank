import { Node, mergeAttributes } from "@tiptap/core";
import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from "@tiptap/react";
import {
  ChevronDown,
  CircleCheck,
  Info,
  Lightbulb,
  OctagonAlert,
  Quote,
  StickyNote,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";

export const CALLOUTS: Record<string, { label: string; icon: LucideIcon }> = {
  note: { label: "Note", icon: StickyNote },
  info: { label: "Info", icon: Info },
  tip: { label: "Tip", icon: Lightbulb },
  warning: { label: "Warning", icon: TriangleAlert },
  danger: { label: "Danger", icon: OctagonAlert },
  success: { label: "Success", icon: CircleCheck },
  quote: { label: "Quote", icon: Quote },
};

/**
 * Obsidian callouts start with `[!type] Title` on the first line of the
 * blockquote's first paragraph. Pull that line out (without disturbing the
 * inline marks on the rest of the paragraph) and return type + title.
 */
function takeHeader(p: Element): { type: string; title: string } | null {
  const walker = document.createTreeWalker(p, 4 /* NodeFilter.SHOW_TEXT */);
  const nodes: Text[] = [];
  let text = "";
  let node = walker.nextNode();
  while (node) {
    nodes.push(node as Text);
    text += node.nodeValue ?? "";
    if (text.includes("\n")) break;
    node = walker.nextNode();
  }
  const nl = text.indexOf("\n");
  const firstLine = (nl === -1 ? text : text.slice(0, nl)).replace(/\r$/, "");
  const m = /^\s*\[!([\w-]+)\](?:[ \t]+(.*?))?\s*$/.exec(firstLine);
  if (!m) return null;

  // Drop the header line, and the newline that separated it from the body.
  let drop = firstLine.length + (nl === -1 ? 0 : 1);
  for (const t of nodes) {
    if (drop <= 0) break;
    const v = t.nodeValue ?? "";
    if (drop >= v.length) {
      drop -= v.length;
      t.nodeValue = "";
    } else {
      t.nodeValue = v.slice(drop);
      drop = 0;
    }
  }
  return { type: m[1].toLowerCase(), title: (m[2] ?? "").trim() };
}

function CalloutView({ node, updateAttributes, selected }: NodeViewProps) {
  const type = String(node.attrs.type ?? "note");
  const title = String(node.attrs.title ?? "");
  const meta = CALLOUTS[type] ?? CALLOUTS.note;
  const Icon = meta.icon;

  return (
    <NodeViewWrapper
      className={`callout callout-${type} ${selected ? "callout-selected" : ""}`}
      data-callout-type={type}
    >
      <div className="callout-head" contentEditable={false}>
        <span className="callout-icon"><Icon size={15} /></span>
        <span className="callout-type-wrap">
          <select
            value={type}
            onChange={(e) => {
              const next = e.target.value;
              const nextTitle = !title || title === meta.label ? CALLOUTS[next]?.label ?? next : title;
              updateAttributes({ type: next, title: nextTitle });
            }}
            className="callout-type"
            aria-label="Callout type"
            title="Change callout type"
          >
            {!CALLOUTS[type] && <option value={type}>{type}</option>}
            {Object.entries(CALLOUTS).map(([key, c]) => (
              <option key={key} value={key}>{c.label}</option>
            ))}
          </select>
          <ChevronDown size={11} className="callout-type-chevron" aria-hidden />
        </span>
        <input
          value={title}
          onChange={(e) => updateAttributes({ title: e.target.value })}
          placeholder={meta.label}
          className="callout-title"
          aria-label="Callout title"
          spellCheck={false}
        />
      </div>
      <NodeViewContent className="callout-body" />
    </NodeViewWrapper>
  );
}

export const Callout = Node.create({
  name: "callout",
  group: "block",
  content: "block+",
  defining: true,
  isolating: true,

  addAttributes() {
    return {
      type: {
        default: "note",
        parseHTML: (el) => el.getAttribute("data-callout") || "note",
        renderHTML: (attrs) => ({ "data-callout": attrs.type }),
      },
      title: {
        default: "",
        parseHTML: (el) => el.getAttribute("data-callout-title") ?? "",
        renderHTML: (attrs) => ({ "data-callout-title": attrs.title }),
      },
    };
  },

  parseHTML() {
    return [{ tag: "div[data-callout]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["div", mergeAttributes(HTMLAttributes), 0];
  },

  addNodeView() {
    return ReactNodeViewRenderer(CalloutView);
  },

  addStorage() {
    return {
      markdown: {
        serialize(
          state: {
            wrapBlock: (delim: string, firstDelim: string, node: unknown, f: () => void) => void;
            write: (s: string) => void;
            ensureNewLine: () => void;
            renderContent: (node: unknown) => void;
            closeBlock: (node: unknown) => void;
          },
          node: { attrs: Record<string, unknown> },
        ) {
          const type = String(node.attrs.type ?? "note");
          const title = String(node.attrs.title ?? "").trim();
          state.wrapBlock("> ", "> ", node, () => {
            state.write(`[!${type}]${title ? ` ${title}` : ""}`);
            state.ensureNewLine();
            state.renderContent(node);
          });
        },
        parse: {
          updateDOM(root: HTMLElement) {
            root.querySelectorAll("blockquote").forEach((bq) => {
              const first = bq.firstElementChild;
              if (!first || first.tagName !== "P") return;
              const head = takeHeader(first);
              if (!head) return;
              const div = document.createElement("div");
              div.setAttribute("data-callout", head.type);
              div.setAttribute("data-callout-title", head.title);
              if (!first.textContent?.trim() && !first.children.length) first.remove();
              if (!bq.firstChild) bq.appendChild(document.createElement("p"));
              while (bq.firstChild) div.appendChild(bq.firstChild);
              bq.replaceWith(div);
            });
          },
        },
      },
    };
  },
});
