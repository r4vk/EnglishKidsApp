import type { PublicWord } from "@ek/shared/public";
import { type ComponentType, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePlayer } from "../audio/AudioProvider.js";
import { PROMPTS } from "../audio/prompts.js";
import { sfx } from "../audio/sfx.js";
import { type ExerciseKind, KIND_INFO, type KindInfo } from "../engine/kinds.js";
import { afterRound, planSession, type Round } from "../engine/plan.js";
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

/** How the session went, for the summary on the reward screen. */
export type SessionResult = {
  /** Words the session asked. */
  total: number;
  /** Of them, answered right without a single mistake. */
  firstTry: number;
  /** Words with at least one mistake, in the order they happened. */
  missed: PublicWord[];
};

type Props = {
  /** Every word of the chosen chapters (see sessionWords); each is asked at least once. */
  words: readonly PublicWord[];
  /** The chapters these words come from: each gets a star for every kind done without a mistake. */
  chapterIds: readonly number[];
  /** Kinds to mix, in menu order; one kind is a plain module. */
  kinds: readonly ExerciseKind[];
  /** Prefetched words from other chapters; the only source of outside distractors. */
  reserve: readonly PublicWord[];
  progress: ProgressStore;
  onDone: (result: SessionResult) => void;
  onBack: () => void;
  rng?: Rng;
};

/**
 * Runs one session: the plan (every word once, every chosen kind its block, spec 6.2), the instruction before
 * each new kind, feedback sounds and the stars. A mistake is shown and the child tries again; the right answer
 * then moves on, so nothing is asked twice for it, but the kind earns no star and the word goes on the summary.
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
  const [plan, setPlan] = useState<readonly Round[]>(() =>
    planSession(
      words.map((w) => w.id),
      kinds,
      (k) => (KIND_INFO[k].mechanic === "match" ? (narrow ? 3 : 4) : 1),
      rng,
    ),
  );
  const [index, setIndex] = useState(0);
  const [introDone, setIntroDone] = useState(false);
  const finished = useRef(false);
  const missedIds = useRef<number[]>([]);
  const missedKinds = useRef(new Set<ExerciseKind>());

  const over = index >= plan.length;
  const current = plan[Math.min(index, plan.length - 1)];
  const kind = current?.kind ?? (kinds[0] as ExerciseKind);
  const info = KIND_INFO[kind];
  // A new block starts wherever the kind changes; its instruction plays first.
  const block = plan.slice(0, index + 1).filter((r, i) => i === 0 || r.kind !== plan[i - 1]?.kind).length;
  const byId = useMemo(() => new Map(words.map((w) => [w.id, w])), [words]);
  const pool = useMemo<WordPool>(() => ({ chapter: words, others: reserve }), [words, reserve]);
  const round = (current?.ids ?? []).map((id) => byId.get(id)).filter((w): w is PublicWord => !!w);
  const passed = useMemo(
    () =>
      [...new Set(plan.slice(0, index).flatMap((r) => r.ids))]
        .map((id) => byId.get(id))
        .filter((w): w is PublicWord => !!w),
    [plan, index, byId],
  );
  const total = plan.reduce((n, r) => n + r.ids.length, 0);
  const done = plan.slice(0, index).reduce((n, r) => n + r.ids.length, 0);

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
  }, [player, block]);

  useEffect(() => {
    if (over && !finished.current) {
      finished.current = true;
      const earned = new Set(plan.map((r) => r.kind).filter((k) => !missedKinds.current.has(k)));
      for (const id of chapterIds) for (const k of earned) progress.markDone(id, k);
      const asked = new Set(plan.flatMap((r) => r.ids));
      const missed = missedIds.current.filter((id) => asked.has(id));
      onDone({
        total: asked.size,
        firstTry: asked.size - missed.length,
        missed: missed.map((id) => byId.get(id)).filter((w): w is PublicWord => !!w),
      });
    }
  }, [over, plan, progress, chapterIds, onDone, byId]);

  const onCorrect = useCallback(() => sfx(player.context, "ok"), [player]);
  const onWrong = useCallback(
    (wordId: number) => {
      sfx(player.context, "oops");
      if (!missedIds.current.includes(wordId)) missedIds.current.push(wordId);
      missedKinds.current.add(kind);
    },
    [player, kind],
  );
  const onRoundDone = useCallback(
    (shownIds: number[]) => {
      setPlan((p) => afterRound(p, index, shownIds));
      setIndex((i) => i + 1);
    },
    [index],
  );

  const Exercise = MECHANICS[info.mechanic];
  return (
    <Frame onBack={onBack} prompt={info.prompt} autoPrompt={false} progress={{ done, total }}>
      {!over && (
        <Exercise
          key={index}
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
