import type { Solver } from "@logic-grids/solver";
import { check, view } from "./check/check.ts";
import type { Answer, Puzzle } from "./form/puzzle.ts";
import { translate } from "./translate/translate.ts";

export interface Verdict {
  /** How many answers there are, as far as a player can tell them apart. */
  readonly answers: "none" | "one" | "more" | "unknown";
  /** Those that were found: two that differ for "more", and none or one for "unknown". */
  readonly found: readonly Answer[];
  /** Why it is not known. */
  readonly stopped?: "time" | "memory";
  readonly ms: number;
}

/**
 * Tells how many answers a puzzle has. "None" and "one" are proven: the search has gone through everything. A search
 * that was cut short is "unknown", unless two answers were found before.
 */
export function prove(puzzle: Puzzle, solver: Solver, limit: { readonly ms: number }): Verdict {
  const start = performance.now();
  const { conditions, read } = translate(puzzle);
  const outcome = solver.solve(conditions, { ms: Math.max(0, limit.ms - (performance.now() - start)) });
  const found = outcome.answers.map(read);
  // The checker has not seen the conditions. If it disagrees, one of the two is wrong, and no verdict can be trusted.
  for (const answer of found) {
    const broken = check(puzzle, answer);
    if (broken.length) throw new Error(`The solver found an answer that breaks ${broken.map(({ rule, layer }) => (layer === undefined ? `rule ${rule! + 1}` : `'${layer}'`)).join(", ")}.`);
  }
  if (new Set(found.map((answer) => view(puzzle, answer))).size !== found.length) throw new Error("The solver found the same answer twice.");
  const ms = performance.now() - start;
  if (found.length > 1) return { answers: "more", found, ms };
  if (outcome.stopped) return { answers: "unknown", found, stopped: outcome.stopped, ms };
  return { answers: found.length ? "one" : "none", found, ms };
}
