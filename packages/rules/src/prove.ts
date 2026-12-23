import type { Solver } from "@logic-grids/solver";
import { check, view } from "./check/check.ts";
import type { Problem } from "./form/file.ts";
import type { Answer, Puzzle } from "./form/puzzle.ts";
import { CannotSay } from "./translate/open.ts";
import { translate } from "./translate/translate.ts";

/**
 * Whether an answer that a person made is right. When the rules need a hidden choice, the solver looks for one that
 * goes with it. A search that was cut short is "unknown", and never makes an answer wrong.
 */
export function judge(puzzle: Puzzle, answer: Answer, solver: Solver, limit: { readonly ms: number }): "right" | "wrong" | "unknown" {
  if (![...puzzle.layers.values()].some(({ hidden }) => hidden)) return check(puzzle, answer).length ? "wrong" : "right";
  const translation = attempt(() => translate(puzzle));
  if ("text" in translation) return "unknown";
  const { fixed, read } = translation;
  const { answers: [found], stopped } = solver.solve(fixed(answer), limit);
  if (!found) return stopped ? "unknown" : "wrong";
  trusted(puzzle, read(found));
  return "right";
}

export interface Verdict {
  /** How many answers there are, as far as a player can tell them apart. */
  readonly answers: "none" | "one" | "more" | "unknown";
  /** Those that were found: two that differ for "more", and none or one for "unknown". */
  readonly found: readonly Answer[];
  /** Why it is not known. A problem names the rule that the solver cannot be asked about. */
  readonly stopped?: "time" | "memory" | Problem;
  readonly ms: number;
}

/**
 * Tells how many answers a puzzle has. "None" and "one" are proven: the search has gone through everything. A search
 * that was cut short is "unknown", unless two answers were found before.
 */
export function prove(puzzle: Puzzle, solver: Solver, limit: { readonly ms: number }): Verdict {
  const start = performance.now();
  const translation = attempt(() => translate(puzzle));
  if ("text" in translation) return { answers: "unknown", found: [], stopped: translation, ms: performance.now() - start };
  const { conditions, read } = translation;
  const outcome = solver.solve(conditions, { ms: Math.max(0, limit.ms - (performance.now() - start)) });
  const found = outcome.answers.map((answer) => trusted(puzzle, read(answer)));
  if (new Set(found.map((answer) => view(puzzle, answer))).size !== found.length) throw new Error("The solver found the same answer twice.");
  const ms = performance.now() - start;
  if (found.length > 1) return { answers: "more", found, ms };
  if (outcome.stopped) return { answers: "unknown", found, stopped: outcome.stopped, ms };
  return { answers: found.length ? "one" : "none", found, ms };
}

function attempt<T>(make: () => T): T | Problem {
  try {
    return make();
  } catch (error) {
    if (error instanceof CannotSay) return { text: error.message, ...(error.rule !== undefined && { rule: error.rule }) };
    throw error;
  }
}

/**
 * An answer that the solver found, seen by the checker, which knows nothing of the conditions. If they disagree, one of
 * the two is wrong, and no verdict can be trusted.
 */
function trusted(puzzle: Puzzle, answer: Answer): Answer {
  const broken = check(puzzle, answer);
  if (!broken.length) return answer;
  throw new Error(`The solver found an answer that breaks ${broken.map(({ rule, layer }) => (layer === undefined ? `rule ${rule! + 1}` : `'${layer}'`)).join(", ")}.`);
}
