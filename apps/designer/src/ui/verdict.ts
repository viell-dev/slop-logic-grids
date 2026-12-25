/** What a proof says about a puzzle, in words: how many answers there are, whether End shows it, and whether a solver can enter it. */
import type { Clash, Proof } from "@logic-grids/engine";
import { plural } from "../geometry/kinds";
import { readPlace, type Cell, type Place } from "../geometry/names";
import { cellsAt } from "../meaning/entered";
import { apartFrom, type Hurdle } from "../meaning/handover";
import type { Puzzle, Spot, Values } from "../meaning/puzzle";

/** How long a proof takes at most, in minutes. When one wasn't enough, the author can ask for the next. */
export const MINUTES = [1, 10, 60];

/** What the engine has said about a puzzle, in the names of its file. `clash` comes later, if there is no answer. */
export interface Found { proof: Proof; minutes: number; clash?: Clash }

/** One of the things that have to be right before somebody else can solve the puzzle. */
export interface Check { isRight: boolean; words: string }
export interface Verdict {
  is: "one" | "more" | "none" | "unknown";
  title: string;
  words: string;
  /** Whether End shows the only answer, and what is in the way of a solver who enters it. */
  checks: Check[];
  /** Whether the only answer can be copied to End, as it isn't there yet. */
  copies: boolean;
  /** Whether something is in the way that the author can change in the answer tools of End. */
  setup: boolean;
  /** Cells to look at. */
  cells: Cell[];
  /** What the engine found, to look at in the place of End. */
  answers: { name: string; values: Values }[];
  /** Whether there is more to know about what all answers have together. */
  hasMore: boolean;
  /** Rules that can't hold together, by their position, with the places where they get in each other's way. */
  clash: { index: number; spots: Spot[] }[];
  /** So many minutes could be enough for what couldn't be told. */
  longer?: number;
}

/** `hurdlesOf` tells what is in a solver's way, for an End that shows the answer or for one that will. */
export function verdictOn({ proof, minutes, clash }: Found, puzzle: Puzzle, hurdlesOf: (values: Values, isShown: boolean) => Hurdle[]): Verdict {
  const [one, other] = proof.answers.map((answer) => puzzle.values(answer));
  const verdict = { words: "", checks: [], copies: false, setup: false, cells: [], answers: [], hasMore: false, clash: [] };
  switch (proof.verdict) {
    case "one": return { ...verdict, is: "one", title: "Exactly one answer", ...handedOver(puzzle, one!, hurdlesOf) };
    case "more": {
      const apart = puzzle.entered.layers.flatMap((_, i) => [...new Set([...one![i]!.keys(), ...other![i]!.keys()])]
        .filter((place) => (one![i]!.get(place) ?? false) !== (other![i]!.get(place) ?? false)));
      const cells = around(puzzle, apart);
      return {
        ...verdict, is: "more", title: "More than one answer", words: `Two of them differ in ${counted(apart)}.`, cells,
        answers: [{ name: "One answer", values: one! }, { name: "Another", values: other! }], hasMore: true,
      };
    }
    case "none": return { ...verdict, is: "none", title: "No answer", ...blamed(clash, puzzle) };
    case "cannot say": return { ...verdict, is: "unknown", title: "Couldn't tell", words: proof.text };
    case "stopped": {
      const longer = proof.why === "time" ? longerThan(minutes) : undefined;
      return {
        ...verdict, is: "unknown", title: "Couldn't tell", ...(longer !== undefined && { longer }),
        words: `${notEnough(proof.why, minutes)} ${one ? "There is an answer, but maybe not only one." : "That says nothing about the puzzle."} It gets easier with more of the answer printed in Start.`,
        answers: one ? [{ name: "The one found", values: one }] : [], hasMore: !!one,
      };
    }
  }
}

/** What to try when so many minutes weren't enough. */
export const longerThan = (minutes: number): number | undefined => MINUTES.find((more) => more > minutes);
export const notEnough = (why: "time" | "memory", minutes: number): string =>
  why === "memory" ? "This needs more memory than there is." : minutes === 1 ? "A minute wasn't enough." : `${minutes} minutes weren't enough.`;

const around = ({ entered: { grids } }: Puzzle, places: readonly Place[]): Cell[] => [...new Set(places.flatMap((place) => cellsAt(grids, place)))];
/** Some cells in words, or some places if not all of them are cells. A digit and its shade are in one cell. */
function counted(places: readonly Place[]): string {
  const { size } = new Set(places);
  return `${size} ${plural(places.every((place) => readPlace(place)?.kind === "cell") ? "cell" : "place", size)}`;
}

/** Whether nothing at all is known about the answer besides what Start has. */
export const isBlank = ({ entered: { layers } }: Puzzle): boolean =>
  layers.every(({ open, odd, printed, places }) => !odd.length && open.length + printed.size === places.length);

/** How End and Play go with the only answer. */
function handedOver(puzzle: Puzzle, values: Values, hurdlesOf: (values: Values, isShown: boolean) => Hurdle[]): Pick<Verdict, "checks" | "copies" | "setup" | "cells" | "answers"> {
  const apart = puzzle.entered.layers.map((layer, i) => apartFrom(layer, values[i]!));
  const [wrong, lacking] = [apart.flatMap((one) => one.wrong), apart.flatMap((one) => one.lacking)];
  const isShown = !wrong.length && !lacking.length;
  const isEmpty = !isShown && isBlank(puzzle);
  const hurdles = hurdlesOf(values, isShown);
  const end = isShown ? "It is the one in End." : isEmpty ? "End is still empty."
    : [wrong.length && `End has something else in ${counted(wrong)}.`, lacking.length && `End lacks something in ${counted(lacking)}.`].filter(Boolean).join(" ");
  const inTheWay = [...(isShown ? [] : [isEmpty ? "Play has nothing to check yet." : "Play goes by End, so it would refuse this answer."]), ...hurdles.map(({ words }) => words)];
  return {
    checks: [
      { isRight: isShown, words: end },
      ...(inTheWay.length ? inTheWay.map((words) => ({ isRight: false, words })) : [{ isRight: true, words: "A solver can enter it, and Play says that it is solved." }]),
    ],
    copies: !isShown, setup: hurdles.some(({ setup }) => setup),
    cells: isEmpty ? [] : around(puzzle, wrong.length ? wrong : lacking),
    answers: isShown ? [] : [{ name: "The answer", values }],
  };
}

/** Which rules are to blame when there is no answer. Until that is known, nothing is said about it. */
function blamed(told: Clash | undefined, puzzle: Puzzle): Pick<Verdict, "words" | "clash" | "cells"> {
  if (told?.verdict !== "none") return { words: `Nothing obeys all of these rules.${told ? " It would take too long to find out which of them can't go together." : ""}`, clash: [], cells: [] };
  const clash = told.rules.map(({ rule, places }) => ({ index: rule, spots: places.map((place) => puzzle.spot(place)) }));
  const words = !clash.length ? "What is printed in Start can't be part of any answer." : clash.length === 1 ? "This rule can't hold:"
    : `These rules can't all hold:${told.least ? "" : " (There was no time to leave out those that don't matter.)"}`;
  return { words, clash, cells: [...new Set(clash.flatMap(({ spots }) => spots.flatMap(({ cells }) => cells)))] };
}
