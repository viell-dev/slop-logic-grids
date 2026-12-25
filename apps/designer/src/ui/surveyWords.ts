/** Says in words what the sheet shows of all answers together. */
import { plural } from "../geometry/kinds";
import type { Layer } from "../meaning/entered";
import type { Survey } from "../meaning/survey";
import type { Surveyed } from "./proofs";
import { counted } from "./selected";
import { longerThan, notEnough } from "./verdict";

export interface SurveyWords {
  /** How far it is, or what came out. */
  words: string;
  /** What the signs on the sheet stand for. */
  signs: string;
  /** So many minutes could be enough for the rest, with the words for that. Nothing if more time doesn't help. */
  longer?: number;
  goesOn?: string;
}

export function surveyWords({ end, minutes }: Surveyed, { places, printed, numbers, on }: Layer, { same, never, some: partly, several }: Survey): SurveyWords {
  const what = on === "cell" || on === "corner" ? on : "side";
  const total = places.length - printed.size;
  const open = several.filter((one) => one.open).length;
  const some = (count: number, words: string) => `${count || "None"} of ${counted(total, what)} ${count < 2 ? "is" : "are"} ${words}.`;
  const [alike, done] = [same.size + never.length, some(total - open, "done")];
  const words = !end ? `Going through the answers … ${done}`
    : end === "author" ? `Stopped. ${done}`
    : end !== "all" ? `${notEnough(end, minutes)} ${done}`
    : alike === total ? "Every answer has the same here."
    : some(alike, "the same in every answer");
  const apart = `in some answers. Two of these ${what === "cell" ? "in" : "on"} different ${plural(what, 2)} needn't go together.`;
  const isAnySmall = several.some(({ values, empty }) => values.length > 0 || empty);
  const isAnyEmpty = never.length > 0 || several.some(({ empty }) => empty);
  const signs = alike === total ? [] : [
    same.size ? `${numbers ? "Large" : "Strong"}: in every answer.` : "",
    numbers && isAnySmall ? `Small: ${apart}` : partly.length ? `Pale: ${apart}` : "",
    isAnyEmpty ? "×: nothing there." : "",
    open ? "?: nobody knows yet what else can be there." : "",
  ].filter(Boolean);
  const longer = end === "time" ? longerThan(minutes) : end === "author" ? minutes : undefined;
  return { words, signs: signs.join(" "), ...(longer !== undefined && { longer, goesOn: end === "author" ? "Go on" : `Go on for ${longer} minutes` }) };
}
