import { afterEach, describe, expect, it, vi } from "vitest";
import type { Answer } from "../engine";
import { answerDifference, attemptToAnswer, sanitizeAttempt, type Attempt } from "./answers";
import { workedExample } from "./example";
import { blankPuzzle, withAnswerMode, withColorClue, withRelationClue } from "./puzzle";
import { DRAFT_KEY, loadDraft } from "./storage";

const attempt = (colors: [number, "blue" | "yellow"][], borders: string[]): Attempt => ({
  colors: new Map(colors),
  borders: new Set(borders),
});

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

describe("drafts saved by the first prototype", () => {
  // Captured from the first prototype after fixing A1–B1 open and marking B1, C1 and B1–C1 in Play.
  const OLD_DRAFT =
    '{"format":1,"puzzle":{"version":1,"title":"Old draft","width":3,"height":2,"holes":[],"colors":[[0,"blue"]],"edges":[[0,1,"open"],[0,3,"open"]],"rules":{"alternate":true,"regionSize":3}},"attempt":{"colors":[[1,"yellow"],[2,"blue"]],"borders":[[1,2]]},"mode":"play"}';

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("load with their puzzle, marks, and mode", () => {
    const items = new Map([[DRAFT_KEY, OLD_DRAFT]]);
    vi.stubGlobal("window", {
      localStorage: { getItem: (key: string) => items.get(key) ?? null, setItem: () => undefined },
    });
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
});
