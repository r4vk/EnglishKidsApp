import type { ContentBundle } from "@ek/shared/public";
import { useState } from "react";
import { usePlayer } from "../audio/AudioProvider.js";
import { sfx } from "../audio/sfx.js";
import { toggleChapter } from "../engine/selection.js";
import { chapterStars, type Progress } from "../progress.js";
import { Frame } from "../ui/Frame.js";
import { GoButton } from "../ui/GoButton.js";
import { useToggleGuard } from "../ui/useToggleGuard.js";

const TILTS = ["tilt-l", "tilt-r", "tilt-s"];
/** How long a refused sticker shakes. */
const SHAKE_MS = 450;

export function Stars({ count }: { count: number }) {
  return (
    <span className="stars" role="img" aria-label={`${count} z 5 gwiazdek`}>
      {"★".repeat(count)}
      <span className="off">{"☆".repeat(5 - count)}</span>
    </span>
  );
}

/** Tap chapters to mark them (up to 3), then ▶. The last choice comes back marked. */
export function ChaptersScreen({
  bundle,
  progress,
  initial,
  onNext,
}: {
  bundle: ContentBundle;
  progress: Progress;
  initial: readonly number[];
  onNext: (chapterIds: number[]) => void;
}) {
  const player = usePlayer();
  const guard = useToggleGuard<number>();
  const [selected, setSelected] = useState(() => initial.filter((id) => bundle.chapters.some((c) => c.id === id)));
  const [refused, setRefused] = useState<number | null>(null);

  const tap = (id: number) =>
    guard(id, () => {
      const next = toggleChapter(selected, id);
      if (next) {
        setSelected(next);
        return;
      }
      sfx(player.context, "oops");
      setRefused(id);
      window.setTimeout(() => setRefused((r) => (r === id ? null : r)), SHAKE_MS);
    });

  return (
    <Frame prompt="pick-chapter">
      <div className="chapters">
        {bundle.chapters.map((ch, i) => {
          const on = selected.includes(ch.id);
          return (
            <button
              type="button"
              key={ch.id}
              className={`sticker taped chapter ${TILTS[i % TILTS.length]}${on ? " picked" : ""}${refused === ch.id ? " oops" : ""}`}
              aria-label={`Rozdział ${ch.number}`}
              aria-pressed={on}
              onClick={() => tap(ch.id)}
            >
              {ch.coverImageUrl && <img src={ch.coverImageUrl} alt="" />}
              <span className="hand num">{ch.number}</span>
              <Stars count={chapterStars(progress, ch.id)} />
              {on && (
                <span className="pick-badge" aria-hidden="true">
                  ✓
                </span>
              )}
            </button>
          );
        })}
      </div>
      {selected.length > 0 && <GoButton label="Dalej" onClick={() => onNext(selected)} />}
    </Frame>
  );
}
