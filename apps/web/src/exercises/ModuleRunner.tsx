import type { PublicWord } from "@ek/shared/public";
import { type ComponentType, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePlayer } from "../audio/AudioProvider.js";
import { PROMPTS } from "../audio/prompts.js";
import { sfx } from "../audio/sfx.js";
import { type ExerciseKind, KIND_INFO, type KindInfo } from "../engine/kinds.js";
import { completeRound, createModule, isDone, markWrong, nextRound } from "../engine/module.js";
import type { WordPool } from "../engine/questions.js";
import type { Rng } from "../engine/random.js";
import { BLOCK_WORDS } from "../engine/selection.js";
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
  /** Every word of the chosen chapters (see sessionWords); each must be answered once without a mistake. */
  words: readonly PublicWord[];
  /** The chapters these words come from: each gets a star for every kind the session used. */
  chapterIds: readonly number[];
  /** Kinds to mix, in menu order; one kind is a plain module. */
  kinds: readonly ExerciseKind[];
  /** Prefetched words from other chapters; the only source of outside distractors. */
  reserve: readonly PublicWord[];
  progress: ProgressStore;
  onDone: () => void;
  onBack: () => void;
  rng?: Rng;
};

/**
 * Runs one session: the queue and the 100% rule (spec 6.2), the instruction, feedback sounds and the stars.
 * With several kinds, every block of about BLOCK_WORDS words uses the next kind, introduced by its instruction.
 */
export function ModuleRunner({
  words,
  chapterIds,
  kinds,
  reserve,
  progress,
  onDone,
  onBack,
  rng = Math.random,
}: Props) {
  const player = usePlayer();
  const narrow = useNarrow();
  const [state, setState] = useState(() =>
    createModule(
      words.map((w) => w.id),
      rng,
    ),
  );
  const [roundNo, setRoundNo] = useState(0);
  // Which block of the session this is, and how many words it has asked so far.
  const [block, setBlock] = useState({ no: 0, asked: 0 });
  const [introDone, setIntroDone] = useState(false);
  const finished = useRef(false);
  const used = useRef(new Set<ExerciseKind>());

  const kind = kinds[block.no % kinds.length] as ExerciseKind;
  const info = KIND_INFO[kind];
  const over = isDone(state);
  if (!over) used.current.add(kind); // a block that begins as the last word is answered never really starts
  const byId = useMemo(() => new Map(words.map((w) => [w.id, w])), [words]);
  const pool = useMemo<WordPool>(() => ({ chapter: words, others: reserve }), [words, reserve]);
  const size = info.mechanic === "match" ? (narrow ? 3 : 4) : 1;
  const roundIds = nextRound(state, size);
  const round = roundIds.map((id) => byId.get(id)).filter((w): w is PublicWord => !!w);
  const passed = state.passed.map((id) => byId.get(id)).filter((w): w is PublicWord => !!w);

  // Each block starts with its instruction (keyed by block, as two kinds may share one instruction).
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new block, not a new render, replays the prompt
  useEffect(() => {
    if (over) return;
    let live = true;
    setIntroDone(false);
    void player.play(PROMPTS[info.prompt]).finally(() => {
      if (live) setIntroDone(true);
    });
    return () => {
      live = false;
    };
  }, [player, block.no]);

  useEffect(() => {
    if (isDone(state) && !finished.current) {
      finished.current = true;
      for (const id of chapterIds) for (const k of used.current) progress.markDone(id, k);
      onDone();
    }
  }, [state, progress, chapterIds, onDone]);

  const onCorrect = useCallback(() => sfx(player.context, "ok"), [player]);
  const onWrong = useCallback(
    (wordId: number) => {
      setState((s) => markWrong(s, wordId));
      sfx(player.context, "oops");
    },
    [player],
  );
  const asked = round.length;
  const many = kinds.length > 1;
  const onRoundDone = useCallback(
    (shownIds: number[]) => {
      setState((s) => completeRound(s, shownIds));
      setRoundNo((n) => n + 1);
      if (many)
        setBlock((b) =>
          b.asked + asked >= BLOCK_WORDS ? { no: b.no + 1, asked: 0 } : { ...b, asked: b.asked + asked },
        );
    },
    [many, asked],
  );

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
