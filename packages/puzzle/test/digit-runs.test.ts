import { describe, expect, expectTypeOf, it } from "vitest";
import {
  allDigitGroups,
  decodeAnswer,
  decodeDigitPuzzle,
  decodeDocument,
  decodeRequest,
  decodeResponse,
  digitGroupsOf,
  digitShadingOf,
  formatAnswer,
  formatDigitPuzzle,
  formatDocument,
  HINTS_UNAVAILABLE_WITH_SHADING,
  isDigitPuzzle,
} from "../src/index.ts";
import type { Answer, DigitPuzzle, DigitPuzzleV13, DigitShading, RunLine } from "../src/index.ts";
import { answerOf, solveByCells, solveByExactCover, solveByRowPermutations } from "./enumerate-digits.ts";
import {
  fitsShading,
  linkedAnswers,
  shadeDigits,
  shadedCells,
  shadingAnswerCount,
  shadingByBoards,
  shadingByColumns,
  shadingByRows,
  solvesShading,
} from "./enumerate-shading.ts";
import { digitCase, digitChecks, digitHints, digitMalformed, digitRunCases } from "./fixtures.ts";

/** The issue's linked answer, read by row: 1243 / 4312 / 2134 / 3421. */
const EVEN_PICTURE = "1243431221343421";
/** The unique answer once column D's clue becomes 1 1. */
const COLUMN_D_ONE_ONE = "1342421321343421";

/** Even picture exactly as `formatDigitPuzzle` writes it. */
const EVEN_PICTURE_TEXT = `{
  "version": 13,
  "title": "Even picture",
  "width": 4,
  "height": 4,
  "givens": [
    [0, 1],
    [2, 4],
    [6, 1]
  ],
  "rules": {
    "boxes": { "width": 2, "height": 2 },
    "groups": [],
    "shading": {
      "rows": [null, null, [1, 1], [2]],
      "columns": [null, null, null, [2]],
      "digits": [2, 4]
    }
  }
}
`;

const puzzleOf = (name: string): DigitPuzzle => decodeDigitPuzzle(digitCase(name).puzzle);
const shadingFor = (name: string): DigitShading => {
  const shading = digitShadingOf(puzzleOf(name));
  if (shading === null) throw new Error(`${name} has no shading`);
  return shading;
};

/** The same puzzle with one line clue replaced. */
function withLine(puzzle: DigitPuzzle, field: "rows" | "columns", index: number, clue: RunLine): DigitPuzzleV13 {
  const shading = digitShadingOf(puzzle)!;
  const lines = [...shading[field]];
  lines[index] = clue;
  return {
    ...(puzzle as DigitPuzzleV13),
    rules: { ...puzzle.rules, groups: digitGroupsOf(puzzle), shading: { ...shading, [field]: lines } },
  };
}

