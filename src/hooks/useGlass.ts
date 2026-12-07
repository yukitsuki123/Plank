import { useEffect } from "react";
import { api } from "../lib/api";
import { useApp } from "../store/app";

const MIME: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };

/** One blob URL per window. Toggling glass must not read and decode the file again. */
let cached: { name: string; url: string } | null = null;

function release() {
  if (!cached) return;
  URL.revokeObjectURL(cached.url);
  cached = null;
}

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
    if (!wallpaper) {
      style.removeProperty("--wallpaper");
      release();
      return;
    }
    if (!glass) {
      style.removeProperty("--wallpaper");
      return;
    }
    if (cached?.name === wallpaper) {
      style.setProperty("--wallpaper", `url("${cached.url}")`);
      return;
    }

    let alive = true;
    api.readWallpaper(wallpaper).then(
      (buf) => {
        if (!alive) return;
        const ext = wallpaper.split(".").pop()?.toLowerCase() ?? "";
        const url = URL.createObjectURL(new Blob([buf], { type: MIME[ext] ?? "image/jpeg" }));
        // Keep the old URL on screen until the new one is ready; only then swap.
        if (cached) URL.revokeObjectURL(cached.url);
        cached = { name: wallpaper, url };
        style.setProperty("--wallpaper", `url("${url}")`);
      },
      () => style.removeProperty("--wallpaper"), // missing file: fall back to the built-in gradient
    );
    return () => {
      alive = false;
    };
  }, [glass, wallpaper]);

  useEffect(
    () => () => {
      document.documentElement.style.removeProperty("--wallpaper");
      release();
    },
    [],
  );
}
