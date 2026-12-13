import { describe, expect, expectTypeOf, it } from "vitest";
import {
  decodeAnswer,
  decodePuzzle,
  decodeRequest,
  decodeResponse,
  formatAnswer,
  formatPuzzle,
  MAX_INKS,
  MAX_TILES,
  PUZZLE_VERSION,
  PUZZLE_VERSIONS,
  TILE_BACKGROUND,
  TILE_KINDS,
  tileRunsOf,
} from "../src/index.ts";
import type {
  Answer,
  CellTile,
  Puzzle,
  PuzzleV9,
  PuzzleV10,
  Tile,
  TileInk,
  TileKind,
  TileLine,
  TileRun,
  TileRuns,
  TileValue,
} from "../src/index.ts";
import {
  enumerateAnswers,
  enumerateTileAnswers,
  statusOf,
  tileLinesFeasible,
  tileRunsAlong,
  type LineMethod,
} from "./enumerate.ts";
import {
  accepted,
  areas,
  cellShapes,
  chains,
  checks,
  colorPuzzle,
  counts,
  differences,
  malformed,
  modes,
  puzzleFiles,
  readFixture,
  runs,
  shapes,
  tiles,
} from "./fixtures.ts";

function tileExample(name: string): PuzzleV10 {
  const entry = tiles.find((candidate) => candidate.name === name);
  if (!entry) throw new Error(`No tile example named ${name}`);
  const puzzle = decodePuzzle(entry.puzzle);
  if (puzzle.version !== 10) throw new Error(`Expected version 10 for ${name}`);
  return puzzle;
}

/** Every example puzzle and file of versions 1 to 9. */
const olderPuzzles = (): Puzzle[] => [
  ...puzzleFiles.map((name) => decodePuzzle(readFixture(name))),
  ...[...modes, ...shapes, ...runs, ...areas, ...differences, ...cellShapes, ...counts, ...chains].map((entry) =>
    decodePuzzle(entry.puzzle),
  ),
];

const answersOf = (name: string): Answer[] => enumerateAnswers(tileExample(name));
const count = (name: string): number => answersOf(name).length;

/** Each answer's tiles as text, one row per line: a letter, "." for background or "_" for a hole. */
const boards = (puzzle: Puzzle, answers: Answer[]): string[] =>
  answers.map((answer) => {
    const value = new Map(answer.tiles);
    return Array.from({ length: puzzle.height }, (_, row) =>
      Array.from({ length: puzzle.width }, (_, column) => value.get(row * puzzle.width + column) ?? "_").join(""),
    ).join("\n");
  });

const boardsOf = (name: string): string[] => boards(tileExample(name), answersOf(name));

/** How many cells of each value a list of line clues asks for. */
const totals = (lines: readonly TileLine[]): Record<string, number> => {
  const found: Record<string, number> = {};
  for (const line of lines) for (const [length, tile] of line ?? []) found[tile] = (found[tile] ?? 0) + length;
  return found;
};

