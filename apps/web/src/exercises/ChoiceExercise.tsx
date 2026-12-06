import type { PublicWord } from "@ek/shared/public";
import { useEffect, useRef, useState } from "react";
import { usePlayer } from "../audio/AudioProvider.js";
import { KIND_INFO } from "../engine/kinds.js";
import { buildChoice } from "../engine/questions.js";
import { Icon } from "../ui/icons.js";
import { SpeakerButton } from "../ui/SpeakerButton.js";
import { ANSWER_PAUSE_MS, type ExerciseProps } from "./types.js";

/** One mechanism, six directions: show one form of a word, the child picks the matching other form. */
export function ChoiceExercise({ kind, round, pool, introDone, onCorrect, onWrong, onRoundDone, rng }: ExerciseProps) {
  const info = KIND_INFO[kind];
  const target = round[0] as PublicWord;
  const player = usePlayer();
  const [question] = useState(() => buildChoice(kind, target, pool, info.answer === "snd" ? 3 : 4, rng));
  const [solved, setSolved] = useState(false);
  const [oops, setOops] = useState<number | null>(null);
  const [heard, setHeard] = useState<number | null>(null);
  // Sound → picture only: after a mistake, "abc" under the speaker can show how the word is written.
  const hints = kind === "snd-img";
  const [hint, setHint] = useState<"none" | "offered" | "shown">("none");
  const locked = useRef(false);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    if (introDone && info.stimulus === "snd") void player.play(target.audioUrl);
  }, [introDone, info.stimulus, player, target.audioUrl]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const pick = (w: PublicWord) => {
    if (locked.current) return;
    if (w.id === target.id) {
      locked.current = true;
      setSolved(true);
      onCorrect(target.id);
      timers.current.push(window.setTimeout(() => onRoundDone([target.id]), ANSWER_PAUSE_MS));
    } else {
      onWrong(target.id);
      if (hints) setHint((h) => (h === "none" ? "offered" : h));
      setOops(w.id);
      timers.current.push(window.setTimeout(() => setOops((o) => (o === w.id ? null : o)), 500));
    }
  };

  const state = (w: PublicWord) =>
    [
      solved && w.id === target.id ? "ok-mark" : "",
      solved && w.id !== target.id ? "faded" : "",
      oops === w.id ? "oops" : "",
    ]
      .join(" ")
      .trim();

  return (
    <div className="play" data-testid="exercise" data-kind={kind}>
      {info.stimulus === "snd" && (
        <div className="stimulus-col">
          <SpeakerButton url={target.audioUrl} size="var(--stimulus)" wordId={target.id} stimulus />
          {hint === "offered" && (
            <button
              type="button"
              className="sticker hint-btn"
              aria-label="Pokaż napis"
              onClick={() => setHint("shown")}
            >
              abc
            </button>
          )}
          {hint === "shown" && <span className="sticker hint-word">{target.text}</span>}
        </div>
      )}
      {info.stimulus === "img" && (
        <div className="sticker prompt-card p-img tilt-l" data-stimulus data-word-id={target.id}>
          <img src={target.imageUrl} alt="" />
        </div>
      )}
      {info.stimulus === "txt" && (
        <div className="sticker prompt-card p-txt tilt-l" data-stimulus data-word-id={target.id}>
          <span className="word">{target.text}</span>
        </div>
      )}

      {info.answer === "snd" ? (
        <div className="sound-rows">
          {question.options.map((w) => (
            <div className="sound-row" key={w.id}>
              <SpeakerButton
                url={w.audioUrl}
                size="var(--speaker-small)"
                heard={heard === w.id}
                onPlay={() => setHeard(w.id)}
              />
              <button
                type="button"
                className={`sticker check ${state(w)}`}
                aria-label="Wybierz"
                data-option
                data-word-id={w.id}
                onClick={() => pick(w)}
              >
                <Icon name="yes" />
              </button>
            </div>
          ))}
        </div>
      ) : (
        <div className="options">
          {question.options.map((w, i) => (
            <button
              type="button"
              key={w.id}
              className={`sticker option ${state(w)}`}
              aria-label={`Odpowiedź ${i + 1}`}
              data-option
              data-word-id={w.id}
              onClick={() => pick(w)}
            >
              {info.answer === "img" ? <img src={w.imageUrl} alt="" /> : <span className="word">{w.text}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
