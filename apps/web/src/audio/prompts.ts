import bravo from "../assets/prompts/bravo.mp3";
import imgTxt from "../assets/prompts/img-txt.mp3";
import matchImgSnd from "../assets/prompts/match-img-snd.mp3";
import matchImgTxt from "../assets/prompts/match-img-txt.mp3";
import pickChapter from "../assets/prompts/pick-chapter.mp3";
import pickExercise from "../assets/prompts/pick-exercise.mp3";
import pickSound from "../assets/prompts/pick-sound.mp3";
import sndImg from "../assets/prompts/snd-img.mp3";
import sndTxt from "../assets/prompts/snd-txt.mp3";
import txtImg from "../assets/prompts/txt-img.mp3";
import yesNo from "../assets/prompts/yes-no.mp3";
import type { PromptId } from "../engine/kinds.js";

/** Polish voice instructions (recorded with scripts/make-prompts.mjs); Vite gives them hashed, cacheable URLs. */
export const PROMPTS: Record<PromptId, string> = {
  "pick-chapter": pickChapter,
  "pick-exercise": pickExercise,
  "yes-no": yesNo,
  "snd-img": sndImg,
  "snd-txt": sndTxt,
  "img-txt": imgTxt,
  "txt-img": txtImg,
  "pick-sound": pickSound,
  "match-img-txt": matchImgTxt,
  "match-img-snd": matchImgSnd,
  bravo,
};
