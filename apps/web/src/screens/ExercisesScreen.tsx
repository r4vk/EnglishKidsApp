import type { BundleChapter, PublicWord } from "@ek/shared/public";
import { useEffect, useState } from "react";
import { usePlayer } from "../audio/AudioProvider.js";
import { prefetchWords } from "../content.js";
import { EXERCISE_KINDS, type ExerciseKind, KIND_INFO } from "../engine/kinds.js";
import { kindsDone, toggleKind } from "../engine/selection.js";
import type { Progress } from "../progress.js";
import { Frame } from "../ui/Frame.js";
import { GoButton } from "../ui/GoButton.js";
import { KindIcon } from "../ui/KindIcon.js";
import { useToggleGuard } from "../ui/useToggleGuard.js";

/** Accessible names for screen readers and tests; never shown to the child. */
export const KIND_LABEL: Record<ExerciseKind, string> = {
  "yes-no": "Zgadza się?",
  "snd-img": "Posłuchaj i wybierz obrazek",
  "img-txt": "Obrazek i napis",
  "snd-txt": "Posłuchaj i wybierz napis",
  "txt-img": "Napis i obrazek",
  "img-snd": "Obrazek i wymowa",
  "txt-snd": "Napis i wymowa",
  "match-img-txt": "Połącz obrazki z napisami",
  "match-img-snd": "Połącz obrazki z wymową",
};

/** Tap any number of exercise kinds, then ▶: the session mixes them over the chosen chapters' words. */
export function ExercisesScreen({
  chapters,
  reserve,
  progress,
  initial,
  onBack,
  onStart,
}: {
  chapters: readonly BundleChapter[];
  /** Distractors from other chapters this session may show; fetched together with it. */
  reserve: readonly PublicWord[];
  progress: Progress;
  initial: readonly ExerciseKind[];
  onBack: () => void;
  onStart: (kinds: ExerciseKind[]) => void;
}) {
  const player = usePlayer();
  const guard = useToggleGuard<ExerciseKind>();
  const [selected, setSelected] = useState<ExerciseKind[]>(() => [...initial]);
  useEffect(() => {
    void prefetchWords([...chapters.flatMap((c) => c.words), ...reserve], player);
  }, [chapters, reserve, player]);
  const done = kindsDone(
    progress,
    chapters.map((c) => c.id),
  );

  return (
    <Frame
      prompt="pick-exercise"
      onBack={onBack}
      extra={chapters.map(
        (c) =>
          c.coverImageUrl && (
            <div key={c.id} className="sticker" style={{ padding: 3 }}>
              <img src={c.coverImageUrl} alt="" width={34} height={34} />
            </div>
          ),
      )}
    >
      <div className="menu">
        {EXERCISE_KINDS.map((kind) => {
          const isDone = done.includes(kind);
          const on = selected.includes(kind);
          return (
            <button
              type="button"
              key={kind}
              className={`sticker taped ex t-${KIND_INFO[kind].color}${on ? " picked" : ""}`}
              aria-label={KIND_LABEL[kind]}
              aria-pressed={on}
              data-testid="exercise-card"
              data-kind={kind}
              data-done={String(isDone)}
              onClick={() => guard(kind, () => setSelected((s) => toggleKind(s, kind)))}
            >
              <KindIcon kind={kind} />
              {isDone && (
                <span className="done-badge" aria-hidden="true">
                  ★
                </span>
              )}
              {on && (
                <span className="pick-badge" aria-hidden="true">
                  ✓
                </span>
              )}
            </button>
          );
        })}
      </div>
      {selected.length > 0 && <GoButton label="Zaczynamy" onClick={() => onStart(selected)} />}
    </Frame>
  );
}
