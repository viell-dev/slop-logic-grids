import { describe, expect, expectTypeOf, it } from "vitest";
import {
  decodeAnswer,
  decodeDigitPuzzle,
  decodeDocument,
  decodePuzzle,
  decodeRequest,
  decodeResponse,
  DIGIT_BOXES,
  DIGIT_PUZZLE_VERSION,
  DIGIT_PUZZLE_VERSIONS,
  DIGIT_SIZES,
  DOCUMENT_VERSIONS,
  formatAnswer,
  formatDigitPuzzle,
  formatDocument,
  formatPuzzle,
  isDigitPuzzle,
  MAX_DIGIT,
  PUZZLE_VERSION,
  PUZZLE_VERSIONS,
} from "../src/index.ts";
import type {
  Answer,
  CellDigit,
  CheckRequest,
  DigitPuzzle,
  Puzzle,
  PuzzleDocument,
  SolveRequest,
} from "../src/index.ts";
import {
  answerOf,
  directClash,
  digitStatus,
  fillSingles,
  gridText,
  isCompletion,
  solveByCells,
  solveByExactCover,
  solveByRowPermutations,
} from "./enumerate-digits.ts";
import {
  digitCase,
  digitChecks,
  digitMalformed,
  digits,
  expected,
  malformed,
  readFixture,
} from "./fixtures.ts";

/** The issue's Four corners file, exactly as `formatDigitPuzzle` writes it. */
const FOUR_CORNERS_TEXT = `{
  "version": 11,
  "title": "Four corners",
  "width": 4,
  "height": 4,
  "givens": [
    [1, 2],
    [5, 4],
    [6, 1],
    [9, 1],
    [10, 2],
    [14, 4]
  ],
  "rules": {
    "boxes": { "width": 2, "height": 2 }
  }
}
`;

const MORNING_GRID = `
.64..12..
...35....
95.482637
.1..2...3
237...965
6...3..1.
173248.96
....73...
..51..37.`;
const MORNING_ANSWER =
  "364791258782356149951482637519627483237814965648935712173248596496573821825169374";
const MORNING_SECOND =
  "368791254742356189951482637519627843237814965684935712173248596896573421425169378";
const FOUR_CORNERS_ANSWER = "1234341241232341";
const FOUR_CORNERS_SECOND = "4231241331241342";

const puzzleOf = (name: string): DigitPuzzle => decodeDigitPuzzle(digitCase(name).puzzle);

