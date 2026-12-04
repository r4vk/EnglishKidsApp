/** The three forms of every word: pronunciation, picture and written text. */
export type Form = "snd" | "img" | "txt";

export type ExerciseKind =
  | "yes-no"
  | "snd-img"
  | "img-txt"
  | "snd-txt"
  | "txt-img"
  | "img-snd"
  | "txt-snd"
  | "match-img-txt"
  | "match-img-snd";

export type PromptId =
  | "pick-chapter"
  | "pick-exercise"
  | "yes-no"
  | "snd-img"
  | "snd-txt"
  | "img-txt"
  | "txt-img"
  | "pick-sound"
  | "match-img-txt"
  | "match-img-snd"
  | "bravo";

export type KindColor = Form | "warm";

export type KindInfo = {
  mechanic: "choice" | "yes-no" | "match";
  stimulus?: Form;
  answer?: Form;
  /** Choice exercises are coloured by what they start with; warm-up and matching are yellow. */
  color: KindColor;
  prompt: PromptId;
};

/** Menu order, easiest first (spec 6.3). */
export const EXERCISE_KINDS: readonly ExerciseKind[] = [
  "yes-no",
  "snd-img",
  "img-txt",
  "snd-txt",
  "txt-img",
  "img-snd",
  "txt-snd",
  "match-img-txt",
  "match-img-snd",
];

const choice = (stimulus: Form, answer: Form, prompt: PromptId): KindInfo => ({
  mechanic: "choice",
  stimulus,
  answer,
  color: stimulus,
  prompt,
});

export const KIND_INFO: Record<ExerciseKind, KindInfo> = {
  "yes-no": { mechanic: "yes-no", stimulus: "img", answer: "snd", color: "warm", prompt: "yes-no" },
  "snd-img": choice("snd", "img", "snd-img"),
  "img-txt": choice("img", "txt", "img-txt"),
  "snd-txt": choice("snd", "txt", "snd-txt"),
  "txt-img": choice("txt", "img", "txt-img"),
  "img-snd": choice("img", "snd", "pick-sound"),
  "txt-snd": choice("txt", "snd", "pick-sound"),
  "match-img-txt": { mechanic: "match", stimulus: "img", answer: "txt", color: "warm", prompt: "match-img-txt" },
  "match-img-snd": { mechanic: "match", stimulus: "img", answer: "snd", color: "warm", prompt: "match-img-snd" },
};
