import { useMemo } from "react";
import { InputRule, Node, mergeAttributes } from "@tiptap/core";
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from "@tiptap/react";
import { FileText } from "lucide-react";
import { collectWikiPages, resolveWikiPage } from "../../lib/wiki";
import { dirname } from "../../lib/util";
import { useApp } from "../../store/app";

const escAttr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const escText = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

interface WikiMeta {
  target: string;
  label: string;
}

interface MdToken {
  content: string;
  meta?: WikiMeta;
}

interface MdState {
  src: string;
  pos: number;
  push: (type: string, tag: string, nesting: number) => MdToken;
}

interface MarkdownItLike {
  inline: {
    ruler: {
      before: (name: string, rule: string, fn: (state: MdState, silent: boolean) => boolean) => void;
    };
  };
  renderer: {
    rules: Record<string, (tokens: MdToken[], idx: number) => string>;
  };
}

/** tiptap-markdown runs every extension's parse setup again on each markdown
 *  parse (paste, mode switch...), so install the inline rule only once. */
const wikiRuleInstalled = new WeakSet<MarkdownItLike>();

function WikiLinkView({ node, extension, selected }: NodeViewProps) {
  const tree = useApp((s) => s.tree);
  const vault = useApp((s) => s.vault);
  const openPath = useApp((s) => s.openPath);
  const toggleExpanded = useApp((s) => s.toggleExpanded);
  const notify = useApp((s) => s.notify);

  const currentPath = String((extension.options as { currentPath?: string }).currentPath ?? "");
  const target = String(node.attrs.target ?? "");
  const label = String(node.attrs.label ?? "");
  const pages = useMemo(() => collectWikiPages(tree), [tree]);
  const page = useMemo(() => resolveWikiPage(pages, target, currentPath, vault), [pages, target, currentPath, vault]);
  const text = label || page?.name || target.split("#")[0].split(/[\\/]/).pop() || target;

  const open = () => {
    if (!page) {
      notify(`Page not found: ${target}`);
      return;
    }
    toggleExpanded(dirname(page.path), true);
    openPath(page.path, page.kind);
  };

  return (
    <NodeViewWrapper as="span" className="inline align-baseline" contentEditable={false}>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={open}
        title={page ? `Open “${page.name}”` : `Page not found: ${target}`}
        data-broken={page ? undefined : "1"}
        className={`wiki-link ${selected ? "wiki-link-selected" : ""}`}
      >
        <FileText size={11} className="shrink-0 opacity-70" />
        <span>{text}</span>
      </button>
    </NodeViewWrapper>
  );
}

export const WikiLink = Node.create<{ currentPath: string }>({
  name: "wikiLink",
  inline: true,
  group: "inline",
  atom: true,
  selectable: true,

  addOptions() {
    return { currentPath: "" };
  },

  addAttributes() {
    return {
      target: {
        default: "",
        parseHTML: (el) => el.getAttribute("data-wiki-target") ?? el.textContent ?? "",
        renderHTML: (attrs) => ({ "data-wiki-target": attrs.target }),
      },
      label: {
        default: "",
        parseHTML: (el) => el.getAttribute("data-wiki-label") ?? "",
        renderHTML: (attrs) => ({ "data-wiki-label": attrs.label }),
      },
    };
  },

  parseHTML() {
    return [{ tag: "span[data-wiki-link]" }];
  },

  renderHTML({ node, HTMLAttributes }) {
    const target = String(node.attrs.target ?? "");
    const label = String(node.attrs.label ?? "");
    return [
      "span",
      mergeAttributes(HTMLAttributes, { "data-wiki-link": "" }),
      label || target.split("#")[0].split(/[\\/]/).pop() || target,
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(WikiLinkView);
  },

  addInputRules() {
    return [
      new InputRule({
        find: /\[\[([^[\]|\n]+)(?:\|([^[\]\n]+))?\]\]$/,
        handler: ({ state, range, match }) => {
          const target = match[1]?.trim();
          if (!target) return;
          const label = match[2]?.trim() ?? "";
          state.tr.replaceWith(range.from, range.to, this.type.create({ target, label }));
        },
      }),
    ];
  },

  addStorage() {
    return {
      markdown: {
        serialize(state: { write: (s: string) => void }, node: { attrs: Record<string, unknown> }) {
          const target = String(node.attrs.target ?? "").trim();
          const label = String(node.attrs.label ?? "").trim();
          if (!target) return;
          if (/[[\]|\n\r]/.test(target) || /[[\]|\n\r]/.test(label)) {
            // Brackets and pipes cannot live inside `[[...]]`; use the same
            // inline HTML the node renders so parsing can still recover it.
            const text = label || target;
            state.write(
              `<span data-wiki-link data-wiki-target="${escAttr(target)}" data-wiki-label="${escAttr(label)}">${escText(text)}</span>`,
            );
            return;
          }
          state.write(label && label !== target ? `[[${target}|${label}]]` : `[[${target}]]`);
        },
        parse: {
          setup(md: MarkdownItLike) {
            if (wikiRuleInstalled.has(md)) return;
            wikiRuleInstalled.add(md);
            md.inline.ruler.before("link", "wikilink", (state, silent) => {
              const start = state.pos;
              const src = state.src;
              if (src.charCodeAt(start) !== 0x5b || src.charCodeAt(start + 1) !== 0x5b) return false;
              const end = src.indexOf("]]", start + 2);
              if (end === -1) return false;
              const raw = src.slice(start + 2, end);
              if (!raw || /[\n\r[\]]/.test(raw)) return false;
              const bar = raw.indexOf("|");
              const target = (bar === -1 ? raw : raw.slice(0, bar)).trim();
              const label = bar === -1 ? "" : raw.slice(bar + 1).trim();
              if (!target) return false;
              if (!silent) {
                const token = state.push("wikilink", "", 0);
                token.content = raw;
                token.meta = { target, label };
              }
              state.pos = end + 2;
              return true;
            });
            md.renderer.rules.wikilink = (tokens, idx) => {
              const target = tokens[idx].meta?.target ?? "";
              const label = tokens[idx].meta?.label ?? "";
              const text = label || target.split("#")[0].split(/[\\/]/).pop() || target;
              return `<span data-wiki-link data-wiki-target="${escAttr(target)}" data-wiki-label="${escAttr(label)}">${escText(text)}</span>`;
            };
          },
        },
      },
    };
  },
});
