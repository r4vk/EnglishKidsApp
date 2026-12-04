import type { ContentBundle } from "@ek/shared/public";
import { chapterStars, type Progress } from "../progress.js";
import { Frame } from "../ui/Frame.js";

const TILTS = ["tilt-l", "tilt-r", "tilt-s"];

export function Stars({ count }: { count: number }) {
  return (
    <span className="stars" role="img" aria-label={`${count} z 5 gwiazdek`}>
      {"★".repeat(count)}
      <span className="off">{"☆".repeat(5 - count)}</span>
    </span>
  );
}

export function ChaptersScreen({
  bundle,
  progress,
  onOpen,
}: {
  bundle: ContentBundle;
  progress: Progress;
  onOpen: (chapterId: number) => void;
}) {
  return (
    <Frame prompt="pick-chapter">
      <div className="chapters">
        {bundle.chapters.map((ch, i) => (
          <button
            type="button"
            key={ch.id}
            className={`sticker taped chapter ${TILTS[i % TILTS.length]}`}
            aria-label={`Rozdział ${ch.number}`}
            onClick={() => onOpen(ch.id)}
          >
            {ch.coverImageUrl && <img src={ch.coverImageUrl} alt="" />}
            <span className="hand num">{ch.number}</span>
            <Stars count={chapterStars(progress, ch.id)} />
          </button>
        ))}
      </div>
    </Frame>
  );
}