describe("tile run files", () => {
  it.each(tiles.map((entry) => [entry.name, entry.puzzle] as const))(
    "decodes version 10 example %s and round-trips it through the canonical text",
    (_name, input) => {
      const puzzle = decodePuzzle(input);
      expect(puzzle).toEqual(input);
      const text = formatPuzzle(puzzle);
      expect(JSON.parse(text)).toEqual(input);
      expect(decodePuzzle(JSON.parse(text))).toEqual(puzzle);
      expect(formatPuzzle(decodePuzzle(JSON.parse(text)))).toBe(text);
    },
  );

  it("writes the tile layer after the path conditions in the issue's layout", () => {
    const text = formatPuzzle(tileExample("Three by two"));
    expect(Object.keys(JSON.parse(text))).toEqual([
      "version",
      "title",
      "width",
      "height",
      "answerMode",
      "holes",
      "colors",
      "edges",
      "relations",
      "areas",
      "differences",
      "shapes",
      "counts",
      "chains",
      "tileRuns",
      "rules",
    ]);
    expect(text).toContain(
      '\n  "chains": [],\n  "tileRuns": {\n' +
        '    "background": "#161820",\n' +
        '    "inks": [\n' +
        '      { "id": 1, "color": "#ffffff" },\n' +
        '      { "id": 2, "color": "#187ea8" },\n' +
        '      { "id": 3, "color": "#ffb54d" }\n' +
        "    ],\n" +
        '    "tiles": [\n' +
        '      { "id": "W", "kind": "solid", "ink": 1 },\n' +
        '      { "id": "A", "kind": "rising", "top": 2, "bottom": 3 },\n' +
        '      { "id": "B", "kind": "falling", "top": 2, "bottom": 3 }\n' +
        "    ],\n" +
        '    "fixed": [],\n' +
        '    "rows": [[[1, "W"], [1, "W"]], [[1, "A"], [1, "B"]]],\n' +
        '    "columns": [[[1, "W"], [1, "A"]], [[1, "B"]], [[1, "W"]]]\n' +
        '  },\n  "rules": {',
    );
    // The issue's complete tileRuns value is exactly the example's.
    expect(JSON.parse(text).tileRuns).toEqual({
      background: "#161820",
      inks: [
        { id: 1, color: "#ffffff" },
        { id: 2, color: "#187ea8" },
        { id: 3, color: "#ffb54d" },
      ],
      tiles: [
        { id: "W", kind: "solid", ink: 1 },
        { id: "A", kind: "rising", top: 2, bottom: 3 },
        { id: "B", kind: "falling", top: 2, bottom: 3 },
      ],
      fixed: [],
      rows: [[[1, "W"], [1, "W"]], [[1, "A"], [1, "B"]]],
      columns: [[[1, "W"], [1, "A"]], [[1, "B"]], [[1, "W"]]],
    });
    expect(formatPuzzle(tileExample("Three by two with every given fixed"))).toContain(
      '    "fixed": [\n      [0, "W"],\n      [1, "."],\n',
    );
    expect(formatPuzzle(tileExample("Version 10 without tiles, borders mode"))).toContain('\n  "chains": [],\n  "tileRuns": null,\n  "rules": ');
    for (const puzzle of olderPuzzles()) expect(formatPuzzle(puzzle)).not.toContain("tileRuns");
  });

  it("keeps the version 9 layout and adds only a null tileRuns line in version 10", () => {
    for (const entry of chains) {
      const v9 = decodePuzzle(entry.puzzle) as PuzzleV9;
      const v10: PuzzleV10 = { ...v9, version: 10, tileRuns: null };
      expect(formatPuzzle(v10)).toBe(
        formatPuzzle(v9)
          .replace('"version": 9,', '"version": 10,')
          .replace(/\n {2}"rules": /, '\n  "tileRuns": null,\n  "rules": '),
      );
    }
  });

  it("keeps the palette order, color spelling, clue order and fixed order as written", () => {
    for (const name of ["Three by two with the palette listed in reverse", "Three by two on a light background", "Three by two with ink 2 repainted"]) {
      const puzzle = tileExample(name);
      expect(tileRunsOf(decodePuzzle(JSON.parse(formatPuzzle(puzzle))))).toEqual(puzzle.tileRuns);
    }
    expect(formatPuzzle(tileExample("Three by two with ink 2 repainted"))).toContain('"color": "#C0392B"');
    expect(tileRunsOf(tileExample("Three by two with the palette listed in reverse"))!.tiles.map((tile) => tile.id)).toEqual(["B", "A", "W"]);
  });

  it("reads the tile layer of every version", () => {
    for (const puzzle of olderPuzzles()) expect(tileRunsOf(puzzle)).toBeNull();
    expect(tileRunsOf(tileExample("Version 10 without tiles, path condition"))).toBeNull();
    expect(tileRunsOf(tileExample("Row of three, 1A 1B with the middle fixed to background"))!.fixed).toEqual([[1, "."]]);
  });

  it("returns a tile layer that does not share objects with the input", () => {
    const input = tiles.find((entry) => entry.name === "Three by two")!.puzzle as PuzzleV10;
    const copy = tileRunsOf(decodePuzzle(input))!;
    expect(copy).toEqual(input.tileRuns);
    expect(copy).not.toBe(input.tileRuns);
    expect(copy.inks[0]).not.toBe(input.tileRuns!.inks[0]);
    expect(copy.tiles[1]).not.toBe(input.tileRuns!.tiles[1]);
    expect(copy.rows[0]).not.toBe(input.tileRuns!.rows[0]);
    copy.rows[1]!.push([1, "W"]);
    copy.inks[1]!.color = "#000000";
    expect(input.tileRuns!.rows[1]).toEqual([[1, "A"], [1, "B"]]);
    expect(input.tileRuns!.inks[1]).toEqual({ id: 2, color: "#187ea8" });
  });

  it("adds tile runs in version 10, with up to 8 inks and 26 tiles", () => {
    expect(PUZZLE_VERSIONS).toContain(10);
    expect(PUZZLE_VERSION).toBeGreaterThanOrEqual(10);
    expect(MAX_INKS).toBe(8);
    expect(MAX_TILES).toBe(26);
    expect(TILE_BACKGROUND).toBe(".");
    expect(TILE_KINDS).toEqual(["solid", "rising", "falling"]);
  });
});

