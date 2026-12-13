import { afterEach, describe, expect, it, vi } from "vitest";
import { decodeAnswer, type Answer, type Puzzle, type TileLine } from "../engine";
import {
  answerDifference,
  answerView,
  attemptToAnswer,
  emptyAttempt,
  isAttemptEmpty,
  markCounts,
  restoreAttempt,
  sanitizeAttempt,
  storeAttempt,
  withAttemptBorder,
  withAttemptColor,
  withAttemptTile,
  type Attempt,
} from "./answers";
import { workedExample } from "./example";
import {
  blankPuzzle,
  defaultTileRuns,
  withAnswerMode,
  withColorClue,
  withEdgeClue,
  withHoleToggled,
  withRelationClue,
  withRunsEnabled,
  withTileClue,
  withTileRuns,
} from "./puzzle";
import type { Paint } from "./regions";
import { DRAFT_KEY, loadDraft, saveDraft } from "./storage";

const attempt = (
  colors: [number, "blue" | "yellow"][],
  borders: string[],
  paint: [number, Paint][] = [],
): Attempt => ({
  colors: new Map(colors),
  borders: new Set(borders),
  paint: new Map(paint),
  tiles: new Map(),
});

const cut = (puzzle: Puzzle, id: number): Puzzle => {
  const result = withHoleToggled(puzzle, id);
  if (!result.ok) throw new Error(result.message);
  return result.puzzle;
};

describe("answers by mode", () => {
  const marks = attempt(
    [
      [1, "yellow"],
      [2, "blue"],
    ],
    ["1-2"],
  );

  it("sends no edges for a colors-only puzzle", () => {
    const puzzle = withAnswerMode(blankPuzzle(3, 1), "colors");
    expect(attemptToAnswer(puzzle, marks)).toEqual({ complete: false, uncolored: [0] });
    const complete = attempt([[0, "blue"], ...marks.colors], ["1-2"]);
    expect(attemptToAnswer(puzzle, complete)).toEqual({
      complete: true,
      answer: {
        colors: [
          [0, "blue"],
          [1, "yellow"],
          [2, "blue"],
        ],
        edges: [],
      },
    });
  });

  it("sends no colors for a borders-only puzzle and needs none to be complete", () => {
    const puzzle = withAnswerMode(blankPuzzle(3, 1), "borders");
    expect(attemptToAnswer(puzzle, marks)).toEqual({
      complete: true,
      answer: {
        colors: [],
        edges: [
          [0, 1, "open"],
          [1, 2, "border"],
        ],
      },
    });
  });

  it("drops marks of a kind the puzzle does not ask for", () => {
    expect(sanitizeAttempt(withAnswerMode(blankPuzzle(3, 1), "colors"), marks)).toEqual(attempt(
      [
        [1, "yellow"],
        [2, "blue"],
      ],
      [],
    ));
    expect(sanitizeAttempt(withAnswerMode(blankPuzzle(3, 1), "borders"), marks)).toEqual(attempt([], ["1-2"]));
    const both = withRelationClue(blankPuzzle(3, 1), 1, 2, "same");
    expect(sanitizeAttempt(both, marks)).toBe(marks);
  });

  it("compares only the answer variables the mode asks for", () => {
    const first: Answer = { colors: [[0, "blue"]], edges: [[0, 1, "open"]] };
    const second: Answer = { colors: [[0, "yellow"]], edges: [[0, 1, "border"]] };
    const colors = withAnswerMode(blankPuzzle(2, 1), "colors");
    const borders = withAnswerMode(blankPuzzle(2, 1), "borders");
    expect(answerDifference(colors, first, second)).toMatchObject({ cells: [0], edges: [] });
    expect(answerDifference(borders, first, second).cells).toEqual([]);
    expect(answerDifference(borders, first, second).edges.map((edge) => edge.key)).toEqual(["0-1"]);
    expect(answerDifference(withColorClue(blankPuzzle(2, 1), 1, "blue"), first, second).cells).toEqual([0]);
  });
});

