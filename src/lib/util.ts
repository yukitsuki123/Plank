
import type { BoardView, ColumnLayout, Meta, TreeNode } from "./types";
export const sepOf = (p: string) => (p.includes("\\") && !p.includes("/") ? "\\" : "/");
export const joinPath = (dir: string, name: string) => dir.replace(/[\\/]+$/, "") + sepOf(dir) + name;
export const dirname = (p: string) => p.replace(/[\\/][^\\/]*$/, "") || p;
export const basename = (p: string) => p.split(/[\\/]/).pop() ?? p;
export const stem = (name: string) => name.replace(/\.md$/i, "");

/** Folder that holds a note's sub-pages (`Project.md` -> `Project/`). */
export function subPageDir(notePath: string): string {
  return joinPath(dirname(notePath), stem(basename(notePath)));
}

/** The folder a node drops into: folders/boards themselves, or a note's sub-page folder. */
export function nodeContainer(node: TreeNode): string | null {
  if (node.kind === "folder" || node.kind === "board") return node.path;
  if (node.kind === "note" && node.children.length > 0) return subPageDir(node.path);
  return null;
}

export function findNode(tree: TreeNode[], path: string): TreeNode | null {
  for (const n of tree) {
    if (n.path === path) return n;
    const hit = findNode(n.children, path);
    if (hit) return hit;
  }
  return null;
}

export function toLayout(b: { columns: BoardView["columns"] }): ColumnLayout[] {
  return b.columns.map((c) => ({ name: c.name, hue: c.hue, cards: c.cards.map((k) => k.file) }));
}

export function money(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `$${+(n / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `$${Math.round(n / 1_000)}K`;
  return `$${Math.round(n)}`;
}

export function dueLabel(iso: string, time?: string | null): { text: string; overdue: boolean } {
  const d = new Date(iso + "T00:00:00");
  if (Number.isNaN(d.getTime())) return { text: iso, overdue: false };
  const hm = time ? /^(\d{1,2}):(\d{2})/.exec(time) : null;
  if (hm) d.setHours(Number(hm[1]), Number(hm[2]), 0, 0);
  const text = hm
    ? `${d.toLocaleDateString(undefined, { month: "short", day: "numeric" })}, ${d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`
    : d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return {
    text,
    overdue: hm ? d.getTime() < Date.now() : d.getTime() < today.getTime(),
  };
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/** Same rule as the Rust side: leaf checklist items only, code fences skipped. */
export function progressOf(body: string): { done: number; total: number; segments: boolean[] } {
  const items: { indent: number; done: boolean }[] = [];
  let fence = false;
  for (const line of body.split("\n")) {
    const tl = line.trimStart();
    if (tl.startsWith("```") || tl.startsWith("~~~")) { fence = !fence; continue; }
    if (fence) continue;
    const m = /^[-*+] \[( |x|X)\](?: |$)/.exec(tl);
    if (!m) continue;
    const lead = line.slice(0, line.length - tl.length);
    const indent = [...lead].reduce((n, c) => n + (c === "\t" ? 4 : 1), 0);
    items.push({ indent, done: m[1] !== " " });
  }
  const segments: boolean[] = [];
  items.forEach((it, i) => {
    if (i + 1 === items.length || items[i + 1].indent <= it.indent) segments.push(it.done);
  });
  return { done: segments.filter(Boolean).length, total: segments.length, segments };
}

const normBody = (b: string) => b.replace(/\r\n/g, "\n").replace(/\s+$/, "");
const stable = (v: unknown): string =>
  JSON.stringify(v, (_k, val) =>
    val && typeof val === "object" && !Array.isArray(val)
      ? Object.fromEntries(Object.entries(val as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : 1)))
      : val,
  );

export function sameNote(a: { meta: Meta; body: string }, b: { meta: Meta; body: string } | null): boolean {
  return !!b && normBody(a.body) === normBody(b.body) && stable(a.meta) === stable(b.meta);
}