describe("malformed tile runs", () => {
  const messageFor = (name: string): string => {
    const entry = malformed.find((candidate) => candidate.name === name);
    if (!entry) throw new Error(`No malformed case named ${name}`);
    try {
      decodePuzzle(entry.input);
    } catch (error) {
      return (error as Error).message;
    }
    throw new Error(`${name} decoded`);
  };
  const invalid = (...lines: string[]): string => `Invalid puzzle:\n${lines.map((line) => `- ${line}`).join("\n")}`;
  const tileCases = malformed.filter((entry) => (entry.input as { version?: unknown } | null)?.version === 10);

  it("refuse every version 10 case, located in its field", () => {
    expect(tileCases.length).toBeGreaterThanOrEqual(70);
    for (const { name } of tileCases) expect(messageFor(name)).toMatch(/^Invalid puzzle:\n- /);
  });

  it("require tileRuns in version 10 only, even when it is null", () => {
    expect(messageFor("version 10 without tileRuns")).toBe(invalid("tileRuns: Missing key"));
    expect(messageFor("version 10 written as a string")).toMatch(/^Unsupported puzzle version "10"/);
    for (const version of [1, 2, 3, 4, 5, 6, 7, 8, 9]) {
      expect(messageFor(`version ${version} with tileRuns`)).toBe(invalid("tileRuns: Expected no excess property"));
    }
    expect(messageFor("version 9 with tileRuns null")).toBe(invalid("tileRuns: Expected no excess property"));
  });

  it("locate problems with the layer and its fields", () => {
    expect(messageFor("tileRuns as an array")).toMatch(/^Invalid puzzle:\n- tileRuns: Expected object/);
    for (const field of ["background", "inks", "tiles", "fixed", "rows", "columns"]) {
      expect(messageFor(`tileRuns without ${field}`)).toBe(invalid(`tileRuns.${field}: Missing key`));
    }
    expect(messageFor("tileRuns with an excess property")).toBe(invalid("tileRuns.palette: Expected no excess property"));
  });

  it("require colors written as # and six hexadecimal digits", () => {
    expect(messageFor("background with three digits")).toBe(
      invalid('tileRuns.background: Expected a color written as # and six hexadecimal digits, not "#fff"'),
    );
    for (const name of ["background with a name", "background with seven digits", "background with a non-hex digit", "background with no hash"]) {
      expect(messageFor(name)).toMatch(/^Invalid puzzle:\n- tileRuns\.background: Expected a color written as #/);
    }
    expect(messageFor("ink color with three digits")).toMatch(/^Invalid puzzle:\n- tileRuns\.inks\[0\]\.color: /);
  });

  it("require a nonempty palette of distinct inks numbered 1 to 8", () => {
    expect(messageFor("no inks")).toBe(invalid("tileRuns.inks: Expected at least one ink"));
    expect(messageFor("nine inks")).toBe(invalid("tileRuns.inks: Expected at most 8 inks"));
    for (const name of ["ink ID 0", "ink ID 9", "ink ID 1.5", "ink ID a string"]) {
      expect(messageFor(name)).toMatch(/^Invalid puzzle:\n- tileRuns\.inks\[2\]\.id: /);
    }
    expect(messageFor("ink ID 9")).toContain("Expected an ink ID (an integer from 1 to 8)");
    // Renumbering ink 3 also leaves the tiles that use it without their ink.
    expect(messageFor("ink listed twice")).toMatch(/^Invalid puzzle:\n- tileRuns\.inks\[2\]\.id: Ink 2 is listed more than once\n/);
    expect(messageFor("ink without a color")).toBe(invalid("tileRuns.inks[0].color: Missing key"));
    expect(messageFor("ink with an excess property")).toBe(invalid("tileRuns.inks[0].name: Expected no excess property"));
  });

  it("require a nonempty list of distinct tiles named A to Z, with inks from the palette", () => {
    expect(messageFor("no tiles")).toBe(invalid("tileRuns.tiles: Expected at least one tile"));
    expect(messageFor("27 tiles")).toBe(invalid("tileRuns.tiles: Expected at most 26 tiles"));
    for (const name of ["tile ID lowercase", "tile ID two letters", "tile ID the background dot", "tile ID a digit", "tile ID empty", "tile ID a number"]) {
      expect(messageFor(name)).toMatch(/^Invalid puzzle:\n- tileRuns\.tiles\[0\]\.id: /);
    }
    expect(messageFor("tile ID the background dot")).toBe(
      invalid('tileRuns.tiles[0].id: Expected a tile ID (one uppercase letter from A to Z), not "."'),
    );
    // Renaming B also leaves the clues that use it without their tile.
    expect(messageFor("tile listed twice")).toMatch(/^Invalid puzzle:\n- tileRuns\.tiles\[2\]\.id: Tile A is listed more than once\n/);
    for (const name of ["tile of an unknown kind", "tile without a kind"]) {
      expect(messageFor(name)).toMatch(/^Invalid puzzle:\n- tileRuns\.tiles\[1\]/);
    }
    expect(messageFor("solid tile with top and bottom")).toMatch(/^Invalid puzzle:\n- tileRuns\.tiles\[0\]/);
    expect(messageFor("solid tile with an extra ink")).toBe(invalid("tileRuns.tiles[0].top: Expected no excess property"));
    expect(messageFor("split tile with one ink")).toMatch(/^Invalid puzzle:\n- tileRuns\.tiles\[1\]/);
    expect(messageFor("split tile without a bottom")).toBe(invalid("tileRuns.tiles[1].bottom: Missing key"));
    expect(messageFor("solid tile with an ink missing from the palette")).toBe(invalid("tileRuns.tiles[0].ink: Ink 4 is not in the palette"));
    expect(messageFor("split tile with a top missing from the palette")).toBe(invalid("tileRuns.tiles[1].top: Ink 5 is not in the palette"));
    expect(messageFor("split tile with a bottom missing from the palette")).toBe(invalid("tileRuns.tiles[2].bottom: Ink 8 is not in the palette"));
    expect(messageFor("split tile with the same ink twice")).toBe(
      invalid("tileRuns.tiles[1].bottom: A split tile needs two different inks, but its top and bottom are both ink 2"),
    );
    expect(messageFor("tile with an excess property")).toBe(invalid("tileRuns.tiles[0].label: Expected no excess property"));
  });

  it("require fixed values on distinct active cells, naming a tile or background", () => {
    expect(messageFor("fixed value outside the board")).toBe(invalid("tileRuns.fixed[0][0]: Cell 6 is outside the board (0 to 5)"));
    expect(messageFor("fixed value on a hole")).toBe(invalid("tileRuns.fixed[0][0]: Cell 1 is a hole"));
    expect(messageFor("fixed value given twice")).toBe(invalid("tileRuns.fixed[1][0]: Cell 0 has more than one fixed value"));
    expect(messageFor("fixed value of an unknown tile")).toBe(invalid("tileRuns.fixed[0][1]: Tile C is not one of the puzzle's tiles"));
    expect(messageFor("fixed value in lowercase")).toBe(
      invalid('tileRuns.fixed[0][1]: Expected a tile ID (one uppercase letter from A to Z) or "." for background, not "w"'),
    );
    expect(messageFor("fixed value as an object")).toMatch(/^Invalid puzzle:\n- tileRuns\.fixed\[0\]: /);
    expect(messageFor("fixed value with a negative cell")).toMatch(/^Invalid puzzle:\n- tileRuns\.fixed\[0\]\[0\]: /);
  });

  it("require one clue per line, each of up to eight runs of a tile from 1 to 8 long", () => {
    expect(messageFor("tile rows with one clue too few")).toBe(invalid("tileRuns.rows: Expected 2 row clues, one per row, but found 1"));
    expect(messageFor("tile columns with one clue too many")).toBe(
      invalid("tileRuns.columns: Expected 3 column clues, one per column, but found 4"),
    );
    for (const name of ["tile run of length 0", "tile run of length 9", "tile run of length 1.5"]) {
      expect(messageFor(name)).toMatch(/^Invalid puzzle:\n- tileRuns\.rows\[0\]\[0\]\[0\]: /);
    }
    expect(messageFor("tile run of background")).toBe(
      invalid('tileRuns.rows[0][0][1]: Expected a tile ID (one uppercase letter from A to Z), not "."'),
    );
    expect(messageFor("tile run of an unknown tile")).toBe(invalid("tileRuns.columns[1][0][1]: Tile C is not one of the puzzle's tiles"));
    expect(messageFor("tile run written tile first")).toMatch(/^Invalid puzzle:\n- tileRuns\.rows\[0\]\[0\]\[0\]: /);
    expect(messageFor("tile run as a bare length")).toMatch(/^Invalid puzzle:\n- tileRuns\.rows\[0\]\[0\]: /);
    expect(messageFor("tile line as a string")).toMatch(/^Invalid puzzle:\n- tileRuns\.rows\[0\]: /);
    expect(messageFor("nine tile runs in one line")).toBe(invalid("tileRuns.rows[0]: Expected at most 8 runs in one line"));
  });

  it("refuse tile runs in borders mode and beside an active two-color layer", () => {
    expect(messageFor("borders mode with tile runs")).toBe(
      invalid("tileRuns: A borders-only puzzle has no color answers, so its tile runs must be null"),
    );
    const prefix = "A puzzle with tile runs replaces the two-color rules, so";
    for (const [name, field, rest] of [
      ["tile runs with color clues", "colors", "it cannot have color clues"],
      ["tile runs with relation clues", "relations", "it cannot have relation clues"],
      ["tile runs with count clues", "counts", "it cannot have count clues"],
      ["tile runs with a path condition", "chains", "it cannot have path conditions"],
      ["tile runs with alternation", "rules.alternate", "alternate must be false"],
      ["tile runs with two-color runs", "rules.runs", "its two-color runs must be null"],
    ] as const) {
      expect(messageFor(name)).toBe(invalid(`${field}: ${prefix} ${rest}`));
    }
  });

  it("keep impossible but well-formed clues, unused and identical inks, and the largest palette", () => {
    const names = accepted.filter((entry) => entry.name.startsWith("version 10 ")).map((entry) => entry.name);
    expect(names).toHaveLength(8);
    for (const name of names) {
      const entry = accepted.find((candidate) => candidate.name === name)!;
      expect(decodePuzzle(entry.input)).toEqual(entry.input);
    }
    const largest = tileRunsOf(decodePuzzle(accepted.find((entry) => entry.name.includes("largest palette"))!.input))!;
    expect(largest.inks).toHaveLength(MAX_INKS);
    expect(largest.tiles).toHaveLength(MAX_TILES);
    expect(largest.rows.every((line) => line!.length === 8 && line!.every(([length]) => length === 8))).toBe(true);
  });
});

describe("tile run meaning", () => {
  const line = [0, 1, 2, 3, 4, 5];
  const values = (text: string): Map<number, TileValue> =>
    new Map([...text].flatMap((value, cell): Array<[number, TileValue]> => (value === "_" ? [] : [[cell, value]])));

  it("reads maximal stretches of one tile, broken by background, holes and other tiles", () => {
    expect(tileRunsAlong(line, values("AAB.BB"))).toEqual([[2, "A"], [1, "B"], [2, "B"]]);
    expect(tileRunsAlong(line, values("A_A..W"))).toEqual([[1, "A"], [1, "A"], [1, "W"]]);
    expect(tileRunsAlong(line, values("......"))).toEqual([]);
    expect(tileRunsAlong(line, values("WXWXWX"))).toHaveLength(6);
  });
});

describe("tile run examples", () => {
  it("cover version 10 with each status, colors and both modes, and puzzles without tiles", () => {
    expect(tiles.every((entry) => entry.puzzle.version === 10)).toBe(true);
    expect(new Set(tiles.map((entry) => entry.status))).toEqual(new Set(["none", "unique", "multiple"]));
    expect(new Set(tiles.map((entry) => entry.puzzle.answerMode))).toEqual(new Set(["colors", "borders", "both"]));
    expect(new Set(tiles.map((entry) => entry.name)).size).toBe(tiles.length);
  });

  it.each(tiles.map((entry) => [entry.name, entry] as const))(
    "%s has the expected status by independent enumeration",
    (_name, entry) => {
      const puzzle = decodePuzzle(entry.puzzle);
      if (tileRunsOf(puzzle) === null) {
        expect(statusOf(enumerateAnswers(puzzle))).toBe(entry.status);
        return;
      }
      // Placing runs is always feasible; reading every value, by row or by column, is the second
      // method wherever the lines are small enough. Every method must find the same answers.
      const want = enumerateTileAnswers(puzzle, "rows", "place");
      expect(statusOf(want)).toBe(entry.status);
      const keys = JSON.stringify(want);
      const methods: Array<["rows" | "columns", LineMethod]> = [
        ["rows", "read"],
        ["columns", "place"],
        ["columns", "read"],
      ];
      let compared = 0;
      for (const [by, method] of methods) {
        if (!tileLinesFeasible(puzzle, by, method)) continue;
        let found: Answer[];
        try {
          found = enumerateTileAnswers(puzzle, by, method);
        } catch (error) {
          if (/Too many/.test((error as Error).message)) continue;
          throw error;
        }
        expect(JSON.stringify(found)).toBe(keys);
        compared += 1;
      }
      if (entry.name !== "Eight by two with the largest palette, a maximal line and 1Z below without column clues") {
        expect(compared).toBeGreaterThan(0);
      }
    },
    // The rows-only five by five lists 18,000 answers by each method.
    30_000,
  );

  it("ignore the clues entirely on the smallest boards and still agree", () => {
    for (const entry of tiles) {
      const puzzle = decodePuzzle(entry.puzzle);
      if (tileRunsOf(puzzle) === null || puzzle.width * puzzle.height > 6) continue;
      expect(enumerateTileAnswers(puzzle, "rows", "all")).toEqual(enumerateTileAnswers(puzzle, "rows", "place"));
    }
  });

  it("count the issue's three by two answers", () => {
    expect(boardsOf("Three by two")).toEqual(["W.W\nAB."]);
    // The rows alone allow three second rows; only AB. passes the columns.
    expect(boardsOf("Three by two, rows only")).toEqual(["W.W\n.AB", "W.W\nA.B", "W.W\nAB."]);
    expect(count("Three by two, A and B swapped in the columns")).toBe(0);
    expect(boardsOf("Three by two, rows only with B fixed at B2")).toEqual(["W.W\nAB."]);
    expect(count("Three by two with A fixed at B2")).toBe(0);
    expect(boardsOf("Three by two with every given fixed")).toEqual(["W.W\nAB."]);
  });

  it("count the issue's five by five answers and variants", () => {
    expect(boardsOf("Five by five")).toEqual(["A...B\n.B.A.\n..W..\n.A.A.\nB...B"]);
    expect(count("Five by five, rows only")).toBe(18_000);
    expect(count("Five by five, first two column clues swapped")).toBe(2);
    expect(count("Five by five, first and fourth column clues swapped")).toBe(0);
    expect(count("Five by five, every B replaced with A")).toBe(16);
    expect(count("Five by five, every A and B replaced with W")).toBe(48);
    expect(count("Five by five with a hole at C3")).toBe(0);
    expect(boardsOf("Five by five with a hole at C3 and empty clues on its lines")).toEqual(["A...B\n.B.A.\n.._..\n.A.A.\nB...B"]);
    // Each variant asks for the same total of every value in its rows as in its columns.
    for (const name of [
      "Five by five",
      "Five by five, first two column clues swapped",
      "Five by five, first and fourth column clues swapped",
      "Five by five, every B replaced with A",
      "Five by five, every A and B replaced with W",
    ]) {
      const { rows, columns } = tileExample(name).tileRuns!;
      expect(totals(rows)).toEqual(totals(columns));
    }
  });

  it("count the issue's three-cell answers over four values", () => {
    expect(count("Row of three without a clue")).toBe(64);
    expect(boardsOf("Row of three, empty clue")).toEqual(["..."]);
    expect(boardsOf("Row of three, 1A 1B")).toEqual([".AB", "A.B", "AB."]);
    expect(boardsOf("Row of three, 1A 1B with the middle fixed to background")).toEqual(["A.B"]);
    expect(boardsOf("Row of three, 1A 1A")).toEqual(["A.A"]);
    expect(count("Row of three, 1A 1A with the middle fixed to A")).toBe(0);
    expect(boardsOf("Row of three without the middle, 1A 1A")).toEqual(["A_A"]);
    expect(count("Row of three without the middle, 2A")).toBe(0);
    expect(boardsOf("Row of three without the middle, 1A 1B")).toEqual(["A_B"]);
    expect(boardsOf("Row of three, 3W")).toEqual(["WWW"]);
    expect(count("Row of three, 4W cannot fit")).toBe(0);
    expect(count("Row of three, eight runs cannot fit")).toBe(0);
  });

  it("keep every answer when inks are repainted, reversed or the palette reordered", () => {
    const want = answersOf("Three by two");
    for (const name of [
      "Three by two with the inks of A and B reversed",
      "Three by two with ink 2 repainted",
      "Three by two with the palette listed in reverse",
      "Three by two on a light background",
    ]) {
      expect(answersOf(name)).toEqual(want);
    }
    expect(answersOf("Five by five with a look-alike of A that no clue uses")).toEqual(answersOf("Five by five"));
  });

  it("treat look-alike tiles and every orientation of a split as distinct values", () => {
    expect(boardsOf("Pair of look-alike solids touching as two runs")).toEqual(["WX"]);
    expect(boardsOf("Pair of look-alike solids, 2W")).toEqual(["WW"]);
    expect(boardsOf("Pair of look-alike solids, 1W")).toEqual([".W", "W."]);
    expect(boardsOf("Two by two, all four orientations")).toEqual(["AB\nCD"]);
    expect(count("Two by two, all four orientations with C and D swapped in the second row")).toBe(0);
  });

  it("settle the largest palette and maximal lines", () => {
    const layer = tileExample("Eight by two with the largest palette and a maximal line").tileRuns!;
    expect(layer.inks).toHaveLength(MAX_INKS);
    expect(layer.tiles).toHaveLength(MAX_TILES);
    expect(layer.rows[0]).toHaveLength(8);
    expect(boardsOf("Eight by two with the largest palette and a maximal line")).toEqual(["ABCDEFGH\nZZZZZZZZ"]);
    expect(count("Eight by two with the largest palette, a maximal line and 1Z below without column clues")).toBe(8);
    expect(count("Eight by eight with every line maximal")).toBe(1);
    expect(count("Eight by eight with every line maximal and one row clue rotated")).toBe(0);
  });

  it("keep tiles and partitions independent in both mode", () => {
    const free = answersOf("Both mode, pair of tiles with a free side");
    expect(free.map((answer) => answer.tiles)).toEqual([[[0, "W"], [1, "A"]], [[0, "W"], [1, "A"]]]);
    expect(free.map((answer) => answer.edges)).toEqual([[[0, 1, "border"]], [[0, 1, "open"]]]);
    expect(count("Both mode, pair of tiles with region size 1")).toBe(1);
    const two = answersOf("Both mode, four orientations with region size 2");
    expect(two).toHaveLength(2);
    expect(new Set(two.map((answer) => JSON.stringify(answer.tiles))).size).toBe(1);
    expect(new Set(two.map((answer) => JSON.stringify(answer.edges))).size).toBe(2);
    expect(count("Both mode, four orientations with region size 2 and A1-B1 open")).toBe(1);
    expect(count("Both mode, four orientations swapped with region size 2")).toBe(0);
    expect(count("Both mode, row of three with an area clue")).toBe(1);
    for (const answer of [...free, ...two]) expect(answer.colors).toEqual([]);
  });

  it("include version 10 check answers of every verdict", () => {
    const v10 = checks.filter((entry) => typeof entry.puzzle !== "string" && entry.puzzle.version === 10);
    expect(new Set(v10.map((entry) => entry.status))).toEqual(new Set(["valid", "invalid", "error"]));
  });
});

describe("tile answers, messages and types", () => {
  const example = (): PuzzleV10 => tileExample("Three by two");
  const answer: Answer = { colors: [], edges: [], tiles: [[0, "W"], [1, "."], [2, "W"], [3, "A"], [4, "B"], [5, "."]] };

  it("decode, copy and format answers with tiles after the edges", () => {
    const decoded = decodeAnswer(answer);
    expect(decoded).toEqual(answer);
    expect(decoded.tiles).not.toBe(answer.tiles);
    expect(decoded.tiles![0]).not.toBe(answer.tiles![0]);
    expect(decodeAnswer({ colors: [], edges: [] })).not.toHaveProperty("tiles");
    expect(formatAnswer(answer)).toBe(
      '{\n  "colors": [],\n  "edges": [],\n  "tiles": [\n    [0, "W"],\n    [1, "."],\n    [2, "W"],\n    [3, "A"],\n    [4, "B"],\n    [5, "."]\n  ]\n}',
    );
    expect(JSON.parse(formatAnswer(answer))).toEqual(answer);
    expect(formatAnswer({ colors: [], edges: [] })).not.toContain("tiles");
  });

  it("refuse tile answers that are malformed whatever the puzzle", () => {
    for (const name of ["tiles: answer with both colors and tiles", "tiles: answer with a lowercase tile"]) {
      const entry = checks.find((candidate) => candidate.name === name)!;
      expect(entry.status).toBe("error");
      expect(() => decodeAnswer(entry.answer)).toThrow(/^Invalid answer:/);
      expect(() => decodeRequest({ op: "check", puzzle: entry.puzzle, answer: entry.answer })).toThrow(/Invalid engine request/);
    }
    expect(() => decodeAnswer({ colors: [[0, "blue"]], edges: [], tiles: [] })).toThrow(
      "Invalid answer:\n- colors: An answer with tiles has no two-color answers, so its colors must be empty",
    );
    expect(() => decodeAnswer({ colors: [], edges: [], tiles: [[0, "AB"]] })).toThrow(/tiles\[0\]\[1\]/);
    expect(() => decodeAnswer({ colors: [], edges: [], tiles: [[0, null]] })).toThrow(/tiles\[0\]\[1\]/);
  });

  it("preserve version 10 tile layers in requests and tile answers in responses", () => {
    const puzzle = example();
    const solve = decodeRequest({ op: "solve", puzzle, limit: 5 });
    expect(solve).toEqual({ op: "solve", puzzle, limit: 5 });
    expect(tileRunsOf(colorPuzzle(solve.puzzle))).not.toBe(puzzle.tileRuns);
    expect(decodeRequest({ op: "check", puzzle, answer })).toEqual({ op: "check", puzzle, answer });
    expect(() => decodeRequest({ op: "solve", puzzle: { ...puzzle, version: 9 } })).toThrow(/tileRuns/);
    const { tileRuns: _omitted, ...withoutTiles } = puzzle;
    expect(() => decodeRequest({ op: "solve", puzzle: withoutTiles })).toThrow(/tileRuns/);
    const response = { status: "unique", solutions: [answer] };
    expect(decodeResponse(response)).toEqual(response);
  });

  it("describe the tile layer as agreed with the editor and player", () => {
    expectTypeOf<TileInk>().toEqualTypeOf<{ id: number; color: string }>();
    expectTypeOf<Tile>().toEqualTypeOf<
      { id: string; kind: "solid"; ink: number } | { id: string; kind: "rising" | "falling"; top: number; bottom: number }
    >();
    expectTypeOf<TileKind>().toEqualTypeOf<"solid" | "rising" | "falling">();
    expectTypeOf<TileValue>().toEqualTypeOf<string>();
    expectTypeOf<CellTile>().toEqualTypeOf<[cell: number, value: string]>();
    expectTypeOf<TileRun>().toEqualTypeOf<[length: number, tile: string]>();
    expectTypeOf<TileLine>().toEqualTypeOf<TileRun[] | null>();
    expectTypeOf<TileRuns>().toEqualTypeOf<{
      background: string;
      inks: TileInk[];
      tiles: Tile[];
      fixed: CellTile[];
      rows: TileLine[];
      columns: TileLine[];
    }>();
    expectTypeOf<PuzzleV10["tileRuns"]>().toEqualTypeOf<TileRuns | null>();
    expectTypeOf<PuzzleV10["chains"]>().toEqualTypeOf<PuzzleV9["chains"]>();
    expectTypeOf<PuzzleV10["rules"]>().toEqualTypeOf<PuzzleV9["rules"]>();
    expectTypeOf<PuzzleV9["tileRuns"]>().toEqualTypeOf<undefined>();
    expectTypeOf<Answer["tiles"]>().toEqualTypeOf<CellTile[] | undefined>();
    expectTypeOf(tileRunsOf).returns.toEqualTypeOf<TileRuns | null>();

    const v9 = decodePuzzle(chains[0]!.puzzle) as PuzzleV9;
    // @ts-expect-error A version 9 puzzle cannot carry tile runs.
    const tiledV9: PuzzleV9 = { ...v9, tileRuns: null };
    // @ts-expect-error A version 10 puzzle requires tileRuns, even if it is null.
    const untiled: PuzzleV10 = { ...v9, version: 10 };
    const v10: PuzzleV10 = { ...v9, version: 10, tileRuns: null };
    expect([tiledV9, untiled, v10]).toHaveLength(3);
  });
});
