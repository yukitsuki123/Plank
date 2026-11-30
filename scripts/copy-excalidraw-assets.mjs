// Excalidraw fetches its fonts from a CDN by default. A desktop app must work
// offline, so copy every font (including Xiaolai) next to the app. The files are
// generated, not committed; run this before dev and build. Safe to run again.
import { cpSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";

const from = "node_modules/@excalidraw/excalidraw/dist/prod/fonts";
const to = "public/excalidraw-assets/fonts";

if (!existsSync(from)) {
  console.error("Excalidraw fonts not found. Run bun install first.");
  process.exit(1);
}

mkdirSync(to, { recursive: true });

const copied = [];
for (const dir of readdirSync(from, { withFileTypes: true })) {
  if (!dir.isDirectory()) continue;
  cpSync(join(from, dir.name), join(to, dir.name), { recursive: true, force: true });
  copied.push(dir.name);
}

// Fail loudly instead of silently falling back to esm.sh at runtime.
const required = ["Excalifont", "Virgil", "Cascadia", "Xiaolai"];
for (const name of required) {
  const files = existsSync(join(to, name)) ? readdirSync(join(to, name)) : [];
  if (files.length === 0) {
    console.error(`Missing required Excalidraw font folder: ${name}`);
    process.exit(1);
  }
}

console.log(`Copied ${copied.length} Excalidraw font folders to ${to}`);
