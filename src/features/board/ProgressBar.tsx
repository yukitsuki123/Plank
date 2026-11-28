/** One segment per leaf todo. Real data, not decoration. */
export function ProgressBar({ segments, total, done }: { segments: boolean[]; total: number; done: number }) {
  if (total === 0) return null;
  const complete = done === total;
  const fill = complete ? "bg-done" : "bg-hue";
  const label = `${done} of ${total} done`;

  if (total > 16) {
    return (
      <div role="img" aria-label={label} className="h-1 w-full overflow-hidden rounded-full bg-line">
        <div className={`h-full rounded-full ${fill}`} style={{ width: `${(done / total) * 100}%` }} />
      </div>
    );
  }
  return (
    <div role="img" aria-label={label} className="flex h-1 w-full gap-[2px]">
      {segments.map((on, i) => (
        <span key={i} className={`h-full flex-1 rounded-[1.5px] ${on ? fill : "bg-line"}`} />
      ))}
    </div>
  );
}
