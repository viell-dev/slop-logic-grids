import { describe, expect, it } from "vitest";
import { decodeDocument, decodePuzzle, formatDocument, runsOf } from "../engine";
import { blankPuzzle, withRunInk, withRunLines, withRunsEnabled } from "./puzzle";
import { addDigits, EXAMPLES, STARTERS } from "./starters";

describe("starting points", () => {
  for (const starter of [...STARTERS, ...EXAMPLES]) {
    it(`${starter.name} starts a fresh portable design with no editor preferences`, () => {
      const first = starter.create();
      const second = starter.create();
      expect(second).toEqual(first);
      expect(first.rules).not.toBe(second.rules);
      expect(first).not.toHaveProperty("layout");
      expect(decodeDocument(JSON.parse(formatDocument(first)))).toEqual(first);
    });
  }

  it("copies both kinds of ink, keeping missing and explicitly empty clues distinct", () => {
    const source = withRunLines(withRunsEnabled(blankPuzzle(4, 4, "colors"), true),
      [null, [], [1, 1], [2]], [null, null, null, [2]]);
    for (const ink of ["blue", "yellow"] as const) {
      const original = withRunInk(source, ink);
      const before = formatDocument(original);
      const { puzzle } = addDigits(original);
      expect(puzzle?.rules.shading).toEqual({
        rows: [null, [], [1, 1], [2]],
        columns: [null, null, null, [2]],
        digits: null,
      });
      expect(puzzle?.rules.shading?.rows[2]).not.toBe(runsOf(original)?.rows[2]);
      expect(decodeDocument(puzzle)).toEqual(puzzle);
      expect(formatDocument(original)).toBe(before);
    }
  });

  it("explains incompatible boards without dropping rules or clipping long clues", () => {
    const p = blankPuzzle(4, 4, "colors");
    for (const original of [
      blankPuzzle(4, 4, "both"), blankPuzzle(5, 5, "colors"), { ...p, holes: [2] },
      { ...p, rules: { ...p.rules, alternate: true } },
      withRunLines(withRunsEnabled(p, true), [[5], null, null, null], [null, null, null, null]),
    ]) {
      const copy = addDigits(decodePuzzle(original));
      expect(copy.reason).toBeTruthy();
      expect(copy.puzzle).toBeUndefined();
    }
  });
});