describe("paint in an attempt", () => {
  // Paint on A1 and C1, with stray entries for a cell off the board.
  const painted = attempt([], ["0-1"], [
    [0, "teal"],
    [2, "coral"],
    [9, "blue"],
  ]);

  it("stays only on the active cells of a borders-only puzzle", () => {
    const borders = withAnswerMode(blankPuzzle(3, 1), "borders");
    expect(sanitizeAttempt(borders, painted)).toEqual(attempt([], ["0-1"], [
      [0, "teal"],
      [2, "coral"],
    ]));
    expect(sanitizeAttempt(cut(borders, 2), painted)).toEqual(attempt([], ["0-1"], [[0, "teal"]]));
    expect(sanitizeAttempt(blankPuzzle(3, 1), painted)).toEqual(attempt([], ["0-1"]));
    expect(sanitizeAttempt(withAnswerMode(blankPuzzle(3, 1), "colors"), painted)).toEqual(attempt([], []));
  });

  it("returns the same attempt when every mark still applies", () => {
    const borders = withAnswerMode(blankPuzzle(3, 1), "borders");
    const kept = sanitizeAttempt(borders, painted);
    expect(sanitizeAttempt(borders, kept)).toBe(kept);
  });

  it("survives the other kinds of edit and counts as a mark", () => {
    const onlyPaint = attempt([], [], [[0, "teal"]]);
    expect(isAttemptEmpty(emptyAttempt())).toBe(true);
    expect(isAttemptEmpty(onlyPaint)).toBe(false);
    expect(withAttemptBorder(onlyPaint, "0-1", true)).toEqual(attempt([], ["0-1"], [[0, "teal"]]));
    expect(withAttemptColor(onlyPaint, 1, "blue")).toEqual(attempt([[1, "blue"]], [], [[0, "teal"]]));
  });

  it("is read into the borders answer, and a conflict is never sent as an answer", () => {
    const borders = withAnswerMode(blankPuzzle(3, 1), "borders");
    const split = attempt([], [], [
      [0, "blue"],
      [1, "blue"],
      [2, "yellow"],
    ]);
    expect(attemptToAnswer(borders, split)).toEqual({
      complete: true,
      answer: {
        colors: [],
        edges: [
          [0, 1, "open"],
          [1, 2, "border"],
        ],
      },
    });
    const unclear = attempt([], [], [
      [0, "blue"],
      [2, "yellow"],
    ]);
    const built = attemptToAnswer(borders, unclear);
    expect(built).toMatchObject({ complete: false, uncolored: [] });
    expect(built.complete === false && built.problem).toMatch(/A1 is blue and C1 is yellow/);
  });

  it("never changes a colors or combined answer", () => {
    const colors = attempt(
      [
        [0, "blue"],
        [1, "yellow"],
      ],
      ["0-1"],
    );
    const withPaint = attempt([...colors.colors], [...colors.borders], [
      [0, "coral"],
      [1, "teal"],
    ]);
    for (const puzzle of [blankPuzzle(2, 1), withAnswerMode(blankPuzzle(2, 1), "colors")]) {
      const built = attemptToAnswer(puzzle, withPaint);
      expect(built.complete).toBe(true);
      expect(built).toEqual(attemptToAnswer(puzzle, colors));
    }
    expect(attemptToAnswer(blankPuzzle(2, 1), attempt([[0, "blue"]], [], [[1, "teal"]]))).toEqual({
      complete: false,
      uncolored: [1],
    });
  });
});

