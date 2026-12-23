import type { Answer as Found, Condition, Conditions } from "@logic-grids/solver";
import type { Answer, Puzzle } from "../form/puzzle.ts";
import { Walker } from "../walk/walker.ts";
import { Model } from "./model.ts";
import { CannotSay, Open } from "./open.ts";
import { halve, settle } from "./simplify.ts";

export interface Translation {
  readonly conditions: Conditions;
  /** Reads an answer of the solver, with the hidden layers. */
  read(found: Found): Answer;
  /** The same conditions, with the solution fixed to an answer. Only its hidden layers are still open. */
  fixed(answer: Answer): Conditions;
}

/** Says a puzzle in plain conditions that a solver understands. */
export function translate(puzzle: Puzzle): Translation {
  const model = new Model();
  const open = new Open(puzzle, model);
  const walker = new Walker(puzzle, open);
  for (const rule of puzzle.rules) {
    if (rule.claim) continue;
    try {
      for (const { on, holds } of walker.cases(rule)) model.require(-on, holds);
    } catch (error) {
      if (error instanceof CannotSay) error.rule = rule.index;
      throw error;
    }
  }
  const conditions = settle({ ...model.conditions, rules: halve(model.conditions, model.helpers) }, model.distincts);
  return {
    conditions,
    fixed: (answer) => ({ ...conditions, rules: [...conditions.rules, ...open.says(answer).map((lit): Condition => ["or", [lit]])] }),
    read: ({ bools, ints }) => new Map([...puzzle.layers.values()].map((layer) => [layer.name, layer.places.map((place) => {
      if (!place) return null;
      const held = open.holds(layer, place);
      const on = (lit: number) => (lit > 0 ? bools[lit - 1] === "1" : bools[-lit - 1] === "0");
      if ("printed" in held) return held.printed;
      return "truth" in held ? on(held.truth) : on(held.there) ? ints[held.int]! : null;
    })])),
  };
}
