import { describe, expect, it } from "vitest";
import type { ChainClue, Color, Relation } from "../engine";
import {
  carrySteps,
  chainShort,
  chainsThrough,
  readChain,
  readingText,
  requirementText,
  requirementWord,
  stepsText,
  usualStep,
  type ChainState,
} from "./chainClues";

type Mark = Color | null;
const COLORS: readonly Color[] = ["blue", "yellow"];
const MARKS: readonly Mark[] = ["blue", "yellow", null];
const RELATIONS: readonly Relation[] = ["same", "different"];
const JOINS = ["all", "any"] as const;

/** Every list of `length` items drawn from `items`. */
function product<T>(items: readonly T[], length: number): T[][] {
  let result: T[][] = [[]];
  for (let index = 0; index < length; index += 1) result = result.flatMap((list) => items.map((item) => [...list, item]));
  return result;
}

const clueOf = (steps: Relation[], join: "all" | "any", negate: boolean): ChainClue => ({
  cells: Array.from({ length: steps.length + 1 }, (_, cell) => cell),
  steps,
  join,
  negate,
  display: "solid",
});

/** The condition's truth on a full coloring, straight from the issue's definition. */
function truth(clue: ChainClue, colors: readonly Color[]): boolean {
  const matches = clue.steps.map(
    (step, index) => (colors[clue.cells[index]!] === colors[clue.cells[index + 1]!]) === (step === "same"),
  );
  const joined = clue.join === "all" ? matches.every(Boolean) : matches.some(Boolean);
  return joined !== clue.negate;
}

/**
 * The expected local reading, worked out another way: each step is decided by its own two cells
 * alone, and the condition is settled exactly when every way of deciding the open steps independently
 * gives the same result.
 */
function expected(clue: ChainClue, marks: readonly Mark[]): ChainState {
  const known = clue.steps.map((step, index) => {
    const a = marks[index];
    const b = marks[index + 1];
    return a === null || b === null ? null : (a === b) === (step === "same");
  });
  const open = known.flatMap((value, index) => (value === null ? [index] : []));
  const outcomes = new Set<boolean>();
  for (const guess of product([true, false], open.length)) {
    const values = known.map((value, index) => value ?? guess[open.indexOf(index)]!);
    const joined = clue.join === "all" ? values.every(Boolean) : values.some(Boolean);
    outcomes.add(joined !== clue.negate);
  }
  if (outcomes.size > 1) return "open";
  return outcomes.has(true) ? "met" : "broken";
}

describe("readChain", () => {
  it("matches the step-local reading for every partial coloring of paths up to five cells", () => {
    let cases = 0;
    for (let length = 1; length <= 4; length += 1) {
      for (const steps of product(RELATIONS, length)) {
        for (const join of JOINS) {
          for (const negate of [false, true]) {
            const clue = clueOf(steps, join, negate);
            for (const marks of product(MARKS, length + 1)) {
              const reading = readChain(clue, (cell) => marks[cell]);
              expect(reading.result, JSON.stringify({ steps, join, negate, marks })).toBe(expected(clue, marks));
              cases += 1;
            }
          }
        }
      }
    }
    // 4 requirements × (2·9 + 4·27 + 8·81 + 16·243) colorings.
    expect(cases).toBe(4 * (18 + 108 + 648 + 3888));
  });

  it("agrees with the definition on every full coloring, and a settled reading never changes as blanks fill", () => {
    for (let length = 1; length <= 4; length += 1) {
      for (const steps of product(RELATIONS, length)) {
        for (const join of JOINS) {
          for (const negate of [false, true]) {
            const clue = clueOf(steps, join, negate);
            for (const marks of product(MARKS, length + 1)) {
              const { result } = readChain(clue, (cell) => marks[cell]);
              const blanks = marks.flatMap((mark, cell) => (mark === null ? [cell] : []));
              for (const fill of product(COLORS, blanks.length)) {
                const full = marks.map((mark, cell) => mark ?? fill[blanks.indexOf(cell)]!);
                const value = truth(clue, full);
                if (blanks.length === 0) expect(result).toBe(value ? "met" : "broken");
                else if (result !== "open") expect(result).toBe(value ? "met" : "broken");
              }
            }
          }
        }
      }
    }
  });

  it("leaves a statement open when only the blanks' combined effect would settle it", () => {
    // A1 blue, C1 yellow, B1 blank: both "same" steps cannot hold together, but each is undecided.
    const clue = clueOf(["same", "same"], "all", false);
    const reading = readChain(clue, (cell) => (["blue", null, "yellow"] as const)[cell]);
    expect(reading).toEqual({ steps: ["open", "open"], joined: null, result: "open" });
    expect(readChain({ ...clue, negate: true }, (cell) => (["blue", null, "yellow"] as const)[cell]).result).toBe("open");
  });

  it("reads the issue's example clue on three cells", () => {
    const clue: ChainClue = { cells: [0, 1, 2], steps: ["different", "different"], join: "all", negate: true, display: "solid" };
    const read = (marks: readonly Mark[]) => readChain(clue, (cell) => marks[cell]).result;
    expect(read(["blue", "yellow", "yellow"])).toBe("met");
    expect(read(["blue", "yellow", "blue"])).toBe("broken");
    expect(read(["blue", "blue", null])).toBe("met");
    expect(read(["blue", "yellow", null])).toBe("open");
  });

  it("admits 2, 6, 6 and 2 of the 8 colorings for two different-color steps", () => {
    const admitted = (join: "all" | "any", negate: boolean) =>
      product(COLORS, 3).filter((colors) => truth(clueOf(["different", "different"], join, negate), colors)).length;
    expect([admitted("all", false), admitted("all", true), admitted("any", false), admitted("any", true)]).toEqual([2, 6, 6, 2]);
    // Two separately negated single changes leave only the two one-color boards.
    const negated = (cells: number[]): ChainClue => ({ cells, steps: ["different"], join: "all", negate: true, display: "solid" });
    const both = product(COLORS, 3).filter((colors) => truth(negated([0, 1]), colors) && truth(negated([1, 2]), colors));
    expect(both).toHaveLength(2);
  });

  it("reads a path whose cells are out of order on the board by its own cell list", () => {
    const clue: ChainClue = { cells: [4, 1, 0], steps: ["same", "different"], join: "any", negate: false, display: "dashed" };
    const colors = new Map<number, Color>([[4, "blue"], [1, "yellow"]]);
    expect(readChain(clue, (cell) => colors.get(cell))).toEqual({ steps: ["fails", "open"], joined: null, result: "open" });
    colors.set(0, "blue");
    expect(readChain(clue, (cell) => colors.get(cell))).toEqual({ steps: ["fails", "holds"], joined: true, result: "met" });
  });
});

