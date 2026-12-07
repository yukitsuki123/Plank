import { open } from "@tauri-apps/plugin-dialog";
import { ImagePlus, Trash2 } from "lucide-react";
import { api, errText } from "../../lib/api";
import { useApp } from "../../store/app";

const btn =
  "flex items-center gap-2 rounded-input border border-line2 bg-surface px-3 py-1.5 text-[13px] font-medium transition-colors hover:bg-sunk disabled:opacity-40";

function Line({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-6 border-b border-line py-4 last:border-0">
      <div className="min-w-0">
        <div className="text-[14px] font-medium">{title}</div>
        {hint && <div className="mt-0.5 text-[12.5px] leading-snug text-ink3">{hint}</div>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

export function GlassSection() {
  const { settings, patchSettings, notify } = useApp();
  const { glass, glass_blur, glass_alpha, wallpaper } = settings;

  const pick = async () => {
    const f = await open({
      multiple: false,
      title: "Choose a wallpaper",
      filters: [{ name: "Image", extensions: ["jpg", "jpeg", "png", "webp"] }],
    });
    if (typeof f !== "string") return;
    try {
      const name = await api.setWallpaper(f);
      await patchSettings({ wallpaper: name, glass: true });
    } catch (e) {
      notify(errText(e));
    }
  };

  const remove = async () => {
    try {
      await api.clearWallpaper();
      await patchSettings({ wallpaper: null });
    } catch (e) {
      notify(errText(e));
    }
  };

  return (
    <>
      <Line title="Glass look" hint="Frosted panels over a wallpaper. Uses more graphics power. Turn it off if the app feels slow.">
        <button
          role="switch"
          aria-checked={glass}
          onClick={() => void patchSettings({ glass: !glass })}
          className={`relative h-6 w-11 rounded-full transition-colors ${glass ? "bg-accent" : "bg-line2"}`}
        >
          <span
            className={`absolute left-0.5 top-0.5 size-5 rounded-full bg-white transition-transform duration-150 ${glass ? "translate-x-5" : ""}`}
          />
        </button>
      </Line>
      {glass && (
        <>
          <Line title="Wallpaper" hint={wallpaper ? "Your image is copied into the app and large pictures are resized. The original can move." : "Using the built-in gradient. JPG, PNG or WebP up to 15 MB."}>
            <div className="flex gap-2">
              <button onClick={() => void pick()} className={btn}><ImagePlus size={14} /> Choose…</button>
              {wallpaper && <button onClick={() => void remove()} className={btn}><Trash2 size={14} /> Remove</button>}
            </div>
          </Line>
          <Line title="Blur" hint={`${glass_blur} px`}>
            <input type="range" min={0} max={40} step={1} value={glass_blur} onChange={(e) => void patchSettings({ glass_blur: Number(e.target.value) })} className="w-40 accent-[var(--accent)]" aria-label="Blur" />
          </Line>
          <Line title="Panel opacity" hint={`${glass_alpha}%. Lower shows more wallpaper, higher reads easier.`}>
            <input type="range" min={35} max={95} step={1} value={glass_alpha} onChange={(e) => void patchSettings({ glass_alpha: Number(e.target.value) })} className="w-40 accent-[var(--accent)]" aria-label="Panel opacity" />
          </Line>
        </>
      )}
    </>
  );
}
