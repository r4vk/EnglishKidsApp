import type { PublicWord } from "@ek/shared/public";
import { useEffect, useRef, useState } from "react";
import { usePlayer } from "../audio/AudioProvider.js";
import { buildYesNo } from "../engine/questions.js";
import { Icon } from "../ui/icons.js";
import { SpeakerButton } from "../ui/SpeakerButton.js";
import { ANSWER_PAUSE_MS, type ExerciseProps } from "./types.js";

/** Warm-up: a picture and a spoken word — does it match? Half of the pairs are deliberately wrong. */
export function YesNoExercise({ round, pool, introDone, onCorrect, onWrong, onRoundDone, rng }: ExerciseProps) {
  const target = round[0] as PublicWord;
  const player = usePlayer();
  const [question] = useState(() => buildYesNo(target, pool, rng));
  const [solved, setSolved] = useState<boolean | null>(null);
  const [oops, setOops] = useState<boolean | null>(null);
  const locked = useRef(false);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    if (introDone) void player.play(question.shown.audioUrl);
  }, [introDone, player, question.shown.audioUrl]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const judge = (says: boolean) => {
    if (locked.current) return;
    if (says === question.matches) {
      locked.current = true;
      setSolved(says);
      onCorrect(target.id);
      timers.current.push(window.setTimeout(() => onRoundDone([target.id]), ANSWER_PAUSE_MS));
    } else {
      onWrong(target.id);
      setOops(says);
      timers.current.push(window.setTimeout(() => setOops((o) => (o === says ? null : o)), 500));
    }
  };

  const cls = (value: boolean) =>
    [
      solved === value ? "ok-mark" : "",
      solved !== null && solved !== value ? "faded" : "",
      oops === value ? "oops" : "",
    ]
      .join(" ")
      .trim();

  return (
    <div className="play yes-no" data-testid="exercise" data-kind="yes-no">
      <div className="yes-no-top">
        <div
          className="sticker taped prompt-card p-img tilt-l"
          data-stimulus
          data-word-id={target.id}
          data-matches={String(question.matches)}
        >
          <img src={target.imageUrl} alt="" />
        </div>
        <SpeakerButton url={question.shown.audioUrl} size="var(--speaker-small)" wordId={question.shown.id} />
      </div>
      <div className="yes-no-answers">
        <button type="button" className={`sticker judge yes ${cls(true)}`} aria-label="Tak" onClick={() => judge(true)}>
          <Icon name="yes" />
        </button>
        <button
          type="button"
          className={`sticker judge no ${cls(false)}`}
          aria-label="Nie"
          onClick={() => judge(false)}
        >
          <Icon name="no" />
        </button>
      </div>
    </div>
  );
}