/** The message `decode` throws for `input`. */
function messageOf(decode: (input: unknown) => unknown, input: unknown): string {
  try {
    decode(input);
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error(`${JSON.stringify(input)} decoded`);
}

const malformedInput = (name: string): unknown => {
  const entry = digitMalformed.find((candidate) => candidate.name === name);
  if (!entry) throw new Error(`No malformed digit input named ${name}`);
  return entry.puzzle;
};

describe("digit puzzle documents", () => {
  it("keeps versions 11 to 13 for digits beside the color and region family, which continues at 14", () => {
    expect(PUZZLE_VERSIONS).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 14]);
    expect(PUZZLE_VERSION).toBe(14);
    expect(DIGIT_PUZZLE_VERSIONS).toEqual([11, 12, 13]);
    expect(DIGIT_PUZZLE_VERSION).toBe(13);
    expect(DOCUMENT_VERSIONS).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
    expect(DIGIT_SIZES).toEqual([4, 9]);
    expect(DIGIT_BOXES).toEqual({ 4: { width: 2, height: 2 }, 9: { width: 3, height: 3 } });
    expect(MAX_DIGIT).toBe(9);
  });

  it("decodes and writes the issue's Four corners file unchanged", () => {
    const puzzle = decodeDocument(JSON.parse(FOUR_CORNERS_TEXT));
    expect(isDigitPuzzle(puzzle)).toBe(true);
    expect(puzzle).toEqual({
      version: 11,
      title: "Four corners",
      width: 4,
      height: 4,
      givens: [
        [1, 2],
        [5, 4],
        [6, 1],
        [9, 1],
        [10, 2],
        [14, 4],
      ],
      rules: { boxes: { width: 2, height: 2 } },
    });
    expect(formatDocument(puzzle)).toBe(FOUR_CORNERS_TEXT);
    expect(formatDigitPuzzle(decodeDigitPuzzle(JSON.parse(FOUR_CORNERS_TEXT)))).toBe(FOUR_CORNERS_TEXT);
  });

  it("writes null boxes and an empty given list in the same layout", () => {
    const puzzle: DigitPuzzle = {
      version: 11,
      title: "",
      width: 9,
      height: 9,
      givens: [],
      rules: { boxes: null },
    };
    expect(formatDigitPuzzle(puzzle)).toBe(`{
  "version": 11,
  "title": "",
  "width": 9,
  "height": 9,
  "givens": [],
  "rules": {
    "boxes": null
  }
}
`);
  });

  it.each(digits.map((entry) => [entry.name, entry] as const))(
    "round-trips %s through its canonical text, keeping given order",
    (_name, entry) => {
      const puzzle = decodeDocument(entry.puzzle);
      expect(puzzle).toEqual(entry.puzzle);
      const text = formatDocument(puzzle);
      expect(text.endsWith("}\n")).toBe(true);
      expect(decodeDocument(JSON.parse(text))).toEqual(puzzle);
      expect(formatDocument(decodeDocument(JSON.parse(text)))).toBe(text);
    },
  );

  it("reads the Morning squares grid from the issue as 40 givens", () => {
    const morning = puzzleOf("Morning squares");
    const givens: CellDigit[] = [];
    [...MORNING_GRID.replace(/\s/g, "")].forEach((char, cell) => {
      if (char !== ".") givens.push([cell, Number(char)]);
    });
    expect(givens).toHaveLength(40);
    expect(morning.givens).toEqual(givens);
    expect(morning.givens.find(([cell]) => cell === 2)).toEqual([2, 4]);
    expect(morning.givens.find(([cell]) => cell === 5)).toEqual([5, 1]);
    expect(morning.givens.some(([cell]) => cell === 0)).toBe(false);
  });

  it("returns a copy that shares no arrays with the input", () => {
    const input = digitCase("Four corners").puzzle;
    const puzzle = decodeDigitPuzzle(input);
    expect(puzzle.givens).not.toBe(input.givens);
    expect(puzzle.givens[0]).not.toBe(input.givens[0]);
    expect(puzzle.rules.boxes).not.toBe(input.rules.boxes);
    puzzle.givens[0]![1] = 3;
    expect(input.givens[0]![1]).toBe(2);
  });

  it("accepts whole numbers written with a fraction or exponent", () => {
    const puzzle = decodeDigitPuzzle(
      JSON.parse(
        '{"version":11.0,"title":"","width":4e0,"height":4.0,"givens":[[15.0,4e0]],"rules":{"boxes":{"width":2.0,"height":2}}}',
      ),
    );
    expect(formatDigitPuzzle(puzzle)).toContain('"givens": [\n    [15, 4]\n  ]');
  });

  it("accepts the edges of the format", () => {
    const corner = puzzleOf("9 by 9, a single given at I9");
    expect(corner.givens).toEqual([[80, 9]]);
    expect([...puzzleOf("Hundred-character title").title]).toHaveLength(100);
    // Givens that repeat a digit in a group are a valid file with no answer.
    expect(puzzleOf("9 by 9, two 9s in row 9").givens).toEqual([
      [72, 9],
      [80, 9],
    ]);
    expect(puzzleOf("Morning squares answer, every cell given").givens).toHaveLength(81);
  });

  it("dispatches each version to its own family", () => {
    const legacy = decodeDocument(readFixture("unique.json"));
    expect(isDigitPuzzle(legacy)).toBe(false);
    expect(legacy).toEqual(decodePuzzle(readFixture("unique.json")));
    expect(formatDocument(legacy)).toBe(formatPuzzle(legacy as Puzzle));
  });

  it("tells the color and region decoder that version 11 is a digit puzzle", () => {
    const message = messageOf(decodePuzzle, digitCase("Four corners").puzzle);
    expect(message).toBe(
      "Puzzle version 11 is a digit puzzle, not a color and region puzzle (versions 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 and 14); read it with decodeDocument or decodeDigitPuzzle",
    );
    expect(message).not.toMatch(/^Unsupported/);
  });

  it("tells the digit decoder that versions 1 to 10 belong to the other family", () => {
    expect(messageOf(decodeDigitPuzzle, readFixture("unique.json"))).toBe(
      "Puzzle version 1 is a color and region puzzle, not a digit puzzle (versions 11, 12 and 13); read it with decodeDocument or decodePuzzle",
    );
  });

  it("names every supported document version for an unknown one", () => {
    const version15 = { ...(malformedInput("version 14") as object), version: 15 };
    expect(messageOf(decodeDocument, version15)).toBe(
      "Unsupported puzzle version 15: this version of Logic Grids reads puzzle versions 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13 and 14",
    );
    expect(messageOf(decodeDigitPuzzle, version15)).toBe(
      "Unsupported puzzle version 15: this version of Logic Grids reads puzzle versions 11, 12 and 13",
    );
    expect(messageOf(decodeDocument, malformedInput("version 11 written as a string"))).toMatch(
      /^Unsupported puzzle version "11"/,
    );
    // The color and region decoder still lists only its own versions.
    expect(messageOf(decodePuzzle, version15)).toBe(
      "Unsupported puzzle version 15: this version of Logic Grids reads puzzle versions 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 and 14",
    );
  });

  it("reads a digit-shaped version 14 file as an invalid color and region puzzle", () => {
    // Version 14 continues the color and region family, so a digit file that claims it is invalid
    // there rather than unsupported, and the digit decoder names the other family.
    const message = messageOf(decodeDocument, malformedInput("version 14"));
    expect(message).toMatch(/^Invalid puzzle:\n- /);
    expect(message).toContain("- givens: Expected no excess property");
    expect(messageOf(decodeDigitPuzzle, malformedInput("version 14"))).toBe(
      "Puzzle version 14 is a color and region puzzle, not a digit puzzle (versions 11, 12 and 13); read it with decodeDocument or decodePuzzle",
    );
  });

  it("refuses every color and region malformed case as a document too", () => {
    for (const { input } of malformed) expect(() => decodeDocument(input)).toThrow(Error);
  });
});