describe("saved drafts", () => {
  // Captured from the first prototype after fixing A1–B1 open and marking B1, C1 and B1–C1 in Play.
  const OLD_DRAFT =
    '{"format":1,"puzzle":{"version":1,"title":"Old draft","width":3,"height":2,"holes":[],"colors":[[0,"blue"]],"edges":[[0,1,"open"],[0,3,"open"]],"rules":{"alternate":true,"regionSize":3}},"attempt":{"colors":[[1,"yellow"],[2,"blue"]],"borders":[[1,2]]},"mode":"play"}';

  const useStorage = (initial?: string): Map<string, string> => {
    const items = new Map<string, string>(initial === undefined ? [] : [[DRAFT_KEY, initial]]);
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) => items.get(key) ?? null,
        setItem: (key: string, value: string) => void items.set(key, value),
      },
    });
    return items;
  };

  const loaded = (): { puzzle: Puzzle; attempt: Attempt } => {
    const result = loadDraft();
    if (result.kind !== "loaded") throw new Error(`The draft was ${result.kind}`);
    return result.draft;
  };

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("keeps a local drawing separate and ignores a damaged drawing without losing the design", () => {
    const items = useStorage();
    const puzzle = withRunsEnabled(blankPuzzle(25, 25, "colors"), true);
    const draft = { puzzle, mode: "design" as const, attempt: emptyAttempt(), drawing: [0, 624] };
    expect(saveDraft(draft)).toEqual({ ok: true });
    expect(loadDraft()).toEqual({ kind: "loaded", draft });
    const saved = JSON.parse(items.get(DRAFT_KEY)!);
    expect(saved.puzzle).not.toHaveProperty("drawing");
    for (const drawing of [[625], [0, 0], ["1"], [3, 1], "oops"]) {
      items.set(DRAFT_KEY, JSON.stringify({ ...saved, drawing }));
      expect(loadDraft()).toEqual({ kind: "loaded", draft: { puzzle, mode: "design", attempt: emptyAttempt() } });
    }
  });

  it("from the first prototype load with their puzzle, marks, and mode", () => {
    useStorage(OLD_DRAFT);
    const result = loadDraft();
    expect(result.kind).toBe("loaded");
    if (result.kind !== "loaded") return;
    expect(result.draft.puzzle).toEqual({ ...workedExample(), title: "Old draft", edges: [[0, 1, "open"], [0, 3, "open"]] });
    expect(result.draft.mode).toBe("play");
    expect(result.draft.attempt).toEqual(
      attempt(
        [
          [1, "yellow"],
          [2, "blue"],
        ],
        ["1-2"],
      ),
    );
  });

  it("without paint are written exactly as the first prototype wrote them", () => {
    const items = useStorage(OLD_DRAFT);
    const draft = loaded();
    expect(saveDraft({ ...draft, mode: "play" })).toEqual({ ok: true });
    expect(items.get(DRAFT_KEY)).toBe(OLD_DRAFT);
  });

  it("keep paint and drawn borders across a reload", () => {
    const items = useStorage();
    const puzzle = cut(withAnswerMode(blankPuzzle(3, 2), "borders"), 5);
    const marks = attempt([], ["3-4", "0-1"], [
      [4, "coral"],
      [0, "teal"],
      [1, "teal"],
    ]);
    expect(saveDraft({ puzzle, attempt: marks, mode: "play" })).toEqual({ ok: true });
    expect(JSON.parse(items.get(DRAFT_KEY) ?? "null")).toMatchObject({
      format: 1,
      attempt: {
        colors: [],
        borders: [
          [0, 1],
          [3, 4],
        ],
        paint: [
          [0, "teal"],
          [1, "teal"],
          [4, "coral"],
        ],
      },
    });
    const draft = loaded();
    expect(draft.puzzle).toEqual(puzzle);
    expect(draft.attempt).toEqual(marks);
    expect(restoreAttempt(puzzle, JSON.parse(JSON.stringify(storeAttempt(draft.attempt))))).toEqual(marks);
  });

  it("drop paint that is malformed, off the board, or on a cutout", () => {
    const puzzle = cut(withAnswerMode(blankPuzzle(3, 1), "borders"), 2);
    // Only A1 is valid: the rest are an unknown paint, IDs that are not cells, the cutout, and junk.
    const strays = [[1, "green"], ["1", "blue"], [1.5, "coral"], [2, "yellow"], [9, "blue"], [-1, "blue"], [1], "x", null, {}];
    const stored = { colors: [], borders: [], paint: [[0, "teal"], ...strays] };
    expect(restoreAttempt(puzzle, stored)).toEqual(attempt([], [], [[0, "teal"]]));
    for (const paint of [null, "blue", 3, { 0: "blue" }, [[0, ["blue"]]]]) {
      expect(restoreAttempt(puzzle, { colors: [], borders: [[0, 1]], paint })).toEqual(attempt([], ["0-1"]));
    }
    // The last entry for a cell wins, as it does for colors.
    expect(restoreAttempt(puzzle, { paint: [[0, "teal"], [0, "coral"]] })).toEqual(attempt([], [], [[0, "coral"]]));
  });

  it("drop paint stored with a puzzle that asks for colors", () => {
    const stored = { colors: [[0, "blue"]], borders: [[0, 1]], paint: [[0, "teal"], [1, "coral"]] };
    expect(restoreAttempt(blankPuzzle(2, 1), stored)).toEqual(attempt([[0, "blue"]], ["0-1"]));
    expect(restoreAttempt(withAnswerMode(blankPuzzle(2, 1), "colors"), stored)).toEqual(attempt([[0, "blue"]], []));
  });
});

