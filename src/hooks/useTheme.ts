import { useEffect } from "react";
import { useApp } from "../store/app";
import { fontCss } from "../lib/fonts";
import { BUILTIN, applyTheme, resolveTheme } from "../lib/themes";

/** Applies theme, text size and fonts to <html>. Runs in every window. */
export function useTheme() {
  const { theme, editor_font_size, ui_font, write_font, light_theme, dark_theme } = useApp((s) => s.settings);
  const userThemes = useApp((s) => s.userThemes);

  useEffect(() => {
    const root = document.documentElement;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const dark = theme === "dark" || (theme === "system" && mq.matches);
      const mode = dark ? "dark" : "light";
      root.dataset.theme = mode;
      applyTheme(resolveTheme([...BUILTIN, ...userThemes], mode, dark ? dark_theme : light_theme));
    };
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [theme, light_theme, dark_theme, userThemes]);

  useEffect(() => {
    document.documentElement.style.setProperty("--editor-size", `${editor_font_size}px`);
  }, [editor_font_size]);

  useEffect(() => {
    const root = document.documentElement.style;
    root.setProperty("--ui-font", fontCss(ui_font, "system-ui, sans-serif"));
    root.setProperty("--write-font", fontCss(write_font, "Georgia, serif"));
  }, [ui_font, write_font]);
}