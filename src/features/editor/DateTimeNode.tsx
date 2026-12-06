import { Node, mergeAttributes } from "@tiptap/core";
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from "@tiptap/react";
import { CalendarClock, CalendarDays, Clock3 } from "lucide-react";
import { askDateTime, type DateTimeKind } from "../../store/dialog";

const pad = (n: number) => String(n).padStart(2, "0");

export function dateTimeLabel(kind: DateTimeKind, value: string): string {
  if (!value) return kind === "date" ? "Pick a date" : kind === "time" ? "Pick a time" : "Pick a date and time";
  try {
    if (kind === "date") {
      return new Date(`${value}T00:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
    }
    if (kind === "time") {
      const [h, m] = value.split(":").map(Number);
      const d = new Date();
      d.setHours(h || 0, m || 0, 0, 0);
      return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
    }
    return new Date(value).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return value;
  }
}

const escAttr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const escText = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function DateTimeView({ node, updateAttributes, selected }: NodeViewProps) {
  const kind = (node.attrs.kind as DateTimeKind) ?? "date";
  const value = (node.attrs.value as string) ?? "";
  const Icon = kind === "date" ? CalendarDays : kind === "time" ? Clock3 : CalendarClock;
  const label = dateTimeLabel(kind, value);

  const edit = async () => {
    const next = await askDateTime(kind, value);
    if (next) updateAttributes({ value: next });
  };

  return (
    <NodeViewWrapper as="span" className="inline align-baseline" contentEditable={false}>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => void edit()}
        title="Change date or time"
        className={`inline-flex items-center gap-1.5 rounded-chip border px-1.5 py-0.5 align-baseline text-[0.86em] font-medium transition-colors ${
          selected
            ? "border-accent bg-accent/10 text-accent"
            : "border-line2 bg-sunk text-ink2 hover:border-accent/50 hover:text-ink"
        }`}
      >
        <Icon size={12} className="shrink-0 opacity-80" />
        <span>{label}</span>
      </button>
    </NodeViewWrapper>
  );
}

export const DateTime = Node.create({
  name: "dateTime",
  inline: true,
  group: "inline",
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      kind: {
        default: "date" as DateTimeKind,
        parseHTML: (el) => (el.getAttribute("data-datetime-kind") as DateTimeKind) || "date",
        renderHTML: (attrs) => ({ "data-datetime-kind": attrs.kind }),
      },
      value: {
        default: "",
        parseHTML: (el) => el.getAttribute("data-datetime-value") ?? el.getAttribute("datetime") ?? "",
        renderHTML: (attrs) => {
          const value = String(attrs.value ?? "");
          const kind = attrs.kind as DateTimeKind;
          return {
            "data-datetime-value": value,
            datetime: kind === "time" ? `1970-01-01T${value || "00:00"}` : value,
          };
        },
      },
    };
  },

  parseHTML() {
    return [{ tag: "time[data-datetime-kind]" }];
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      "time",
      mergeAttributes(HTMLAttributes),
      dateTimeLabel((node.attrs.kind as DateTimeKind) ?? "date", String(node.attrs.value ?? "")),
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(DateTimeView);
  },

  addStorage() {
    return {
      markdown: {
        serialize(state: { write: (s: string) => void }, node: { attrs: Record<string, unknown> }) {
          const kind = (node.attrs.kind as DateTimeKind) ?? "date";
          const value = String(node.attrs.value ?? "");
          const label = dateTimeLabel(kind, value);
          state.write(
            `<time data-datetime-kind="${kind}" data-datetime-value="${escAttr(value)}">${escText(label)}</time>`,
          );
        },
      },
    };
  },
});

export const localNow = (kind: DateTimeKind): string => {
  const d = new Date();
  if (kind === "date") return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  if (kind === "time") return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
