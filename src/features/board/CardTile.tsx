import { forwardRef, type HTMLAttributes } from "react";
import { CalendarDays } from "lucide-react";
import type { CardSummary } from "../../lib/types";
import { dueLabel, initials, money } from "../../lib/util";
import { ProgressBar } from "./ProgressBar";

interface Props extends HTMLAttributes<HTMLDivElement> {
  card: CardSummary;
  selected?: boolean;
  floating?: boolean;
  ghost?: boolean;
}

export const CardTile = forwardRef<HTMLDivElement, Props>(function CardTile(
  { card, selected, floating, ghost, className = "", ...rest },
  ref,
) {
  const due = card.due ? dueLabel(card.due, card.due_time) : null;
  const complete = card.total > 0 && card.done === card.total;
  return (
    <div
      ref={ref}
      role="button"
      tabIndex={0}
      {...rest}
      className={`block w-full rounded-card border bg-surface p-3 text-left transition-[opacity,border-color] duration-150 ${
        selected ? "border-accent" : "border-line hover:border-line2"
      } ${floating ? "shadow-[0_10px_30px_rgb(0_0_0/0.22)]" : ""} ${ghost ? "opacity-35" : ""} ${className}`}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-[14px] font-medium leading-snug [overflow-wrap:anywhere]">{card.title}</span>
        {card.tags[0] && (
          <span className="mt-px shrink-0 rounded-chip bg-hue-bg px-1.5 py-0.5 text-[11px] font-medium text-hue">{card.tags[0]}</span>
        )}
      </div>

      {card.value !== null && (
        <div className="mt-2 text-[19px] font-[650] leading-none tracking-[-0.01em] [font-variant-numeric:tabular-nums]">{money(card.value)}</div>
      )}

      {card.total > 0 && (
        <div className="mt-3 flex items-center gap-2.5">
          <ProgressBar segments={card.segments} total={card.total} done={card.done} />
          <span className={`shrink-0 text-[11.5px] [font-variant-numeric:tabular-nums] ${complete ? "text-done" : "text-ink3"}`}>
            {card.done}/{card.total}
          </span>
        </div>
      )}

      {(card.owner || due) && (
        <div className="mt-3 flex items-center justify-between text-[12px] text-ink3">
          {card.owner ? (
            <span title={card.owner} className="rounded-chip bg-hue-bg px-1.5 py-0.5 text-[11px] font-semibold text-hue">{initials(card.owner)}</span>
          ) : <span />}
          {due && (
            <span className={`flex items-center gap-1 ${due.overdue && !complete ? "text-danger" : ""}`}>
              <CalendarDays size={12} /> {due.text}
            </span>
          )}
        </div>
      )}
    </div>
  );
});