describe("malformed digit puzzles", () => {
  it.each(digitMalformed.map((entry) => [entry.name, entry.puzzle] as const))(
    "rejects %s with a readable error",
    (_name, input) => {
      const message = messageOf(decodeDocument, input);
      expect(message).toMatch(/^(Invalid puzzle:\n- |Unsupported puzzle version )/);
      expect(message).not.toContain("[object Object]");
      expect(() => decodeRequest({ op: "solve", puzzle: input })).toThrow(Error);
    },
  );

  const problem = (name: string): string => messageOf(decodeDocument, malformedInput(name));

  it("locates problems with the board", () => {
    expect(problem("missing version")).toContain("- version: Missing key");
    expect(problem("width and height of 5")).toContain("- width: Expected 4 or 9, not 5");
    expect(problem("width and height of 5")).toContain("- height: Expected 4 or 9, not 5");
    expect(problem("width and height of 8")).toContain("- width: Expected 4 or 9, not 8");
    expect(problem("width 4 and height 9")).toContain(
      "- height: A digit puzzle is square, so its height must equal its width (4), not 9",
    );
    expect(problem("width 9 and height 4")).toContain("its height must equal its width (9), not 4");
    expect(problem("width 4.5")).toContain("- width: Expected an integer");
    expect(problem("title of 101 characters")).toContain("- title: The title is longer than 100 characters");
    expect(problem("title with an unpaired surrogate")).toContain("- title: The title contains an unpaired surrogate");
  });

  it("locates problems with the boxes", () => {
    expect(problem("3 by 3 boxes on 4 by 4")).toContain(
      "- rules.boxes: A 4 by 4 board needs 2 by 2 boxes or null, not 3 by 3",
    );
    expect(problem("2 by 2 boxes on 9 by 9")).toContain(
      "- rules.boxes: A 9 by 9 board needs 3 by 3 boxes or null, not 2 by 2",
    );
    expect(problem("1 by 4 boxes on 4 by 4")).toContain("needs 2 by 2 boxes or null, not 1 by 4");
    expect(problem("3 by 3 boxes on 9 by 9 written as 9 by 1")).toContain("not 9 by 1");
    expect(problem("0 by 0 boxes")).toContain("- rules.boxes.width: Expected a box side");
    expect(problem("boxes with an extra field")).toContain("- rules.boxes.shape: Expected no excess property");
    expect(problem("rules without boxes")).toContain("- rules.boxes: Missing key");
    expect(problem("rules with an extra field")).toContain("- rules.diagonals: Expected no excess property");
  });

  it("locates problems with the givens", () => {
    expect(problem("given cell 16 on 4 by 4")).toContain("- givens[0][0]: Cell 16 is outside the board (0 to 15)");
    expect(problem("given cell 81 on 9 by 9")).toContain("- givens[0][0]: Cell 81 is outside the board (0 to 80)");
    expect(problem("negative given cell")).toContain("- givens[0][0]: Expected a cell ID");
    expect(problem("given digit 0")).toContain("- givens[0][1]: Expected a digit (an integer from 1 to 9)");
    expect(problem("given digit 10 on 9 by 9")).toContain("- givens[0][1]: Expected a digit (an integer from 1 to 9)");
    expect(problem("given digit 5 on 4 by 4")).toContain(
      "- givens[0][1]: Digit 5 does not fit a 4 by 4 board (1 to 4)",
    );
    expect(problem("the same cell given twice with one digit")).toContain(
      "- givens[1][0]: Cell 1 has more than one given",
    );
    expect(problem("the same cell given twice with two digits")).toContain(
      "- givens[2][0]: Cell 1 has more than one given",
    );
    expect(problem("given with a third entry")).toContain("- givens[0][2]: Expected no excess property");
    expect(problem("given without a digit")).toContain("- givens[0][1]: Missing key");
  });

  it("refuses fields from the other family", () => {
    expect(problem("holes from the color and region versions")).toContain("- holes: Expected no excess property");
    expect(problem("answer mode from the color and region versions")).toContain(
      "- answerMode: Expected no excess property",
    );
    expect(problem("digits instead of givens")).toContain("- givens: Missing key");
    expect(problem("version 10 with givens")).toContain("- givens: Expected no excess property");
    expect(problem("version 11 with the version 10 fields")).toContain("- holes: Expected no excess property");
  });
});

