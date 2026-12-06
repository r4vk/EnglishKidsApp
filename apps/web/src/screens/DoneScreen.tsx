import { useEffect } from "react";
import { usePlayer } from "../audio/AudioProvider.js";
import { PROMPTS } from "../audio/prompts.js";
import { sfx } from "../audio/sfx.js";
import type { SessionResult } from "../exercises/ModuleRunner.js";
import { Icon } from "../ui/icons.js";
import { SpeakerButton } from "../ui/SpeakerButton.js";

/** How long the fanfare plays before "Brawo!" starts. */
export const FANFARE_MS = 700;

type Props = { result: SessionResult; onAgain: () => void; onHome: () => void };

/**
 * End of a session. Without a mistake: a fanfare, then "Brawo!", and a star sticker pops onto the page. After
 * mistakes: "Brawo!" alone, no star. Always how many words went right the first time, the words to repeat (picture,
 * text, speaker), then again / back to the exercise menu.
 */
export function DoneScreen({ result, onAgain, onHome }: Props) {
  const player = usePlayer();
  const perfect = result.missed.length === 0;
  useEffect(() => {
    if (!perfect) {
      void player.play(PROMPTS.bravo);
      return;
    }
    sfx(player.context, "fanfare");
    // Cleared on leaving, so Brawo never plays over the next screen.
    const timer = window.setTimeout(() => void player.play(PROMPTS.bravo), FANFARE_MS);
    return () => clearTimeout(timer);
  }, [player, perfect]);

  return (
    <div className="screen">
      <div className="body done-body" data-testid="done">
        {perfect && <Star />}
        <div
          className="sticker score"
          role="img"
          aria-label={`${result.firstTry} z ${result.total} za pierwszym razem`}
        >
          <Icon name="yes" />
          <span>
            {result.firstTry} / {result.total}
          </span>
        </div>
        <div style={{ display: "flex", gap: 28 }}>
          <button type="button" className="sticker big-btn" aria-label="Jeszcze raz" onClick={onAgain}>
            <Icon name="again" />
          </button>
          <button type="button" className="sticker big-btn" aria-label="Ćwiczenia" onClick={onHome}>
            <Icon name="home" />
          </button>
        </div>
        {!perfect && (
          <ul className="repeat-list" aria-label="Do powtórki">
            {result.missed.map((w) => (
              <li key={w.id} className="sticker repeat-item">
                <img src={w.imageUrl} alt="" />
                <span className="word">{w.text}</span>
                <SpeakerButton url={w.audioUrl} size="var(--speaker-small)" />
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function Star() {
  return (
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
  );
}
