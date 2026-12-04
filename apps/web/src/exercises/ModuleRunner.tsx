import type { BundleChapter, PublicWord } from "@ek/shared/public";
import { type ComponentType, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePlayer } from "../audio/AudioProvider.js";
import { PROMPTS } from "../audio/prompts.js";
import { sfx } from "../audio/sfx.js";
import { type ExerciseKind, KIND_INFO, type KindInfo } from "../engine/kinds.js";
import { completeRound, createModule, isDone, markWrong, nextRound } from "../engine/module.js";
import type { WordPool } from "../engine/questions.js";
import type { Rng } from "../engine/random.js";
import type { ProgressStore } from "../progress.js";
import { Frame } from "../ui/Frame.js";
import { useNarrow } from "../ui/useNarrow.js";
import { ChoiceExercise } from "./ChoiceExercise.js";
import { MatchExercise } from "./MatchExercise.js";
import type { ExerciseProps } from "./types.js";
import { YesNoExercise } from "./YesNoExercise.js";

/** Exercise component per mechanic; new kinds plug in here (spec 6.3). */
const MECHANICS: Record<KindInfo["mechanic"], ComponentType<ExerciseProps>> = {
  choice: ChoiceExercise,
  "yes-no": YesNoExercise,
  match: MatchExercise,
};

type Props = {
  chapter: BundleChapter;
  kind: ExerciseKind;
  /** Prefetched words from other chapters; the only source of outside distractors. */
  reserve: readonly PublicWord[];
  progress: ProgressStore;
  onDone: () => void;
  onBack: () => void;
  rng?: Rng;
};

/** Runs one module: the queue and the 100% rule (spec 6.2), the instruction, feedback sounds and the star. */
export function ModuleRunner({ chapter, kind, reserve, progress, onDone, onBack, rng = Math.random }: Props) {
  const info = KIND_INFO[kind];
  const player = usePlayer();
  const narrow = useNarrow();
  const [state, setState] = useState(() =>
    createModule(
      chapter.words.map((w) => w.id),
      rng,
    ),
  );
  const [roundNo, setRoundNo] = useState(0);
  const [introDone, setIntroDone] = useState(false);
  const finished = useRef(false);

  const byId = useMemo(() => new Map(chapter.words.map((w) => [w.id, w])), [chapter]);
  const pool = useMemo<WordPool>(() => ({ chapter: chapter.words, others: reserve }), [chapter, reserve]);
  const size = info.mechanic === "match" ? (narrow ? 3 : 4) : 1;
  const roundIds = nextRound(state, size);
  const round = roundIds.map((id) => byId.get(id)).filter((w): w is PublicWord => !!w);
  const passed = state.passed.map((id) => byId.get(id)).filter((w): w is PublicWord => !!w);

  useEffect(() => {
    let live = true;
    void player.play(PROMPTS[info.prompt]).finally(() => {
      if (live) setIntroDone(true);
    });
    return () => {
      live = false;
    };
  }, [player, info.prompt]);

  useEffect(() => {
    if (isDone(state) && !finished.current) {
      finished.current = true;
      progress.markDone(chapter.id, kind);
      onDone();
    }
  }, [state, progress, chapter.id, kind, onDone]);

  const onCorrect = useCallback(() => sfx(player.context, "ok"), [player]);
  const onWrong = useCallback(
    (wordId: number) => {
      setState((s) => markWrong(s, wordId));
      sfx(player.context, "oops");
    },
    [player],
  );
  const onRoundDone = useCallback((shownIds: number[]) => {
    setState((s) => completeRound(s, shownIds));
    setRoundNo((n) => n + 1);
  }, []);

  const Exercise = MECHANICS[info.mechanic];
  return (
    <Frame
      onBack={onBack}
      prompt={info.prompt}
      autoPrompt={false}
      progress={{ done: state.passed.length, total: state.total }}
    >
      {!isDone(state) && (
        <Exercise
          key={roundNo}
          kind={kind}
          round={round}
          pool={pool}
          passed={passed}
          introDone={introDone}
          onCorrect={onCorrect}
          onWrong={onWrong}
          onRoundDone={onRoundDone}
          rng={rng}
        />
      )}
    </Frame>
  );
}