describe("digit answers and engine messages", () => {
  const fourCorners = (): DigitPuzzle => puzzleOf("Four corners");
  const answer = answerOf(FOUR_CORNERS_ANSWER);

  it("decodes and writes a digit answer", () => {
    expect(decodeAnswer(answer)).toEqual(answer);
    expect(decodeAnswer(answer).digits).not.toBe(answer.digits);
    expect(formatAnswer(answerOf("1234"))).toBe(`{
  "colors": [],
  "edges": [],
  "digits": [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 4]
  ]
}`);
  });

  it("refuses answers that mix digits with another family", () => {
    for (const [field, mixed, issue] of [
      ["colors", { ...answer, colors: [[0, "blue"]] }, "- colors: An answer with digits belongs to a digit puzzle, so its colors must be empty"],
      ["edges", { ...answer, edges: [[0, 1, "open"]] }, "- edges: An answer with digits belongs to a digit puzzle, so its edges must be empty"],
      ["tiles", { ...answer, tiles: [] }, "- tiles: An answer with digits belongs to a digit puzzle, so it cannot have tiles"],
    ] as const) {
      expect(messageOf(decodeAnswer, mixed), field).toContain(issue);
    }
    expect(messageOf(decodeAnswer, { ...answer, digits: [[0, 10]] })).toContain(
      "- digits[0][1]: Expected a digit (an integer from 1 to 9)",
    );
    expect(messageOf(decodeAnswer, { ...answer, digits: [[0, 1, 1]] })).toContain(
      "- digits[0][2]: Expected no excess property",
    );
    expect(messageOf(decodeAnswer, { colors: [], edges: [], digits: null })).toContain("- digits: Expected array");
  });

  it("decodes solve and check requests for digit puzzles", () => {
    const puzzle = fourCorners();
    const solve = decodeRequest({ op: "solve", puzzle, limit: 3 });
    expect(solve).toEqual({ op: "solve", puzzle, limit: 3 });
    expect(solve.puzzle).not.toBe(puzzle);
    const check = decodeRequest({ op: "check", puzzle, answer });
    expect(check).toEqual({ op: "check", puzzle, answer });
    expectTypeOf<SolveRequest["puzzle"]>().toEqualTypeOf<PuzzleDocument>();
    expectTypeOf<CheckRequest["puzzle"]>().toEqualTypeOf<PuzzleDocument>();
    expectTypeOf<Answer["digits"]>().toEqualTypeOf<CellDigit[] | undefined>();
  });

  it("still decodes requests for earlier puzzles with their usual answers", () => {
    const puzzle = decodePuzzle(readFixture("unique.json"));
    const legacy = expected["unique.json"].solutions[0]!;
    expect(decodeRequest({ op: "solve", puzzle })).toEqual({ op: "solve", puzzle });
    expect(decodeRequest({ op: "check", puzzle, answer: legacy })).toEqual({ op: "check", puzzle, answer: legacy });
  });

  it("refuses a check whose answer belongs to the other family", () => {
    const legacyPuzzle = decodePuzzle(readFixture("unique.json"));
    const legacy = expected["unique.json"].solutions[0]!;
    expect(messageOf(decodeRequest, { op: "check", puzzle: fourCorners(), answer: legacy })).toContain(
      "- answer.digits: An answer to a digit puzzle must list its digits",
    );
    expect(
      messageOf(decodeRequest, { op: "check", puzzle: legacyPuzzle, answer: { colors: [], edges: [], digits: [] } }),
    ).toContain("- answer.digits: A version 1 puzzle has no digits, so its answer cannot list them");
    // Digits beside colors are malformed for every puzzle, before the families are compared.
    expect(messageOf(decodeRequest, { op: "check", puzzle: legacyPuzzle, answer: { ...legacy, digits: [] } })).toContain(
      "- answer.colors: An answer with digits belongs to a digit puzzle, so its colors must be empty",
    );
  });

  it("decodes responses carrying digit answers and refuses malformed ones", () => {
    const response = { status: "multiple", solutions: [answerOf(FOUR_CORNERS_ANSWER), answerOf(FOUR_CORNERS_SECOND)] };
    expect(decodeResponse(response)).toEqual(response);
    expect(decodeResponse({ status: "inconclusive", solutions: [answer] })).toEqual({
      status: "inconclusive",
      solutions: [answer],
    });
    expect(() => decodeResponse({ status: "unique", solutions: [{ ...answer, colors: [[0, "blue"]] }] })).toThrow(
      /colors must be empty/,
    );
    expect(() => decodeResponse({ status: "unique", solutions: [{ ...answer, digits: [[0, 0]] }] })).toThrow(
      /Expected a digit/,
    );
    expect(() => decodeResponse({ status: "unique", solutions: [answer, answer] })).toThrow();
  });

  it("checks every digit-check fixture's answer structure the way the engine must", () => {
    for (const entry of digitChecks) {
      const request = { op: "check", puzzle: entry.puzzle, answer: entry.answer };
      // Structural problems that are malformed for every puzzle may already fail here; the rest
      // depend on the puzzle and are the engine's check. Valid and invalid answers always decode.
      if (entry.status !== "error") expect(() => decodeRequest(request), entry.name).not.toThrow();
    }
  });
});

