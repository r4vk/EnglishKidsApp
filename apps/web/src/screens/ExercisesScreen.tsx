import type { BundleChapter, PublicWord } from "@ek/shared/public";
import { useEffect } from "react";
import { usePlayer } from "../audio/AudioProvider.js";
import { prefetchWords } from "../content.js";
import { EXERCISE_KINDS, type ExerciseKind, KIND_INFO } from "../engine/kinds.js";
import type { Progress } from "../progress.js";
import { Frame } from "../ui/Frame.js";
import { KindIcon } from "../ui/KindIcon.js";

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

export function ExercisesScreen({
  chapter,
  reserve,
  progress,
  onBack,
  onPick,
}: {
  chapter: BundleChapter;
  /** Distractors from other chapters this chapter may show; fetched together with it. */
  reserve: readonly PublicWord[];
  progress: Progress;
  onBack: () => void;
  onPick: (kind: ExerciseKind) => void;
}) {
  const player = usePlayer();
  useEffect(() => {
    void prefetchWords([...chapter.words, ...reserve], player);
  }, [chapter, reserve, player]);
  const done = progress[String(chapter.id)] ?? [];

  return (
    <Frame
      prompt="pick-exercise"
      onBack={onBack}
      extra={
        chapter.coverImageUrl && (
          <div className="sticker" style={{ padding: 3 }}>
            <img src={chapter.coverImageUrl} alt="" width={34} height={34} />
          </div>
        )
      }
    >
      <div className="menu">
        {EXERCISE_KINDS.map((kind) => {
          const isDone = done.includes(kind);
          return (
            <button
              type="button"
              key={kind}
              className={`sticker taped ex t-${KIND_INFO[kind].color}`}
              aria-label={KIND_LABEL[kind]}
              data-testid="exercise-card"
              data-kind={kind}
              data-done={String(isDone)}
              onClick={() => onPick(kind)}
            >
              <KindIcon kind={kind} />
              {isDone && (
                <span className="done-badge" aria-hidden="true">
                  ★
                </span>
              )}
            </button>
          );
        })}
      </div>
    </Frame>
  );
}
