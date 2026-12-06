import { openUrl } from "@tauri-apps/plugin-opener";

const EXTERNAL = /^(https?:|mailto:|tel:)/i;

/** Open a web/mail/tel link in the user's default app. Returns false for anything else. */
export function openExternal(url: string): boolean {
  if (!EXTERNAL.test(url)) return false;
  if ("__TAURI_INTERNALS__" in window) {
    void openUrl(url).catch(() => {});
  } else {
    window.open(url, "_blank", "noopener,noreferrer");
  }
  return true;
}
