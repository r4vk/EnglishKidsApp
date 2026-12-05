// What the pipeline needs from an AI service. Two implementations: the mock (files from seed-assets,
// no network — dev, CI, E2E) and OpenAI.

/** Running cost of one job; providers add to it as they go, so a failed attempt still counts what it spent. */
export interface Meter {
  usd: number;
}

/** What a picture of the word should show, and how to search for one. */
export interface Depiction {
  /** One English sentence: the picture a six-year-old would understand ("a big elephant next to a tiny mouse"). */
  scene: string;
  /** A few English keywords for the free image libraries ("big elephant small mouse"). */
  query: string;
}

export interface ScoreInput {
  word: string;
  hint: string | null;
  /** The picture that would show the word (see Depiction). */
  scene: string;
  /** The title from the search result; only the mock uses it. */
  title: string;
  image: Uint8Array;
  mime: string;
}

export interface AiProvider {
  /**
   * Turns the word into a picture idea. A noun is the thing itself; an adjective ("old", "long") or a verb has no
   * single object, so it becomes a scene that makes the meaning obvious, best with a contrast.
   */
  depict(input: { word: string; hint: string | null }, meter: Meter): Promise<Depiction>;
  /** How well the picture shows the word to a child who cannot read, 0–10, with a short reason in Polish. */
  scoreImage(input: ScoreInput, meter: Meter): Promise<{ score: number; reason: string }>;
  /** Two picture variants in the fixed children's style (spec 7.3). */
  generateImages(input: { word: string; scene: string }, meter: Meter): Promise<Uint8Array[]>;
  /** The word spoken in British English, as MP3. */
  speak(text: string, meter: Meter): Promise<Uint8Array>;
  /** The word in the other language: Polish → British English, or English → Polish. Raw answer; the job checks it. */
  translate(input: { text: string; from: "pl" | "en" }, meter: Meter): Promise<string>;
}

/** A failure the admin can read; it ends up as the job's error. */
export class AiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AiError";
  }
}

export const clampScore = (n: number): number => Math.min(10, Math.max(0, n));
