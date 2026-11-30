import { useEffect } from "react";
import { api } from "../lib/api";
import { useApp } from "../store/app";

const MIME: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };

/** Optional glass look: turns on a CSS mode and loads the wallpaper. Off by default. */
export function useGlass() {
  const { glass, glass_blur, glass_alpha, wallpaper } = useApp((s) => s.settings);

  useEffect(() => {
    const root = document.documentElement;
    if (glass) root.dataset.glass = "on";
    else delete root.dataset.glass;
    root.style.setProperty("--glass-blur", `${glass_blur}px`);
    root.style.setProperty("--glass-alpha", `${glass_alpha}%`);
  }, [glass, glass_blur, glass_alpha]);

  useEffect(() => {
    const style = document.documentElement.style;
    if (!glass || !wallpaper) {
      style.removeProperty("--wallpaper");
      return;
    }
    let alive = true;
    let url: string | null = null;
    api.readWallpaper(wallpaper).then(
      (buf) => {
        if (!alive) return;
        const ext = wallpaper.split(".").pop()?.toLowerCase() ?? "";
        // Copy into a plain ArrayBuffer-backed view; Tauri's Vec<u8> may be a
        // SharedArrayBuffer view, which Blob refuses to accept.
        const bytes = Uint8Array.from(buf);
        url = URL.createObjectURL(new Blob([bytes], { type: MIME[ext] ?? "image/jpeg" }));
        style.setProperty("--wallpaper", `url("${url}")`);
      },
      () => style.removeProperty("--wallpaper"), // missing file: fall back to the built-in gradient
    );
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [glass, wallpaper]);
}
