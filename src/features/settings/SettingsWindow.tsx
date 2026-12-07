import { useEffect, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { ArchiveRestore, Download, FolderOpen, Camera } from "lucide-react";
import type { Settings, ThemePref } from "../../lib/types";
import { useApp } from "../../store/app";
import { exportFlow, importFlow, snapshotFlow } from "./backupFlow";
import { Plus, Copy, X } from "lucide-react";
import { api, errText } from "../../lib/api";
import { BUILTIN, PREVIEW_BASE, TEMPLATE, type Mode, type Theme } from "../../lib/themes";
import { FONTS } from "../../lib/fonts";
import { GlassSection } from "./GlassSection";
type Tab = "general" | "appearance" | "editor" | "backup";
const TABS: { id: Tab; label: string }[] = [
  { id: "general", label: "General" },
  { id: "appearance", label: "Appearance" },
  { id: "editor", label: "Editor" },
  { id: "backup", label: "Backup" },
];

function Row({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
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

function Code({ children }: { children: React.ReactNode }) {
  return (
    <code className="rounded-chip border border-line bg-sunk px-1.5 py-0.5 font-mono text-[11.5px] text-ink2">
      {children}
    </code>
  );
}

function LinkExample({ code, children }: { code: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Code>{code}</Code>
      <span className="text-[12.5px] leading-snug text-ink3">{children}</span>
    </div>
  );
}

function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div role="radiogroup" className="flex rounded-input border border-line2 p-0.5 text-[13px]">
      {options.map((o) => (
        <button
          key={o.id}
          role="radio"
          aria-checked={value === o.id}
          onClick={() => onChange(o.id)}
          className={`rounded-chip px-3 py-1 transition-colors ${value === o.id ? "bg-ink text-paper" : "text-ink2 hover:text-ink"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const action = "flex items-center gap-2 rounded-input border border-line2 bg-surface px-3 py-1.5 text-[13px] font-medium transition-colors hover:bg-sunk";

function FontPicker({ title, hint, value, onChange }: { title: string; hint: string; value: string; onChange: (v: string) => void }) {
  const custom = value.startsWith("custom:");
  const box = "w-[220px] rounded-input border border-line2 bg-surface px-2.5 py-1.5 text-[13px] outline-none focus:border-accent";
  return (
    <Row title={title} hint={hint}>
      <div className="flex flex-col items-end gap-2">
        <select
          value={custom ? "custom" : value}
          onChange={(e) => onChange(e.target.value === "custom" ? "custom:" : e.target.value)}
          className={box}
        >
          {FONTS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
          <option value="custom">Custom…</option>
        </select>
        {custom && (
          <input
            value={value.slice(7)}
            onChange={(e) => onChange("custom:" + e.target.value)}
            placeholder="Font name, e.g. Inter"
            spellCheck={false}
            className={box}
          />
        )}
      </div>
    </Row>
  );
}

function Swatch({ t, selected, onPick, onDelete }: { t: Theme; selected: boolean; onPick: () => void; onDelete?: () => void }) {
  const c = { ...PREVIEW_BASE[t.mode], ...t.colors };
  return (
    <div className="relative">
      <button
        onClick={onPick}
        aria-pressed={selected}
        className={`block w-33 rounded-input border p-1.5 text-left transition-colors ${selected ? "border-accent" : "border-line2 hover:border-ink3"}`}
      >
        <span className="block h-14 rounded-chip p-2" style={{ background: c.paper, boxShadow: `inset 0 0 0 1px ${c.line}` }}>
          <span className="block h-4 w-3/4 rounded-[3px]" style={{ background: c.surface, boxShadow: `inset 0 0 0 1px ${c.line}` }} />
          <span className="mt-1.5 flex gap-1">
            <span className="h-2 w-6 rounded-full" style={{ background: c.accent }} />
            <span className="h-2 w-3 rounded-full opacity-60" style={{ background: c.ink }} />
          </span>
        </span>
        <span className="mt-1.5 block truncate px-0.5 text-[12.5px]">{t.name}</span>
      </button>
      {onDelete && (
        <button onClick={onDelete} title="Remove theme" className="absolute right-1.5 top-1.5 flex size-5 items-center justify-center rounded-full bg-surface text-ink3 shadow-[0_0_0_1px_var(--line-2)] hover:text-danger">
          <X size={12} />
        </button>
      )}
    </div>
  );
}

function ThemeSection() {
  const { settings, patchSettings, userThemes, notify } = useApp();
  const [folder, setFolder] = useState("");
  useEffect(() => { api.themesFolder().then(setFolder, () => {}); }, []);

  const all = [...BUILTIN, ...userThemes];

  const importIt = async () => {
    const f = await open({ multiple: false, title: "Choose a theme file", filters: [{ name: "Plank theme", extensions: ["json"] }] });
    if (typeof f !== "string") return;
    try {
      await api.importTheme(f);
      notify("Theme imported.");
    } catch (e) {
      notify(errText(e));
    }
  };
  const copyTemplate = async () => {
    await navigator.clipboard.writeText(JSON.stringify(TEMPLATE, null, 2));
    notify("Template copied. Save it as a .json file, edit it, then import it.");
  };
  const remove = async (t: Theme) => {
    try { await api.deleteTheme(t.file!); } catch (e) { notify(errText(e)); }
  };

  const group = (mode: Mode, key: "light_theme" | "dark_theme") => (
    <div className="border-b border-line py-4">
      <div className="text-[14px] font-medium">{mode === "light" ? "Light themes" : "Dark themes"}</div>
      <div className="mt-3 flex flex-wrap gap-3">
        {all.filter((t) => t.mode === mode).map((t) => (
          <Swatch key={t.id} t={t} selected={settings[key] === t.id} onPick={() => void patchSettings({ [key]: t.id })} onDelete={t.builtin ? undefined : () => void remove(t)} />
        ))}
      </div>
    </div>
  );

  return (
    <>
      {group("light", "light_theme")}
      {group("dark", "dark_theme")}
      <div className="py-4">
        <div className="text-[14px] font-medium">Your own themes</div>
        <div className="mt-0.5 break-all text-[12.5px] leading-snug text-ink3">Import a .json file, or drop it in <span className="font-mono text-[12px]">{folder}</span></div>
        <div className="mt-3 flex gap-2">
          <button onClick={() => void importIt()} className={action}><Plus size={14} /> Import theme…</button>
          <button onClick={() => void copyTemplate()} className={action}><Copy size={14} /> Copy template</button>
        </div>
      </div>
    </>
  );
}

export function SettingsWindow() {
  const { settings, patchSettings } = useApp();
  const [tab, setTab] = useState<Tab>("general");
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => void patchSettings({ [k]: v } as Partial<Settings>);

  const pickVault = async () => {
    const dir = await open({ directory: true, multiple: false, title: "Open a vault" });
    if (typeof dir === "string") await patchSettings({ last_vault: dir });
  };

  return (
    <div className="flex h-full bg-paper">
      <nav className="w-45 shrink-0 border-r border-line bg-side p-3">
        <h1 className="px-2.5 pb-3 pt-1 text-[15px] font-[650]">Settings</h1>
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            aria-current={tab === t.id}
            className={`mb-0.5 block w-full rounded-chip px-2.5 py-1.5 text-left text-[13.5px] ${tab === t.id ? "bg-surface font-medium shadow-[inset_0_0_0_1px_var(--line)]" : "text-ink2 hover:bg-sunk"}`}
          >
            {t.label}
          </button>
        ))}
      </nav>

      <main className="scroll min-w-0 flex-1 px-8 py-6">
        <h2 className="mb-1 text-[20px] font-[650] tracking-[-0.01em]">{TABS.find((t) => t.id === tab)!.label}</h2>

        {tab === "general" && (
          <>
            <Row title="Vault" hint={settings.last_vault ?? "No vault open"}>
              <button onClick={pickVault} className={action}><FolderOpen size={14} /> Change…</button>
            </Row>
            <Row title="Shortcuts" hint="Sidebar: Ctrl/Cmd+B. Editor mode: Ctrl/Cmd+/. Settings: Ctrl/Cmd+,. Close card: Esc.">
              <span />
            </Row>
          </>
        )}

        {tab === "appearance" && (
          <>
            <Row title="Mode" hint="System follows your operating system.">
              <Segmented<ThemePref>
                value={settings.theme}
                onChange={(v) => set("theme", v)}
                options={[{ id: "system", label: "System" }, { id: "light", label: "Light" }, { id: "dark", label: "Dark" }]}
              />
            </Row>
            <ThemeSection />
            <GlassSection />
            <FontPicker title="Interface font" hint="Menus, board, sidebar." value={settings.ui_font} onChange={(v) => set("ui_font", v)} />
            <FontPicker title="Writing font" hint="The page body in notes and cards. Custom needs a font installed on your computer." value={settings.write_font} onChange={(v) => set("write_font", v)} />
          </>
        )}

        {tab === "editor" && (
          <>
            <Row title="Open notes in" hint="You can switch any time with Ctrl/Cmd+/.">
              <Segmented
                value={settings.default_mode}
                onChange={(v) => set("default_mode", v)}
                options={[{ id: "block", label: "Blocks" }, { id: "source", label: "Markdown" }]}
              />
            </Row>
            <Row title="Text size" hint={`${settings.editor_font_size} px`}>
              <input
                type="range"
                min={14}
                max={22}
                step={1}
                value={settings.editor_font_size}
                onChange={(e) => set("editor_font_size", Number(e.target.value))}
                className="w-40 accent-accent"
                aria-label="Text size"
              />
            </Row>
            <div className="border-b border-line py-4 last:border-0">
              <div className="text-[14px] font-medium">Page links</div>
              <div className="mt-0.5 text-[12.5px] leading-snug text-ink3">
                Type <Code>[[</Code> in a note to open the page picker. Move with ↑ ↓, press Enter to link, or close the brackets yourself.
              </div>
              <div className="mt-3 grid gap-1.5">
                <LinkExample code="[[Page]]">Link to a page by name.</LinkExample>
                <LinkExample code="[[Page|Label]]">Show Label instead of the page name.</LinkExample>
                <LinkExample code="[[Folder/Page]]">Use the path when two pages share a name.</LinkExample>
                <LinkExample code="[[Page#Section]]">Keep a section reference in the link.</LinkExample>
              </div>
              <div className="mt-2.5 text-[12px] leading-snug text-ink3">
                Start with <Code>/</Code> to link from the vault root. You can also type a link by hand in Blocks or Markdown mode.
              </div>
            </div>
          </>
        )}

        {tab === "backup" && (
          <>
            <Row title="Export backup" hint="One zip with every note, card and folder. Open it again with Import.">
              <button onClick={() => void exportFlow()} className={action}><Download size={14} /> Export…</button>
            </Row>
            <Row title="Import backup" hint="Open it as a new vault, or merge into the current one. Merge never overwrites.">
              <button onClick={() => void importFlow()} className={action}><ArchiveRestore size={14} /> Import…</button>
            </Row>
            <Row title="Snapshot now" hint="Quick restore point kept inside the vault under .kanban/snapshots. The latest 20 are kept.">
              <button onClick={() => void snapshotFlow()} className={action}><Camera size={14} /> Snapshot</button>
            </Row>
          </>
        )}
      </main>
    </div>
  );
}
