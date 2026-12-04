import { type ReactNode, useEffect } from "react";
import { usePlayer } from "../audio/AudioProvider.js";
import { PROMPTS } from "../audio/prompts.js";
import type { PromptId } from "../engine/kinds.js";
import { Icon } from "./icons.js";
import { ProgressDots } from "./ProgressDots.js";

type Props = {
  onBack?: () => void;
  /** Polish instruction: repeated by the speech-bubble button and, unless `autoPrompt` is false, played on mount. */
  prompt?: PromptId;
  autoPrompt?: boolean;
  progress?: { done: number; total: number };
  extra?: ReactNode;
  children: ReactNode;
};

/** The notebook page every child screen sits on: back on the left, progress and "repeat" on the right. */
export function Frame({ onBack, prompt, autoPrompt = true, progress, extra, children }: Props) {
  const player = usePlayer();
  useEffect(() => {
    if (prompt && autoPrompt) void player.play(PROMPTS[prompt]);
  }, [prompt, autoPrompt, player]);

  return (
    <div className="screen">
      <div className="bar">
        {onBack && (
          <button type="button" className="icon-btn" aria-label="Wstecz" onClick={onBack}>
            <Icon name="back" />
          </button>
        )}
        <div className="bar-right">
          {progress && <ProgressDots {...progress} />}
          {extra}
          {prompt && (
            <button
              type="button"
              className="icon-btn"
              aria-label="Powtórz polecenie"
              onClick={() => void player.play(PROMPTS[prompt])}
            >
              <Icon name="bubble" />
            </button>
          )}
        </div>
      </div>
      <div className="body">{children}</div>
    </div>
  );
}
