import apple from "../assets/stickers/apple.svg";
import banana from "../assets/stickers/banana.svg";
import bird from "../assets/stickers/bird.svg";
import cat from "../assets/stickers/cat.svg";
import dog from "../assets/stickers/dog.svg";
import fish from "../assets/stickers/fish.svg";

/**
 * Pictures shipped with the app, so the start screen is never bare (OpenMoji, credited on the credits screen).
 * The sample chapters' covers are the same cat and apple, so those two come last: they are the first to be dropped.
 */
export const BUILT_IN_STICKERS = [fish, banana, bird, dog, cat, apple];

export const OPENMOJI_CREDIT = {
  name: "OpenMoji",
  url: "https://openmoji.org",
  license: "CC BY-SA 4.0",
} as const;

/** The start screen's stickers: chapter covers first (each once), topped up with built-in pictures, at most `max`. */
export function startStickers(covers: string[], builtIn: string[], max = 6): string[] {
  return [...new Set([...covers, ...builtIn])].slice(0, max);
}
