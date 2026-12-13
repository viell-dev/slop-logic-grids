import { chainsOf, MAX_CHAINS, type ChainClue, type Puzzle, type Relation } from "../engine";
import { countTargetName, countTargetProblem } from "./counts";

export { chainsOf, MAX_CHAINS };

/** A deep copy of a path condition, keeping its cells and steps in their drawn order. */
export function copyChain(clue: ChainClue): ChainClue {
  const { cells, steps, join, negate, display } = clue;
  return { cells: [...cells], steps: [...steps], join, negate, display };
}

/**
 * Explains why a path condition cannot be stored on this board, or returns `null` when it can. Its
 * path follows the rules of a count clue's path, and it needs exactly one step per pair of
 * consecutive cells. The file format refuses anything else.
 */
export function chainProblem(puzzle: Puzzle, clue: Pick<ChainClue, "cells" | "steps">): string | null {
  const problem = countTargetProblem(puzzle, { kind: "path", cells: clue.cells });
  if (problem !== null) return problem;
  const expected = clue.cells.length - 1;
  if (clue.steps.length !== expected) {
    return `A path of ${clue.cells.length} cells needs ${expected} ${expected === 1 ? "comparison" : "comparisons"}, one per step, not ${clue.steps.length}.`;
  }
  if (clue.steps.some((step) => step !== "same" && step !== "different")) {
    return 'Each step must compare its two cells as "same" or "different".';
  }
  return null;
}

/** What a step does when it matches its comparison, and when it does not. */
const STEP_VERBS: Readonly<Record<Relation, { match: string; miss: string }>> = {
  same: { match: "keeps its color", miss: "changes color" },
  different: { match: "changes color", miss: "keeps its color" },
};

/**
 * How a path condition reads in keys and messages, in ordinary language. A path whose steps all
 * compare alike reads as color changes, such as "On the path from A1 to C1, at least one step
 * keeps its color". Mixed steps are listed in order and read as matching their comparisons. A
 * negated condition is stated as the requirement it leaves, never as a double negative.
 */
export function chainText(puzzle: Puzzle, clue: ChainClue): string {
  const where = countTargetName(puzzle, { kind: "path", cells: clue.cells });
  const [first] = clue.steps;
  const uniform = first !== undefined && clue.steps.every((step) => step === first);
  const verbs = uniform ? STEP_VERBS[first] : { match: "matches its comparison", miss: "breaks its comparison" };
  // Negating "every step matches" leaves "at least one step misses", and the other way round.
  const every = clue.join === "all" ? !clue.negate : clue.negate;
  const matching = !clue.negate;
  const verb = matching ? verbs.match : verbs.miss;
  const requirement = clue.steps.length === 1
    ? `the step ${verb}`
    : every
      ? `every step ${verb}`
      : `at least one step ${verb}`;
  const listed = uniform ? "" : ` (${clue.steps.join(", ")})`;
  return `On ${where}${listed}, ${requirement}`;
}
