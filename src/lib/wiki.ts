import type { TreeNode } from "./types";
import { dirname } from "./util";

/** A note or card that can be linked to with `[[Page]]`. */
export interface WikiPage {
  name: string;
  path: string;
  dir: string;
  kind: "note" | "card";
}

export function collectWikiPages(tree: TreeNode[]): WikiPage[] {
  const pages: WikiPage[] = [];
  const walk = (nodes: TreeNode[]) => {
    for (const n of nodes) {
      if (n.kind === "note" || n.kind === "card") {
        pages.push({ name: n.name, path: n.path, dir: dirname(n.path), kind: n.kind });
      }
      walk(n.children);
    }
  };
  walk(tree);
  return pages;
}

export function relativeToVault(vault: string | null, path: string): string {
  if (!vault) return path;
  const base = vault.replace(/[\\/]+$/, "");
  if (path.startsWith(base + "/") || path.startsWith(base + "\\")) return path.slice(base.length + 1);
  return path;
}

/** Folder shown under a picker row, relative to the vault. */
export function pageFolder(vault: string | null, page: WikiPage, currentPath: string): string {
  if (page.dir === dirname(currentPath)) return "Same folder";
  const rel = relativeToVault(vault, page.dir).replace(/\\/g, "/");
  return rel || "Vault";
}

/** Splits the text typed after `[[` into the page query and an optional label.
 *  A pipe is part of the wiki-link syntax, so it must not filter the picker. */
export function splitWikiInput(raw: string): { query: string; label: string } {
  const bar = raw.indexOf("|");
  return bar === -1
    ? { query: raw, label: "" }
    : { query: raw.slice(0, bar), label: raw.slice(bar + 1) };
}

/** Filters and orders pages for the `[[` picker: same-folder and name matches first. */
export function searchWikiPages(pages: WikiPage[], query: string, currentPath: string): WikiPage[] {
  const q = query.trim().toLowerCase();
  const currentDir = dirname(currentPath);
  const hits: { page: WikiPage; score: number }[] = [];
  for (const page of pages) {
    const name = page.name.toLowerCase();
    const path = page.path.replace(/\\/g, "/").toLowerCase();
    let score: number;
    if (!q) score = 10;
    else if (name === q) score = 900;
    else if (name.startsWith(q)) score = 700;
    else if (name.includes(q)) score = 500;
    else if (path.includes(q)) score = 300;
    else continue;
    if (page.dir === currentDir) score += 60;
    hits.push({ page, score });
  }
  hits.sort((a, b) => b.score - a.score || a.page.name.localeCompare(b.page.name));
  return hits.map((h) => h.page);
}

function matchTarget(
  pages: WikiPage[],
  raw: string,
  fromPath: string,
  vault: string | null,
): WikiPage | null {
  const anchored = raw.startsWith("/");
  const base = raw
    .replace(/\.md$/i, "")
    .replace(/\\/g, "/")
    .replace(/^\/+|\/+$/g, "");
  if (!base) return null;

  if (anchored && vault) {
    return (
      pages.find(
        (p) =>
          relativeToVault(vault, p.path).replace(/\.md$/i, "").replace(/\\/g, "/").toLowerCase() ===
          base.toLowerCase(),
      ) ?? null
    );
  }

  if (base.includes("/")) {
    const suffix = `/${base.toLowerCase()}.md`;
    return pages.find((p) => p.path.replace(/\\/g, "/").toLowerCase().endsWith(suffix)) ?? null;
  }

  const named = pages.filter((p) => p.name.toLowerCase() === base.toLowerCase());
  if (named.length === 0) return null;
  const currentDir = dirname(fromPath);
  return named.find((p) => p.dir === currentDir) ?? named[0];
}

/** Resolves a link target by exact name, preferring the current note's folder.
 *  Paths like `Folder/Page` are matched by suffix, `/Page` means vault root,
 *  and `Page#section` falls back to the page before the `#`. */
export function resolveWikiPage(
  pages: WikiPage[],
  target: string,
  fromPath: string,
  vault: string | null,
): WikiPage | null {
  const raw = target.trim();
  if (!raw) return null;
  const direct = matchTarget(pages, raw, fromPath, vault);
  if (direct) return direct;
  const hash = raw.indexOf("#");
  if (hash > 0) return matchTarget(pages, raw.slice(0, hash), fromPath, vault);
  return null;
}

/** The target written into the note when a picker row is chosen. Duplicate names
 *  get a vault-relative path (or `/Name` at the root) so the link stays unambiguous. */
export function linkTargetFor(page: WikiPage, pages: WikiPage[], vault: string | null): string {
  const sameName = pages.filter((p) => p.name.toLowerCase() === page.name.toLowerCase());
  if (sameName.length <= 1) return page.name;
  const rel = relativeToVault(vault, page.path).replace(/\.md$/i, "").replace(/\\/g, "/");
  return rel.includes("/") ? rel : `/${rel}`;
}
