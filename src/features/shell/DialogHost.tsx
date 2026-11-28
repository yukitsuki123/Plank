import { useEffect, useRef } from "react";
import { closeDialog, useDialog, type DialogButton } from "../../store/dialog";
import { useApp } from "../../store/app";

const btn: Record<NonNullable<DialogButton["variant"]>, string> = {
  primary: "bg-ink text-paper hover:opacity-90",
  danger: "bg-danger text-white hover:opacity-90",
  plain: "text-ink2 hover:bg-sunk",
};

export function DialogHost() {
  const cfg = useDialog((s) => s.cfg);
  const ref = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (cfg && !d.open) {
      d.showModal();
      input.current?.focus();
      input.current?.select();
    }
    if (!cfg && d.open) d.close();
  }, [cfg]);

  const finish = (id: string) => closeDialog({ id, value: input.current?.value ?? "" });
  const primary = cfg?.buttons.find((b) => b.variant === "primary" || b.variant === "danger");

  return (
    <dialog
      ref={ref}
      className="sheet"
      onCancel={(e) => { e.preventDefault(); closeDialog(null); }}
      onKeyDown={(e) => {
        if (e.key === "Enter" && cfg?.input && primary) { e.preventDefault(); finish(primary.id); }
      }}
    >
      {cfg && (
        <div className="p-5">
          <h2 className="text-[15px] font-[650] leading-snug">{cfg.title}</h2>
          {cfg.body && <p className="mt-1.5 text-[13px] leading-relaxed text-ink2">{cfg.body}</p>}
          {cfg.input && (
            <input
              ref={input}
              defaultValue={cfg.input.initial ?? ""}
              placeholder={cfg.input.placeholder}
              spellCheck={false}
              className="mt-3.5 w-full rounded-input border border-line2 bg-paper px-2.5 py-1.5 text-[14px] outline-none focus:border-accent"
            />
          )}
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            {cfg.buttons.map((b) => (
              <button
                key={b.id}
                onClick={() => finish(b.id)}
                className={`rounded-input px-3 py-1.5 text-[13px] font-medium transition-colors ${btn[b.variant ?? "plain"]}`}
              >
                {b.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </dialog>
  );
}

export function Toast() {
  const toast = useApp((s) => s.toast);
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-5 z-50 flex justify-center">
      {toast && (
        <div
          key={toast.id}
          role="status"
          className="max-w-[min(480px,90vw)] rounded-input border border-line2 bg-surface px-3.5 py-2 text-[13px] shadow-[0_6px_24px_rgb(0_0_0/0.14)] transition-[opacity,transform] duration-200 starting:translate-y-2 starting:opacity-0"
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
