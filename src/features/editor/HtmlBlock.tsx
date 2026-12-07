import { Node, mergeAttributes } from "@tiptap/core";
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from "@tiptap/react";
import { useMemo, useRef, useState } from "react";
import { Check, Code2, Copy, Eye, FileCode2, Sparkles, Trash2 } from "lucide-react";
import { openExternal } from "../../lib/open";

const TEMPLATES = [
  {
    id: "embed",
    label: "Embed",
    icon: Sparkles,
    html: `<iframe
  src="https://www.openstreetmap.org/export/embed.html?bbox=-0.138%2C51.500%2C-0.100%2C51.515&layer=mapnik"
  title="Embedded map"
  style="width:100%;height:280px;border:0;border-radius:var(--radius-card)"
  loading="lazy"
></iframe>`,
  },
  {
    id: "card",
    label: "Card",
    icon: FileCode2,
    html: `<div style="padding:16px 18px;border:1px solid var(--line-2);border-radius:var(--radius-card);background:var(--surface);color:var(--ink);font-family:var(--ui-font)">
  <div style="font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--ink-3)">Note</div>
  <div style="font-size:16px;font-weight:650;margin-top:4px">Card title</div>
  <p style="margin:6px 0 0;color:var(--ink-2);font-size:13.5px;line-height:1.5">A small HTML block inside the note.</p>
</div>`,
  },
  {
    id: "details",
    label: "Details",
    icon: Code2,
    html: `<details style="padding:10px 12px;border:1px solid var(--line-2);border-radius:var(--radius-card);font-family:var(--ui-font);font-size:13.5px">
  <summary style="cursor:pointer;font-weight:600">Click to expand</summary>
  <p style="margin:8px 0 0;color:var(--ink-2)">Hidden content goes here.</p>
</details>`,
  },
];

/** Notes can come from anywhere, so the preview never runs scripts or event handlers. */
function sanitize(raw: string): string {
  if (!raw.trim()) return "";
  const doc = new DOMParser().parseFromString(raw, "text/html");
  const root = doc.body;
  // `style` would escape the block and restyle the whole editor, so it is
  // stripped along with active content. Inline `style` attributes stay.
  root.querySelectorAll("script,style,object,embed,meta,base,link").forEach((el) => el.remove());
  root.querySelectorAll("form").forEach((form) => form.replaceWith(...Array.from(form.childNodes)));
  root.querySelectorAll("iframe").forEach((el) => {
    el.removeAttribute("srcdoc");
    if (!/^https?:\/\//i.test(el.getAttribute("src") ?? "")) {
      el.remove();
      return;
    }
    // Keep embeds from navigating the whole app.
    if (!el.hasAttribute("sandbox")) {
      el.setAttribute("sandbox", "allow-scripts allow-same-origin allow-popups allow-forms allow-presentation");
    }
  });
  root.querySelectorAll("*").forEach((el) => {
    for (const attr of [...el.attributes]) {
      const name = attr.name.toLowerCase();
      if (name.startsWith("on") || name === "srcdoc") el.removeAttribute(attr.name);
      else if (["href", "src", "xlink:href", "action"].includes(name) && /^\s*javascript:/i.test(attr.value)) {
        el.removeAttribute(attr.name);
      }
    }
  });
  return root.innerHTML;
}

