import { Icon } from "./icons.js";

/** The big ▶ that moves on once something is chosen. */
export function GoButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="speaker go-btn" aria-label={label} onClick={onClick}>
      <Icon name="play" />
    </button>
  );
}
