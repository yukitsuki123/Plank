// Excalidraw loads its fonts from a CDN by default. A desktop app must work offline,
// so copy them next to the app. Runs before dev and build. Safe to run again.
import { cpSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";

const from = "node_modules/@excalidraw/excalidraw/dist/prod/fonts";
const to = "public/excalidraw-assets/fonts";
if (!existsSync(from)) {
  console.warn("Excalidraw fonts not found. Run npm install first.");
  process.exit(0);
}
mkdirSync(to, { recursive: true });
for (const dir of readdirSync(from)) {
  if (dir === "Xiaolai") continue; // 13 MB of Chinese glyphs. Remove this line if you need them.
  if (!existsSync(join(to, dir))) cpSync(join(from, dir), join(to, dir), { recursive: true });
}