function messageOf(decode: (input: unknown) => unknown, input: unknown): string {
  try {
    decode(input);
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error(`${JSON.stringify(input)} decoded`);
}

const problem = (name: string): string => {
  const entry = digitMalformed.find((candidate) => candidate.name === name);
  if (!entry) throw new Error(`No malformed digit input named ${name}`);
  return messageOf(decodeDocument, entry.puzzle);
};

const runChecks = digitChecks.filter((entry) => entry.puzzle.version === 13);

describe("version 13 digit documents", () => {
  it("adds shading to the version 12 rules in the types", () => {
    expectTypeOf<DigitPuzzleV13["rules"]["shading"]>().toEqualTypeOf<DigitShading | null>();
    expectTypeOf<DigitPuzzleV13["rules"]["groups"]>().toEqualTypeOf<number[][]>();
    expectTypeOf<DigitShading["digits"]>().toEqualTypeOf<number[] | null>();
    expectTypeOf<DigitShading["rows"]>().toEqualTypeOf<RunLine[]>();
    expectTypeOf<Answer["shaded"]>().toEqualTypeOf<number[] | undefined>();
  });

  it("puts Even picture first and names every case once", () => {
    expect(digitRunCases[0]).toMatchObject({ name: "Even picture", status: "unique" });
    expect(new Set(digitRunCases.map(({ name }) => name)).size).toBe(digitRunCases.length);
  });

  it("decodes and writes Even picture unchanged, rule keys in the order boxes, groups, shading", () => {
    const puzzle = decodeDocument(JSON.parse(EVEN_PICTURE_TEXT));
    expect(isDigitPuzzle(puzzle)).toBe(true);
    expect(puzzle).toEqual(digitCase("Even picture").puzzle);
    expect(formatDocument(puzzle)).toBe(EVEN_PICTURE_TEXT);
    expect(Object.keys(JSON.parse(formatDocument(puzzle)).rules)).toEqual(["boxes", "groups", "shading"]);
    expect(Object.keys(JSON.parse(formatDocument(puzzle)).rules.shading)).toEqual(["rows", "columns", "digits"]);
  });

  it("writes null shading and null shaded digits on one line", () => {
    expect(formatDigitPuzzle(puzzleOf("Even picture without shading"))).toContain(
      '"rules": {\n    "boxes": { "width": 2, "height": 2 },\n    "groups": [],\n    "shading": null\n  }\n}\n',
    );
    expect(formatDigitPuzzle(puzzleOf("Four corners with an independent ring"))).toContain(
      '"shading": {\n      "rows": [[4], [1, 1], [1, 1], [4]],\n      "columns": [[4], [1, 1], [1, 1], [4]],\n      "digits": null\n    }',
    );
    expect(formatDigitPuzzle(puzzleOf("Four corners, every line explicitly unshaded"))).toContain(
      '"rows": [[], [], [], []]',
    );
    expect(formatDigitPuzzle(puzzleOf("Even picture as version 12"))).not.toContain("shading");
  });

  it.each(digitRunCases.map((entry) => [entry.name, entry] as const))(
    "round-trips %s, keeping clue and digit order",
    (_name, entry) => {
      const puzzle = decodeDocument(entry.puzzle);
      expect(puzzle).toEqual(entry.puzzle);
      const text = formatDocument(puzzle);
      expect(decodeDocument(JSON.parse(text))).toEqual(puzzle);
      expect(formatDocument(decodeDocument(JSON.parse(text)))).toBe(text);
    },
  );

  it("keeps shaded digits in file order", () => {
    expect(shadingFor("Even picture with the shaded digits listed as 4 and 2").digits).toEqual([4, 2]);
    expect(shadingFor("Crossing nine, every digit shaded but row 5 explicitly unshaded").digits).toEqual([
      9, 8, 7, 6, 5, 4, 3, 2, 1,
    ]);
  });

  it("returns shading that shares no arrays with the input", () => {
    const input = digitCase("Even picture").puzzle as DigitPuzzleV13;
    const puzzle = decodeDigitPuzzle(input) as DigitPuzzleV13;
    const [shading, original] = [puzzle.rules.shading!, input.rules.shading!];
    expect(shading).not.toBe(original);
    expect(shading.rows).not.toBe(original.rows);
    expect(shading.rows[2]).not.toBe(original.rows[2]);
    expect(shading.digits).not.toBe(original.digits);
    shading.rows[2]![0] = 3;
    shading.digits![0] = 1;
    expect(original.rows[2]).toEqual([1, 1]);
    expect(original.digits).toEqual([2, 4]);
  });

  it("reads shading with digitShadingOf and groups of every version with digitGroupsOf", () => {
    const even = puzzleOf("Even picture");
    expect(digitShadingOf(even)).toBe((even as DigitPuzzleV13).rules.shading);
    expect(digitShadingOf(even)).toEqual({
      rows: [null, null, [1, 1], [2]],
      columns: [null, null, null, [2]],
      digits: [2, 4],
    });
    expect(digitShadingOf(puzzleOf("Even picture without shading"))).toBeNull();
    expect(digitShadingOf(puzzleOf("Even picture as version 12"))).toBeNull();
    expect(digitShadingOf(puzzleOf("Four corners"))).toBeNull();
    expect(digitShadingOf(puzzleOf("Four corners with an independent ring"))?.digits).toBeNull();
    const groups = puzzleOf("Three and two, Group 1 only, row 2 a run of 2 for 1 and 3");
    expect(digitGroupsOf(groups)).toEqual([[5, 9, 14]]);
    expect(digitGroupsOf(groups)).toBe((groups as DigitPuzzleV13).rules.groups);
    expect(digitGroupsOf(even)).toEqual([]);
    expect(allDigitGroups(groups).filter(({ kind }) => kind === "group")).toEqual([
      { kind: "group", index: 0, cells: [5, 9, 14] },
    ]);
  });
});

describe("malformed version 13 shading", () => {
  it("requires shading in version 13 only, and groups beside it", () => {
    expect(problem("version 13 without shading")).toContain("- rules.shading: Missing key");
    expect(problem("version 13 without groups")).toContain("- rules.groups: Missing key");
    expect(problem("version 12 with shading")).toContain("- rules.shading: Expected no excess property");
    expect(problem("version 12 with null shading")).toContain("- rules.shading: Expected no excess property");
    expect(problem("version 11 with shading")).toContain("- rules.shading: Expected no excess property");
    expect(problem("version 10 with digit shading")).toContain("- rules.shading: Expected no excess property");
    // Version 14 is a color and region version, so a digit file claiming it is invalid there.
    expect(problem("version 14")).toContain("- givens: Expected no excess property");
    const version15 = { ...(digitMalformed.find((entry) => entry.name === "version 14")!.puzzle as object), version: 15 };
    expect(messageOf(decodeDocument, version15)).toMatch(/^Unsupported puzzle version 15/);
  });

  it("locates problems with the shading object and its fields", () => {
    expect(problem("shading as an array")).toContain("- rules.shading: Expected");
    expect(problem("shading as false")).toContain("- rules.shading: Expected");
    expect(problem("shading without rows")).toContain("- rules.shading.rows: Missing key");
    expect(problem("shading without columns")).toContain("- rules.shading.columns: Missing key");
    expect(problem("shading without digits")).toContain("- rules.shading.digits: Missing key");
    expect(problem("shading with an extra field")).toContain("- rules.shading.ink: Expected no excess property");
  });

  it("counts one clue per row and per column", () => {
    expect(problem("shading with three row clues on 4 by 4")).toContain(
      "- rules.shading.rows: Expected 4 row clues, one per row, but found 3",
    );
    expect(problem("shading with five column clues on 4 by 4")).toContain(
      "- rules.shading.columns: Expected 4 column clues, one per column, but found 5",
    );
    expect(problem("shading with eight row clues on 9 by 9")).toContain(
      "- rules.shading.rows: Expected 9 row clues, one per row, but found 8",
    );
  });

  it("limits runs to the board's side, but not to what fits the line", () => {
    expect(problem("shading row clue as a number")).toContain("- rules.shading.rows[3]: Expected array");
    expect(problem("shading row clue as a string")).toContain("- rules.shading.rows[3]: Expected array");
    expect(problem("shading run of 0")).toContain("- rules.shading.rows[3][0]: Expected a run length");
    expect(problem("shading negative run")).toContain("- rules.shading.rows[3][0]: Expected a run length");
    expect(problem("shading fractional run")).toContain("- rules.shading.rows[3][0]: Expected an integer");
    expect(problem("shading run of 5 on 4 by 4")).toContain(
      "- rules.shading.columns[3][0]: Run length 5 in column D does not fit a 4 by 4 board (1 to 4)",
    );
    expect(problem("shading run of 10 on 9 by 9")).toContain("- rules.shading.rows[0][0]: Expected a run length");
    expect(problem("shading five runs in a line on 4 by 4")).toContain(
      "- rules.shading.rows[2]: Row 3 lists 5 runs; a line of a 4 by 4 board lists at most 4",
    );
    expect(problem("shading ten runs in a line on 9 by 9")).toContain(
      "- rules.shading.rows[0]: Expected at most 9 runs in one line",
    );
    // Too long for a line, yet valid: such puzzles have no answer.
    for (const name of [
      "Even picture with row 3 as 2 2, too long for its line",
      "Even picture with row 3 as 1 1 1 1, too long for its line",
      "Crossing nine with independent row 1 as 5 4, too long for its line",
      "Crossing nine with independent row 1 as nine runs of 1",
    ]) {
      expect(digitCase(name).status, name).toBe("none");
      expect(() => puzzleOf(name), name).not.toThrow();
    }
  });

  it("requires distinct shaded digits that fit the board, or null", () => {
    expect(problem("shading with no shaded digits")).toContain(
      "- rules.shading.digits: Expected at least one shaded digit, or null for shading chosen independently of digits",
    );
    expect(problem("shading digit 5 on 4 by 4")).toContain(
      "- rules.shading.digits[1]: Digit 5 does not fit a 4 by 4 board (1 to 4)",
    );
    expect(problem("shading digit 0")).toContain("- rules.shading.digits[0]: Expected a digit");
    expect(problem("shading digit 10 on 9 by 9")).toContain("- rules.shading.digits[1]: Expected a digit");
    expect(problem("shading digit listed twice")).toContain(
      "- rules.shading.digits[2]: Digit 2 is listed more than once among the shaded digits",
    );
    expect(problem("shading digits as a number")).toContain("- rules.shading.digits: Expected");
    expect(problem("shading digit as a string")).toContain("- rules.shading.digits[0]: Expected");
    expect(problem("shading digits as true")).toContain("- rules.shading.digits: Expected");
  });
});

describe("version 13 answers and requests", () => {
  const even = (): DigitPuzzle => puzzleOf("Even picture");
  const ring = (): DigitPuzzle => puzzleOf("Four corners with an independent ring");
  const ringAnswer = (): Answer => ({ ...answerOf("1234341241232341"), shaded: shadedCells("1111100110011111") });

  it("requires shaded cells exactly when shading is independent", () => {
    expect(decodeRequest({ op: "check", puzzle: ring(), answer: ringAnswer() })).toEqual({
      op: "check",
      puzzle: ring(),
      answer: ringAnswer(),
    });
    expect(messageOf(decodeRequest, { op: "check", puzzle: ring(), answer: answerOf("1234341241232341") })).toContain(
      "- answer.shaded: This puzzle's shading is chosen independently of its digits, so its answer must list its shaded cells",
    );
    for (const puzzle of [even(), puzzleOf("Even picture without shading"), puzzleOf("Even picture as version 12"), puzzleOf("Four corners")]) {
      expect(
        messageOf(decodeRequest, { op: "check", puzzle, answer: { ...answerOf(EVEN_PICTURE), shaded: [] } }),
        puzzle.title,
      ).toContain("- answer.shaded: Only an answer to a version 13 puzzle whose shaded digits are null can list shaded cells");
    }
    expect(decodeRequest({ op: "check", puzzle: even(), answer: answerOf(EVEN_PICTURE) })).toMatchObject({
      answer: { digits: answerOf(EVEN_PICTURE).digits },
    });
  });

  it("accepts an empty shaded list and refuses unordered, repeated or digitless ones", () => {
    expect(decodeAnswer({ ...answerOf(EVEN_PICTURE), shaded: [] })).toEqual({ ...answerOf(EVEN_PICTURE), shaded: [] });
    expect(messageOf(decodeAnswer, { ...answerOf(EVEN_PICTURE), shaded: [3, 2] })).toContain(
      "- shaded[1]: Shaded cells are listed in strictly increasing order, so cell 2 cannot follow cell 3",
    );
    expect(messageOf(decodeAnswer, { ...answerOf(EVEN_PICTURE), shaded: [4, 4] })).toContain(
      "- shaded[1]: Shaded cells are listed in strictly increasing order, so cell 4 cannot follow cell 4",
    );
    expect(messageOf(decodeAnswer, { colors: [], edges: [], shaded: [] })).toContain(
      "- shaded: Only an answer with digits can list shaded cells",
    );
    expect(messageOf(decodeAnswer, { ...answerOf(EVEN_PICTURE), shaded: [-1] })).toContain("- shaded[0]: Expected a cell ID");
  });

  it("writes shaded cells on one line after the digits and copies them", () => {
    const answer = ringAnswer();
    const text = formatAnswer(answer);
    expect(text.endsWith(',\n  "shaded": [0, 1, 2, 3, 4, 7, 8, 11, 12, 13, 14, 15]\n}')).toBe(true);
    expect(decodeAnswer(JSON.parse(text))).toEqual(answer);
    expect(formatAnswer(answerOf(EVEN_PICTURE))).not.toContain("shaded");
    expect(formatAnswer({ ...answerOf(EVEN_PICTURE), shaded: [] })).toContain('"shaded": []');
    const copy = decodeAnswer(answer);
    expect(copy.shaded).not.toBe(answer.shaded);
  });

  it("decodes solve responses whose answers list shaded cells", () => {
    const response = { status: "unique", solutions: [ringAnswer()] };
    expect(decodeResponse(response)).toEqual(response);
  });

  it("refuses hints on grids with run clues, and gives them without shading", () => {
    for (const puzzle of [even(), ring()]) {
      expect(messageOf(decodeRequest, { op: "hint", puzzle, entries: [] })).toBe(
        `Invalid engine request:\n- puzzle.rules.shading: ${HINTS_UNAVAILABLE_WITH_SHADING}`,
      );
    }
    expect(HINTS_UNAVAILABLE_WITH_SHADING).toBe("Hints are unavailable on grids with run clues.");
    const plain = puzzleOf("Even picture without shading");
    expect(decodeRequest({ op: "hint", puzzle: plain, entries: [[1, 2]] })).toEqual({
      op: "hint",
      puzzle: plain,
      entries: [[1, 2]],
    });
  });

  it("lists version 13 hint cases in the shared hint fixture", () => {
    const v13 = digitHints.filter(({ request }) => (request.puzzle as { version?: number }).version === 13);
    expect(v13.map(({ name, expected }) => [name, expected.status])).toEqual([
      ["Example 1 as version 13 without shading", "hint"],
      ["Even picture, a grid with run clues", "error"],
      ["Example 1 with independent shading", "error"],
      ["Even picture with entries", "error"],
    ]);
  });
});

describe("shading, counted independently of the engine", () => {
  it("counts the issue's 12 digit grids, 512 shading boards and 6,144 pairs", () => {
    const plain = puzzleOf("Even picture without shading");
    const grids = solveByCells(plain);
    expect(grids).toHaveLength(12);
    expect(new Set(solveByExactCover(plain))).toEqual(new Set(grids));
    expect(new Set(solveByRowPermutations(plain))).toEqual(new Set(grids));
    const shading = shadingFor("Even picture");
    const boards = shadingByBoards(shading);
    expect(boards).toHaveLength(512);
    expect(new Set(shadingByRows(4, shading))).toEqual(new Set(boards));
    expect(new Set(shadingByColumns(4, shading))).toEqual(new Set(boards));
    expect(grids.length * boards.length).toBe(6144);
    const independent = puzzleOf("Even picture with shading chosen independently");
    expect(shadingAnswerCount(independent, Infinity)).toBe(6144);
  });

  it("finds one linked answer, 1243 / 4312 / 2134 / 3421, checking both rules on each grid", () => {
    const even = puzzleOf("Even picture");
    expect(linkedAnswers(even)).toEqual([EVEN_PICTURE]);
    // Filter each grid by its own shading: never pair witnesses from separate searches.
    const shading = shadingFor("Even picture");
    const grids = solveByCells(puzzleOf("Even picture without shading"));
    const kept = grids.filter((grid) => fitsShading(4, shading, [...shadeDigits(grid, [2, 4])].map(Number)));
    expect(kept).toEqual([EVEN_PICTURE]);
    // The board shaded by the answer is one of the 512, so each half has many answers alone.
    expect(shadingByBoards(shading)).toContain(shadeDigits(EVEN_PICTURE, [2, 4]));
  });

  it("leaves exactly two answers when any one of the three run clues is removed", () => {
    const even = puzzleOf("Even picture");
    for (const [field, index] of [
      ["rows", 2],
      ["rows", 3],
      ["columns", 3],
    ] as const) {
      const answers = linkedAnswers(withLine(even, field, index, null));
      expect(answers, `${field} ${index}`).toHaveLength(2);
      expect(answers).toContain(EVEN_PICTURE);
    }
    expect(linkedAnswers(puzzleOf("Even picture without the row 3 clue"))).toHaveLength(2);
    expect(linkedAnswers(puzzleOf("Even picture without the row 4 clue"))).toHaveLength(2);
    expect(linkedAnswers(puzzleOf("Even picture without the column D clue"))).toHaveLength(2);
  });

  it("has no answer with column D as 3 and another unique answer with column D as 1 1", () => {
    expect(linkedAnswers(puzzleOf("Even picture with column D as 3"))).toEqual([]);
    expect(linkedAnswers(puzzleOf("Even picture with column D as 1 1"))).toEqual([COLUMN_D_ONE_ONE]);
  });

  it("links any set of digits, not only the even ones", () => {
    const even = puzzleOf("Even picture");
    expect(linkedAnswers(puzzleOf("Even picture with 1 and 3 shaded"))).toHaveLength(1);
    expect(linkedAnswers(puzzleOf("Even picture with 1 and 2 shaded"))).toHaveLength(1);
    expect(linkedAnswers(puzzleOf("Even picture with 3 and 4 shaded"))).toHaveLength(1);
    expect(linkedAnswers(puzzleOf("Even picture with the shaded digits listed as 4 and 2"))).toEqual(linkedAnswers(even));
    // A single digit shades one cell per row, so row 3's two runs and row 4's run of 2 cannot hold.
    expect(linkedAnswers(puzzleOf("Even picture with only 1 shaded"))).toEqual([]);
    expect(linkedAnswers(puzzleOf("Even picture with every digit shaded"))).toEqual([]);
    expect(linkedAnswers(puzzleOf("Even picture, every digit shaded and every row a run of 4"))).toHaveLength(12);
    expect(linkedAnswers(puzzleOf("Even picture with every line unclued"))).toHaveLength(12);
  });

  it("applies shading beside custom groups and without boxes", () => {
    expect(solveByCells(puzzleOf("Three and two, Group 1 only, without shading"))).toHaveLength(2);
    expect(linkedAnswers(puzzleOf("Three and two, Group 1 only, row 2 a run of 2 for 1 and 3"))).toHaveLength(1);
    expect(solveByCells(puzzleOf("Even picture without boxes"))).toHaveLength(16);
    expect(linkedAnswers(puzzleOf("Even picture without boxes"))).toHaveLength(3);
    expect(linkedAnswers(puzzleOf("Even picture without boxes, other clues"))).toEqual(["1243431224313124"]);
  });

  it("selects one of Crossing nine's 217 grids without groups by shading", () => {
    const odd = puzzleOf("Crossing nine without groups, columns C and G for odd digits");
    expect(solveByCells(puzzleOf("Crossing nine without groups, column C for odd digits"))).toHaveLength(217);
    expect(linkedAnswers(odd)).toHaveLength(1);
    expect(linkedAnswers(puzzleOf("Crossing nine without groups, column C for odd digits")).length).toBeGreaterThan(1);
    expect(linkedAnswers(puzzleOf("Crossing nine without groups, columns F and G for even digits"))).toHaveLength(1);
    expect(linkedAnswers(puzzleOf("Crossing nine without groups, every row a run of 1 for 9"))).toHaveLength(217);
  });

  it("multiplies independent digit grids by independent shading boards", () => {
    expect(shadingByRows(4, shadingFor("Four corners with an independent ring"))).toEqual(["1111100110011111"]);
    expect(shadingByBoards(shadingFor("Four corners, every line explicitly unshaded"))).toEqual(["0".repeat(16)]);
    expect(shadingAnswerCount(puzzleOf("Four corners with an independent ring"))).toBe(1);
    expect(shadingAnswerCount(puzzleOf("Four corners without boxes, independent ring"))).toBe(2);
    expect(shadingAnswerCount(puzzleOf("Four corners, independent shading with every line unclued"), Infinity)).toBe(65536);
    const frame = shadingFor("Crossing nine with an independent frame");
    expect(shadingByRows(9, frame)).toEqual(["111111111" + "100000001".repeat(7) + "111111111"]);
    expect(shadingByColumns(9, frame)).toEqual(shadingByRows(9, frame));
    expect(shadingByRows(9, shadingFor("Crossing nine with an independent frame, columns only"), 3)).toHaveLength(3);
  });

  it.each(digitRunCases.map((entry) => [entry.name, entry] as const))(
    "confirms the %s status independently",
    (_name, entry) => {
      const puzzle = decodeDigitPuzzle(entry.puzzle);
      const count = shadingAnswerCount(puzzle);
      expect(count === 0 ? "none" : count === 1 ? "unique" : "multiple").toBe(entry.status);
    },
    30_000,
  );

  it("covers linked and independent shading, both sizes, groups and boxes off in the fixture", () => {
    const shadings = digitRunCases.map(({ puzzle }) => digitShadingOf(decodeDigitPuzzle(puzzle)));
    expect(shadings.some((shading) => shading?.digits === null)).toBe(true);
    expect(shadings.some((shading) => shading !== null && shading.digits !== null)).toBe(true);
    expect(new Set(digitRunCases.map(({ puzzle }) => puzzle.width))).toEqual(new Set([4, 9]));
    expect(digitRunCases.some(({ puzzle }) => puzzle.rules.boxes === null && digitShadingOf(puzzle) !== null)).toBe(true);
    expect(digitRunCases.some(({ puzzle }) => digitGroupsOf(puzzle).length > 0 && digitShadingOf(puzzle) !== null)).toBe(
      true,
    );
    expect(new Set(digitRunCases.map(({ status }) => status))).toEqual(new Set(["none", "unique", "multiple"]));
  });
});

describe("version 13 check fixtures", () => {
  it("cover every verdict, both kinds of shading and both sizes", () => {
    expect(new Set(runChecks.map(({ status }) => status))).toEqual(new Set(["valid", "invalid", "error"]));
    expect(runChecks.some(({ puzzle }) => puzzle.width === 9)).toBe(true);
    expect(runChecks.some(({ answer }) => (answer as Answer).shaded?.length === 0)).toBe(true);
  });

  it.each(
    runChecks.filter(({ status }) => status !== "error").map((entry) => [entry.name, entry] as const),
  )("confirms the %s verdict independently", (_name, entry) => {
    const puzzle = decodeDigitPuzzle(entry.puzzle);
    const answer = decodeAnswer(entry.answer);
    expect(decodeRequest({ op: "check", puzzle, answer })).toMatchObject({ op: "check" });
    expect(answer.digits?.every(([cell], index) => cell === index)).toBe(true);
    expect(answer.shaded?.every((cell) => cell < puzzle.width * puzzle.height) ?? true).toBe(true);
    expect(solvesShading(puzzle, answer) ? "valid" : "invalid").toBe(entry.status);
  });

  it.each(runChecks.filter(({ status }) => status === "error").map((entry) => [entry.name, entry] as const))(
    "finds %s malformed for its puzzle",
    (_name, entry) => {
      const raw = entry.answer as Record<string, unknown>;
      const puzzle = decodeDigitPuzzle(entry.puzzle);
      const n = puzzle.width;
      let decoded: Answer | undefined;
      try {
        decoded = decodeRequest({ op: "check", puzzle, answer: raw }).op === "check" ? decodeAnswer(raw) : undefined;
      } catch {
        decoded = undefined;
      }
      // Whatever decodes structurally must still break a rule the engine checks with the puzzle.
      const wellFormed =
        decoded !== undefined &&
        decoded.digits?.length === n * n &&
        decoded.digits.every(([cell, digit], index) => cell === index && digit <= n) &&
        (decoded.shaded ?? []).every((cell) => cell < n * n);
      expect(wellFormed).toBe(false);
    },
  );
});
