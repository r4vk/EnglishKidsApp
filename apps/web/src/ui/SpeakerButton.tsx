import type { CSSProperties } from "react";
import { usePlayer } from "../audio/AudioProvider.js";
import { Icon } from "./icons.js";

type Props = {
  url: string;
  size: number | string;
  wordId?: number;
  heard?: boolean;
  onPlay?: () => void;
  className?: string;
  style?: CSSProperties;
  /** Marks the question's stimulus for end-to-end tests. */
  stimulus?: boolean;
};

/** Orange speaker: tapping plays the word (the sound form is always orange). */
export function SpeakerButton({ url, size, wordId, heard, onPlay, className, style, stimulus }: Props) {
  const player = usePlayer();
  return (
    <button
      type="button"
      className={["speaker", heard ? "heard" : "", className ?? ""].join(" ").trim()}
      style={{ width: size, height: size, ...style }}
      aria-label="Posłuchaj"
      data-word-id={wordId}
      data-stimulus={stimulus || undefined}
      onClick={() => {
        onPlay?.();
        void player.play(url);
      }}
    >
      <Icon name="spk" />
    </button>
  );
}