describe("wording", () => {
  it("names each requirement plainly", () => {
    const words = JOINS.flatMap((join) => [false, true].map((negate) => requirementWord({ join, negate })));
    expect(words).toEqual(["all", "not all", "any", "none"]);
    const texts = JOINS.flatMap((join) => [false, true].map((negate) => requirementText({ join, negate })));
    expect(texts).toEqual(["every step holds", "not every step holds", "at least one step holds", "no step holds"]);
  });

  it("lists steps by their cells and summarizes a reading without implying a full check", () => {
    expect(stepsText(3, [0, 1, 4], ["different", "same"])).toBe("A1–B1 different, B1–B2 same");
    const clue: ChainClue = { cells: [0, 1, 4], steps: ["different", "same"], join: "all", negate: true, display: "solid" };
    expect(chainShort(3, clue)).toBe("not all on the path A1 → B1 → B2");
    expect(readingText({ steps: ["holds", "open"], joined: null, result: "open" })).toBe(
      "Undecided by the colors so far: 1 step holds, 0 fail, 1 has a blank cell.",
    );
    expect(readingText({ steps: ["fails", "fails"], joined: false, result: "met" })).toBe(
      "Met by the colors so far: 0 steps hold, 2 fail.",
    );
  });

  it("finds the conditions through a cell in clue order", () => {
    const chains = [clueOf(["same"], "all", false), { ...clueOf(["same"], "all", false), cells: [3, 4] }, clueOf(["same", "same"], "any", false)];
    expect(chainsThrough(chains, 1)).toEqual([0, 2]);
    expect(chainsThrough(chains, 4)).toEqual([1]);
    expect(chainsThrough(chains, 7)).toEqual([]);
  });
});

describe("carrySteps", () => {
  it("keeps each step with its two cells when a path is cut, extended or reversed", () => {
    const cells = [0, 1, 2, 5];
    const steps: Relation[] = ["same", "different", "same"];
    expect(carrySteps(cells, steps, [0, 1, 2], "different")).toEqual(["same", "different"]);
    expect(carrySteps(cells, steps, [0, 1, 2, 5, 8], "different")).toEqual(["same", "different", "same", "different"]);
    expect(carrySteps(cells, steps, [5, 2, 1, 0], "different")).toEqual(["same", "different", "same"]);
    // A fresh start shares no segment with the old path.
    expect(carrySteps(cells, steps, [3, 4], "same")).toEqual(["same"]);
    expect(carrySteps([], [], [0], "same")).toEqual([]);
  });

  it("follows the comparison most steps use, with ties going to different", () => {
    expect(usualStep([])).toBe("different");
    expect(usualStep(["same", "different"])).toBe("different");
    expect(usualStep(["same", "same", "different"])).toBe("same");
  });
});
