import { useEffect } from "react";
import { usePlayer } from "../audio/AudioProvider.js";
import { PROMPTS } from "../audio/prompts.js";
import { sfx } from "../audio/sfx.js";
import { Icon } from "../ui/icons.js";

/** How long the fanfare plays before "Brawo!" starts. */
export const FANFARE_MS = 700;

/** Reward: a fanfare, then "Brawo!", a star sticker pops onto the page, then again / back to the exercise menu. */
export function DoneScreen({ onAgain, onHome }: { onAgain: () => void; onHome: () => void }) {
  const player = usePlayer();
  useEffect(() => {
    sfx(player.context, "fanfare");
    // Cleared on leaving, so Brawo never plays over the next screen.
    const timer = window.setTimeout(() => void player.play(PROMPTS.bravo), FANFARE_MS);
    return () => clearTimeout(timer);
  }, [player]);

  return (
    <div className="screen">
      <div className="body" style={{ flexDirection: "column", gap: 28 }}>
        <div className="sticker taped bravo" data-testid="bravo">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5L2.6 9.4l6.5-.9z"
              fill="#ffd23f"
              stroke="#1d3557"
              strokeWidth="1.3"
              strokeLinejoin="round"
            />
          </svg>
        </div>
        <div style={{ display: "flex", gap: 28 }}>
          <button type="button" className="sticker big-btn" aria-label="Jeszcze raz" onClick={onAgain}>
            <Icon name="again" />
          </button>
          <button type="button" className="sticker big-btn" aria-label="Ćwiczenia" onClick={onHome}>
            <Icon name="home" />
          </button>
        </div>
      </div>
    </div>
  );
}
