import { afterEach, describe, expect, it, vi } from "vitest";
import type { Answer, Puzzle } from "../engine";
import {
  answerDifference,
  attemptToAnswer,
  emptyAttempt,
  isAttemptEmpty,
  restoreAttempt,
  sanitizeAttempt,
  storeAttempt,
  withAttemptBorder,
  withAttemptColor,
  type Attempt,
} from "./answers";
import { workedExample } from "./example";
import { blankPuzzle, withAnswerMode, withColorClue, withHoleToggled, withRelationClue } from "./puzzle";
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
