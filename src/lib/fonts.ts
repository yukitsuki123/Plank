export interface FontPreset { id: string; label: string; css: string }

export const FONTS: FontPreset[] = [
  { id: "schibsted", label: "Schibsted Grotesk", css: '"Schibsted Grotesk Variable", ui-sans-serif, system-ui, sans-serif' },
  { id: "newsreader", label: "Newsreader", css: '"Newsreader Variable", Georgia, serif' },
  { id: "jetbrains", label: "JetBrains Mono", css: '"JetBrains Mono Variable", ui-monospace, monospace' },
  { id: "system", label: "System default", css: 'system-ui, -apple-system, "Segoe UI", sans-serif' },
  { id: "georgia", label: "Georgia", css: "Georgia, serif" },
];

export function fontCss(value: string, fallback: string): string {
  if (value.startsWith("custom:")) {
    const name = value.slice(7).trim().replace(/["\\]/g, "");
    return name ? `"${name}", ${fallback}` : fallback;
  }
  return (FONTS.find((f) => f.id === value) ?? FONTS[0]).css;
}