/** Words passed so far: dots for short modules, a pencil bar for long ones. */
export function ProgressDots({ done, total }: { done: number; total: number }) {
  const label = `${done} z ${total}`;
  if (total > 10) {
    return (
      <div className="pencil-bar" role="img" aria-label={label}>
        <i style={{ width: `${(done / Math.max(total, 1)) * 100}%` }} />
      </div>
    );
  }
  return (
    <div className="dots" role="img" aria-label={label}>
      {Array.from({ length: total }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: fixed-length decorative list
        <i key={i} className={i < done ? "on" : undefined} />
      ))}
    </div>
  );
}