function HtmlBlockView({ node, updateAttributes, selected }: NodeViewProps) {
  const html = (node.attrs.html as string) ?? "";
  const [mode, setMode] = useState<"preview" | "source">(() => (html.trim() ? "preview" : "source"));
  const [copied, setCopied] = useState(false);
  const gutter = useRef<HTMLDivElement>(null);
  const src = useMemo(() => ({ __html: sanitize(html) }), [html]);
  const lines = Math.max(1, html.split("\n").length);
  const hasHtml = Boolean(html.trim());

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(html);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
    } catch {
      /* clipboard can be unavailable */
    }
  };

  return (
    <NodeViewWrapper
      className={`group/html my-4 overflow-hidden rounded-card border bg-surface transition-colors ${
        selected ? "border-accent" : "border-line2"
      }`}
    >
      <div className="flex items-center justify-between gap-2 border-b border-line bg-sunk/50 px-3 py-2" contentEditable={false}>
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex size-6 shrink-0 items-center justify-center rounded-chip bg-ink text-paper">
            <Code2 size={13} />
          </span>
          <div className="min-w-0 leading-tight">
            <div className="truncate text-[12.5px] font-semibold">HTML block</div>
            <div className="text-[11px] uppercase tracking-wide text-ink3">
              {hasHtml ? `${lines} ${lines === 1 ? "line" : "lines"}` : "Empty"}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {hasHtml && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => void copy()}
              title="Copy HTML"
              className="flex size-7 items-center justify-center rounded-chip text-ink3 transition-colors hover:bg-sunk hover:text-ink"
            >
              {copied ? <Check size={14} className="text-done" /> : <Copy size={14} />}
            </button>
          )}
          <div className="flex rounded-input border border-line bg-paper p-0.5 text-[12px]">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setMode("source")}
              aria-pressed={mode === "source"}
              className={`flex items-center gap-1 rounded-chip px-2 py-1 transition-colors ${
                mode === "source" ? "bg-ink text-paper" : "text-ink2 hover:text-ink"
              }`}
            >
              <Code2 size={12} /> Source
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setMode("preview")}
              aria-pressed={mode === "preview"}
              className={`flex items-center gap-1 rounded-chip px-2 py-1 transition-colors ${
                mode === "preview" ? "bg-ink text-paper" : "text-ink2 hover:text-ink"
              }`}
            >
              <Eye size={12} /> Preview
            </button>
          </div>
        </div>
      </div>

      {mode === "preview" ? (
        <div className="relative min-h-14">
          {hasHtml ? (
            <div
              className="html-embed-preview px-4 py-3"
              onClick={(e) => {
                const anchor = (e.target as HTMLElement | null)?.closest("a");
                if (!anchor) return;
                e.preventDefault();
                openExternal(anchor.getAttribute("href") ?? "");
              }}
              dangerouslySetInnerHTML={src}
            />
          ) : (
            <div className="px-4 py-6 text-center">
              <div className="text-[13px] font-medium text-ink2">No HTML yet</div>
              <div className="mt-1 text-[12px] text-ink3">Start with a template, or switch to Source.</div>
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                {TEMPLATES.map((t) => {
                  const Icon = t.icon;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => { updateAttributes({ html: t.html }); setMode("source"); }}
                      className="flex items-center gap-1.5 rounded-input border border-line2 bg-paper px-2.5 py-1.5 text-[12px] font-medium text-ink2 transition-colors hover:border-accent/50 hover:text-ink"
                    >
                      <Icon size={13} /> {t.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {hasHtml && (
            <span className="pointer-events-none absolute right-2.5 top-2.5 rounded-chip bg-ink/80 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-paper opacity-0 transition-opacity group-hover/html:opacity-100">
              HTML
            </span>
          )}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-[2.75rem_1fr] bg-paper">
            <div
              ref={gutter}
              className="select-none overflow-hidden border-r border-line bg-sunk/40 py-2.5 text-right font-mono text-[12.5px] leading-[1.7] text-ink3/70"
              aria-hidden
            >
              {Array.from({ length: lines }, (_, i) => (
                <div key={i} className="pr-2">{i + 1}</div>
              ))}
            </div>
            <textarea
              value={html}
              onChange={(e) => updateAttributes({ html: e.target.value })}
              onKeyDown={(e) => {
                if (e.key !== "Tab" || e.shiftKey) return;
                e.preventDefault();
                const el = e.currentTarget;
                const start = el.selectionStart;
                const end = el.selectionEnd;
                updateAttributes({ html: `${html.slice(0, start)}  ${html.slice(end)}` });
                requestAnimationFrame(() => {
                  el.focus();
                  el.setSelectionRange(start + 2, start + 2);
                });
              }}
              onScroll={(e) => { if (gutter.current) gutter.current.scrollTop = e.currentTarget.scrollTop; }}
              placeholder="<div>Your HTML here…</div>"
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              className="min-h-40 w-full resize-y border-0 bg-transparent px-3 py-2.5 font-mono text-[12.5px] leading-[1.7] text-ink outline-none placeholder:text-ink3/60"
            />
          </div>
          <div className="flex items-center justify-between gap-2 border-t border-line bg-sunk/30 px-3 py-1.5 text-[11px] text-ink3">
            <span>Raw HTML is saved in the markdown file.</span>
            {hasHtml && (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => updateAttributes({ html: "" })}
                className="flex items-center gap-1 rounded-chip px-1.5 py-0.5 text-ink3 transition-colors hover:bg-sunk hover:text-danger"
              >
                <Trash2 size={11} /> Clear
              </button>
            )}
          </div>
        </>
      )}
    </NodeViewWrapper>
  );
}

export const HtmlBlock = Node.create({
  name: "htmlBlock",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      html: {
        default: "",
        parseHTML: (element) => {
          const raw = element.getAttribute("data-html-block") ?? "";
          try {
            return decodeURIComponent(raw);
          } catch {
            return raw;
          }
        },
        renderHTML: (attributes) => ({
          "data-html-block": encodeURIComponent((attributes.html as string) ?? ""),
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: "div[data-html-block]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["div", mergeAttributes({ "data-type": "html-block" }, HTMLAttributes)];
  },

  addNodeView() {
    return ReactNodeViewRenderer(HtmlBlockView);
  },

  addStorage() {
    return {
      markdown: {
        serialize(state: { write: (s: string) => void; closeBlock: (node: unknown) => void }, node: { attrs: { html?: string } }) {
          const html = (node.attrs.html ?? "").trim();
          state.write(html || "<div></div>");
          state.closeBlock(node as never);
        },
        parse: {
          setup(markdownit: { renderer: { rules: Record<string, unknown> } }) {
            markdownit.renderer.rules.html_block = (tokens: Array<{ content: string }>, idx: number) => {
              const raw = tokens[idx].content ?? "";
              const encoded = encodeURIComponent(raw.trimEnd());
              return `<div data-html-block="${encoded}"></div>`;
            };
          },
        },
      },
    };
  },
});