describe("tile answers", () => {
  const W: TileLine = [[1, "W"]];
  /** Two by two with the default palette, B1 fixed to W, and every line clued unless told otherwise. */
  const tilePuzzle = (mode: "colors" | "both" = "colors", rows: TileLine[] = [W, []]): Puzzle =>
    withTileClue(
      withTileRuns(blankPuzzle(2, 2, mode), { ...defaultTileRuns(2, 2), rows, columns: [[], W] }),
      1,
      "W",
    );

  const tiles = (marks: [number, string][], borders: string[] = []): Attempt => ({
    ...attempt([], borders),
    tiles: new Map(marks),
  });

  it("counts tile marks as marks", () => {
    const marks = withAttemptTile(withAttemptTile(emptyAttempt(), 2, "A"), 0, ".");
    expect([...marks.tiles]).toEqual([[2, "A"], [0, "."]]);
    expect(isAttemptEmpty(marks)).toBe(false);
    expect(markCounts(withAttemptBorder(marks, "0-1", true))).toEqual({ colors: 0, borders: 1, paint: 0, tiles: 2 });
    expect(isAttemptEmpty(withAttemptTile(withAttemptTile(marks, 2, null), 0, null))).toBe(true);
    // Coloring and drawing keep the tiles, and placing a tile keeps the rest.
    expect(withAttemptColor(marks, 1, "blue").tiles).toBe(marks.tiles);
    expect(withAttemptBorder(marks, "0-1", true).tiles).toBe(marks.tiles);
    const drawn = attempt([[0, "blue"]], ["0-1"], [[1, "teal"]]);
    expect(withAttemptTile(drawn, 0, "W")).toMatchObject({ colors: drawn.colors, borders: drawn.borders, paint: drawn.paint });
  });

  it("stays strict about undecided cells unless asked to fill a fully clued puzzle", () => {
    const puzzle = tilePuzzle();
    expect(attemptToAnswer(puzzle, emptyAttempt())).toEqual({ complete: false, uncolored: [0, 2, 3] });
    expect(attemptToAnswer(puzzle, tiles([[0, "."], [2, "."]]))).toEqual({ complete: false, uncolored: [3] });
    const filled = attemptToAnswer(puzzle, tiles([[2, "A"]]), true);
    expect(filled).toEqual({
      complete: true,
      answer: { colors: [], edges: [], tiles: [[0, "."], [1, "W"], [2, "A"], [3, "."]] },
    });
    if (filled.complete) expect(() => decodeAnswer(filled.answer)).not.toThrow();
    expect(attemptToAnswer(puzzle, tiles([[2, "A"]]), false)).toEqual({ complete: false, uncolored: [0, 3] });
    // A line without a clue leaves its cells undecided, so there is nothing to fill in.
    expect(attemptToAnswer(tilePuzzle("colors", [W, null]), tiles([[2, "A"]]), true)).toEqual({
      complete: false,
      uncolored: [0, 3],
    });
  });

  it("includes fixed cells, ignores marks on them, and treats unknown values as undecided", () => {
    const puzzle = tilePuzzle();
    const marks = tiles([[3, "B"], [0, "."], [1, "A"], [2, "Q"]]);
    expect(attemptToAnswer(puzzle, marks)).toEqual({ complete: false, uncolored: [2] });
    expect(attemptToAnswer(puzzle, tiles([[3, "B"], [0, "."], [1, "A"], [2, "."]]))).toEqual({
      complete: true,
      answer: { colors: [], edges: [], tiles: [[0, "."], [1, "W"], [2, "."], [3, "B"]] },
    });
  });

  it("answers tiles and borders independently when the puzzle asks for both", () => {
    const puzzle = withEdgeClue(tilePuzzle("both"), 2, 3, "border");
    const marks = tiles([[0, "."], [2, "."], [3, "."]], ["0-1", "2-3"]);
    expect(attemptToAnswer(puzzle, marks)).toEqual({
      complete: true,
      answer: {
        colors: [],
        edges: [
          [0, 1, "border"],
          [0, 2, "open"],
          [1, 3, "open"],
          [2, 3, "border"],
        ],
        tiles: [[0, "."], [1, "W"], [2, "."], [3, "."]],
      },
    });
    // Filling the background never draws or removes a border.
    const filled = attemptToAnswer(puzzle, tiles([], ["0-1"]), true);
    expect(filled.complete && filled.answer.edges).toEqual([
      [0, 1, "border"],
      [0, 2, "open"],
      [1, 3, "open"],
      [2, 3, "border"],
    ]);
    expect(sanitizeAttempt(puzzle, marks).borders).toEqual(new Set(["0-1"]));
  });

  it("omits tiles from every other answer whatever the third argument", () => {
    const colors = withAnswerMode(blankPuzzle(2, 1), "colors");
    const marks = { ...attempt([[0, "blue"], [1, "yellow"]], []), tiles: new Map([[0, "W"]]) };
    const built = attemptToAnswer(colors, marks, true);
    expect(built).toEqual({ complete: true, answer: { colors: [[0, "blue"], [1, "yellow"]], edges: [] } });
    expect(built.complete && "tiles" in built.answer).toBe(false);
    const borders = attemptToAnswer(withAnswerMode(blankPuzzle(2, 1), "borders"), marks, true);
    expect(borders.complete && "tiles" in borders.answer).toBe(false);
    expect(attemptToAnswer(colors, attempt([[0, "blue"]], []), true)).toEqual({ complete: false, uncolored: [1] });
  });

  it("views and compares tile answers by value", () => {
    const puzzle = tilePuzzle("both");
    const first: Answer = { colors: [], edges: [[0, 1, "open"], [0, 2, "open"], [1, 3, "open"], [2, 3, "open"]], tiles: [[0, "."], [1, "W"], [2, "A"], [3, "."]] };
    const second: Answer = { ...first, edges: [[0, 1, "border"], [0, 2, "open"], [1, 3, "open"], [2, 3, "open"]], tiles: [[0, "."], [1, "W"], [2, "B"], [3, "W"]] };
    expect(answerView(first).tiles).toEqual(new Map([[0, "."], [1, "W"], [2, "A"], [3, "."]]));
    expect(answerView({ colors: [[0, "blue"]], edges: [] }).tiles).toEqual(new Map());
    const difference = answerDifference(puzzle, first, second);
    expect(difference.cells).toEqual([2, 3]);
    expect(difference.edges.map((edge) => edge.key)).toEqual(["0-1"]);
    expect(answerDifference(puzzle, first, first)).toEqual({ cells: [], edges: [] });
  });

  it("keeps only the tile marks the puzzle can still hold", () => {
    const puzzle = cut(tilePuzzle("both"), 3);
    const marks: Attempt = {
      colors: new Map([[0, "blue"]]),
      borders: new Set(["0-1", "0-2", "7-8"]),
      paint: new Map([[0, "teal"]]),
      tiles: new Map([[0, "A"], [1, "B"], [2, "."], [3, "W"], [9, "W"]]),
    };
    expect(sanitizeAttempt(puzzle, marks)).toEqual(tiles([[0, "A"], [2, "."]], ["0-1", "0-2"]));
    const clean = tiles([[0, "A"], [2, "."]], ["0-1"]);
    expect(sanitizeAttempt(puzzle, clean)).toBe(clean);
    // Removing a tile from the palette drops its marks; turning tiles off drops them all.
    const narrowed = withTileRuns(puzzle, { ...puzzle.tileRuns!, tiles: puzzle.tileRuns!.tiles.filter((tile) => tile.id !== "A") });
    expect(sanitizeAttempt(narrowed, clean)).toEqual(tiles([[2, "."]], ["0-1"]));
    expect(sanitizeAttempt(withTileRuns(puzzle, null), clean)).toEqual(tiles([], ["0-1"]));
    expect(sanitizeAttempt(withAnswerMode(puzzle, "borders"), clean)).toEqual(tiles([], ["0-1"]));
    // A two-color puzzle keeps its colors and no tiles.
    const colored = { ...attempt([[0, "blue"]], []), tiles: new Map([[1, "W"]]) };
    expect(sanitizeAttempt(blankPuzzle(2, 1), colored)).toEqual(attempt([[0, "blue"]], []));
  });

  it("stores tile marks only when there are some, in cell order", () => {
    expect(storeAttempt(attempt([[1, "blue"]], ["0-1"]))).toEqual({ colors: [[1, "blue"]], borders: [[0, 1]] });
    expect(Object.keys(storeAttempt(emptyAttempt()))).toEqual(["colors", "borders"]);
    const marks = tiles([[2, "A"], [0, "."]], ["0-1"]);
    expect(storeAttempt(marks)).toEqual({ colors: [], borders: [[0, 1]], tiles: [[0, "."], [2, "A"]] });
    const puzzle = tilePuzzle("both");
    expect(restoreAttempt(puzzle, JSON.parse(JSON.stringify(storeAttempt(marks))))).toEqual(marks);
  });

  it("restores tile marks defensively", () => {
    const puzzle = tilePuzzle();
    // Only A1 and A2 are valid: the rest are the fixed cell, unknown or malformed values, and junk.
    const strays = [[1, "A"], [3, "Q"], [3, "a"], [3, "AB"], [3, 1], ["2", "W"], [2.5, "W"], [7, "W"], [3], "x", null, {}];
    expect(restoreAttempt(puzzle, { colors: [[0, "blue"]], borders: [], tiles: [[0, "."], [2, "B"], ...strays] })).toEqual(
      tiles([[0, "."], [2, "B"]]),
    );
    for (const stored of [null, "W", 3, { 0: "W" }]) {
      expect(restoreAttempt(puzzle, { colors: [], borders: [], tiles: stored })).toEqual(emptyAttempt());
    }
    expect(restoreAttempt(puzzle, { tiles: [[0, "A"], [0, "B"]] })).toEqual(tiles([[0, "B"]]));
    // A draft from before tiles existed still restores, and a two-color puzzle ignores stored tiles.
    expect(restoreAttempt(puzzle, { colors: [], borders: [] })).toEqual(emptyAttempt());
    expect(restoreAttempt(blankPuzzle(2, 1), { colors: [[0, "blue"]], borders: [], tiles: [[1, "W"]] })).toEqual(
      attempt([[0, "blue"]], []),
    );
  });

  describe("in a saved draft", () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it("survive a reload with the puzzle's palette and borders", () => {
      const items = new Map<string, string>();
      vi.stubGlobal("window", {
        localStorage: {
          getItem: (key: string) => items.get(key) ?? null,
          setItem: (key: string, value: string) => void items.set(key, value),
        },
      });
      const puzzle = tilePuzzle("both");
      const marks = tiles([[2, "A"], [0, "."]], ["0-2"]);
      expect(saveDraft({ puzzle, attempt: marks, mode: "play" })).toEqual({ ok: true });
      expect(JSON.parse(items.get(DRAFT_KEY) ?? "null")).toMatchObject({
        format: 1,
        attempt: { colors: [], borders: [[0, 2]], tiles: [[0, "."], [2, "A"]] },
      });
      const result = loadDraft();
      if (result.kind !== "loaded") throw new Error(`The draft was ${result.kind}`);
      expect(result.draft.puzzle).toEqual(puzzle);
      expect(result.draft.attempt).toEqual(marks);
    });
  });
});