describe("digit puzzle answers, counted independently of the engine", () => {
  it("counts 288 boxed and 576 unboxed blank 4 by 4 boards with three methods", () => {
    for (const [name, count] of [
      ["Blank 4 by 4", 288],
      ["Blank 4 by 4 without boxes", 576],
    ] as const) {
      const puzzle = puzzleOf(name);
      const byCells = solveByCells(puzzle);
      const byCover = solveByExactCover(puzzle);
      const byRows = solveByRowPermutations(puzzle);
      expect(byCells).toHaveLength(count);
      expect(new Set(byCells).size).toBe(count);
      expect(new Set(byCover)).toEqual(new Set(byCells));
      expect(new Set(byRows)).toEqual(new Set(byCells));
    }
    // Every boxed board is also a Latin square.
    const boxed = new Set(solveByRowPermutations(puzzleOf("Blank 4 by 4")));
    const latin = new Set(solveByRowPermutations(puzzleOf("Blank 4 by 4 without boxes")));
    expect([...boxed].every((board) => latin.has(board))).toBe(true);
  });

  it("finds the issue's Four corners answers, and the second fails with boxes", () => {
    const boxed = puzzleOf("Four corners");
    const open = puzzleOf("Four corners without boxes");
    for (const solve of [solveByCells, solveByExactCover, solveByRowPermutations]) {
      expect(solve(boxed)).toEqual([FOUR_CORNERS_ANSWER]);
      expect(new Set(solve(open))).toEqual(new Set([FOUR_CORNERS_ANSWER, FOUR_CORNERS_SECOND]));
    }
    expect(isCompletion(open, FOUR_CORNERS_SECOND)).toBe(true);
    expect(isCompletion(boxed, FOUR_CORNERS_SECOND)).toBe(false);
    expect(solveByCells(puzzleOf("Four corners without boxes, A1 is 4"))).toEqual([FOUR_CORNERS_SECOND]);
  });

  it("finds the issue's Morning squares answers with two methods", () => {
    const morning = puzzleOf("Morning squares");
    expect(solveByCells(morning)).toEqual([MORNING_ANSWER]);
    expect(solveByExactCover(morning)).toEqual([MORNING_ANSWER]);
    const withoutC1 = puzzleOf("Morning squares without C1");
    expect(withoutC1.givens).toHaveLength(39);
    for (const solve of [solveByCells, solveByExactCover]) {
      expect(new Set(solve(withoutC1))).toEqual(new Set([MORNING_ANSWER, MORNING_SECOND]));
    }
    for (const name of ["Morning squares with F1 as 7", "Morning squares with A1 as 6"]) {
      expect(solveByCells(puzzleOf(name)), name).toEqual([]);
      expect(solveByExactCover(puzzleOf(name)), name).toEqual([]);
    }
  });

  it("separates a hidden contradiction from a direct duplicate", () => {
    expect(directClash(puzzleOf("Morning squares with F1 as 7"))).toBe(false);
    expect(directClash(puzzleOf("Morning squares with A1 as 6"))).toBe(true);
    expect(directClash(puzzleOf("Four corners, D2 is 3 without a direct clash"))).toBe(false);
    expect(directClash(puzzleOf("4 by 4, three givens without a clash and no answer"))).toBe(false);
    expect(directClash(puzzleOf("4 by 4, two 1s on a box diagonal"))).toBe(true);
    expect(directClash(puzzleOf("4 by 4 without boxes, two 1s on a box diagonal"))).toBe(false);
    expect(directClash(puzzleOf("Four corners"))).toBe(false);
    expect(directClash(puzzleOf("Morning squares"))).toBe(false);
  });

  it("completes Morning squares by repeatedly filling a cell with one possible digit", () => {
    expect(gridText(fillSingles(puzzleOf("Morning squares")))).toBe(MORNING_ANSWER);
    expect(gridText(fillSingles(puzzleOf("Four corners")))).toBe(FOUR_CORNERS_ANSWER);
    // Night watch needs more than single candidates, so it exercises the search.
    expect(fillSingles(puzzleOf("Night watch, 23 givens beyond single-candidate steps"))).toContain(0);
  });

  it.each(digits.map((entry) => [entry.name, entry] as const))(
    "confirms the %s status with two methods",
    (_name, entry) => {
      const puzzle = decodeDigitPuzzle(entry.puzzle);
      const byCells = solveByCells(puzzle, 2);
      const byCover = solveByExactCover(puzzle, 2);
      expect(digitStatus(byCells.length)).toBe(entry.status);
      expect(digitStatus(byCover.length)).toBe(entry.status);
      for (const board of [...byCells, ...byCover]) expect(isCompletion(puzzle, board)).toBe(true);
      if (puzzle.width === 4) {
        expect(digitStatus(Math.min(solveByRowPermutations(puzzle).length, 2))).toBe(entry.status);
      }
    },
  );

  it("pins the unique answers that variants share", () => {
    for (const [answer, names] of [
      [MORNING_ANSWER, ["Morning squares", "Morning squares, givens listed in reverse", "Morning squares answer, I9 the only empty cell", "Morning squares answer, every cell given", "Morning squares answer without boxes, I9 the only empty cell"]],
      [MORNING_SECOND, ["Morning squares without C1, I9 given as 8"]],
      [FOUR_CORNERS_ANSWER, ["Four corners", "Four corners, givens listed in reverse", "4 by 4, every cell given", "4 by 4, D4 the only empty cell", "Hundred-character title"]],
      [FOUR_CORNERS_SECOND, ["Four corners without boxes, A1 is 4"]],
    ] as const) {
      for (const name of names) expect(solveByCells(puzzleOf(name), 2), name).toEqual([answer]);
    }
  });

  // Version 13 verdicts depend on shading too; digit-runs.test.ts confirms them.
  it.each(
    digitChecks
      .filter((entry) => entry.status !== "error" && entry.puzzle.version !== 13)
      .map((entry) => [entry.name, entry] as const),
  )(
    "confirms the %s verdict independently",
    (_name, entry) => {
      const puzzle = decodeDigitPuzzle(entry.puzzle);
      const answer = decodeAnswer(entry.answer);
      const text = (answer.digits ?? []).map(([, digit]) => digit).join("");
      expect(answer.digits?.every(([cell], index) => cell === index)).toBe(true);
      expect(isCompletion(puzzle, text) ? "valid" : "invalid").toBe(entry.status);
    },
  );

  it("marks each malformed check answer as malformed for its puzzle", () => {
    // Version 13 answers may also need shaded cells; digit-runs.test.ts covers them.
    for (const entry of digitChecks.filter(
      (candidate) => candidate.status === "error" && candidate.puzzle.version !== 13,
    )) {
      const answer = entry.answer as Partial<Answer> & Record<string, unknown>;
      const document = decodeDocument(entry.puzzle);
      const n = isDigitPuzzle(document) ? document.width : 0;
      const digitsList = answer.digits;
      const wellFormed =
        isDigitPuzzle(document) &&
        Object.keys(answer).every((key) => ["colors", "edges", "digits"].includes(key)) &&
        answer.colors?.length === 0 &&
        answer.edges?.length === 0 &&
        Array.isArray(digitsList) &&
        digitsList.length === n * n &&
        digitsList.every(
          (pair, index) =>
            Array.isArray(pair) && pair.length === 2 && pair[0] === index && Number.isInteger(pair[1]) && pair[1]! >= 1 && pair[1]! <= n,
        );
      expect(wellFormed, entry.name).toBe(false);
    }
  });
});
