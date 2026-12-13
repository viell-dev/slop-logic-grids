import { describe, expect, it } from "vitest";
import type { Answer, Puzzle } from "../engine";
import { attemptToAnswer, emptyAttempt, sanitizeAttempt, type Attempt } from "./answers";
import { internalEdges } from "./geometry";
import { blankPuzzle, withAnswerMode, withEdgeClue, withHoleToggled, withRules } from "./puzzle";
import { PAINTS, applyRegionStroke, isPaint, readRegions, type Paint, type RegionStroke } from "./regions";

/** A borders-only board whose regions must have `regionSize` cells. */
const board = (width: number, height: number, regionSize: number | null = null): Puzzle =>
  withRules(withAnswerMode(blankPuzzle(width, height), "borders"), { alternate: false, regionSize });

const cut = (puzzle: Puzzle, id: number): Puzzle => {
  const result = withHoleToggled(puzzle, id);
  if (!result.ok) throw new Error(result.message);
  return result.puzzle;
};

const marks = (paint: [number, Paint][] = [], borders: string[] = []): Attempt => ({
  colors: new Map(),
  borders: new Set(borders),
  paint: new Map(paint),
  tiles: new Map(),
});

const paint = (cells: number[], value: Paint | null): RegionStroke => ({ kind: "paint", cells, value });
const line = (edges: string[], value = true): RegionStroke => ({ kind: "border", edges, value });

/** Plays the gestures in order from an untouched board, as a player would. */
const play = (puzzle: Puzzle, ...strokes: RegionStroke[]): Attempt =>
  strokes.reduce((attempt, stroke) => applyRegionStroke(puzzle, attempt, stroke), emptyAttempt());

const borderKeys = (answer: Answer): string[] =>
  answer.edges.filter(([, , state]) => state === "border").map(([a, b]) => `${a}-${b}`);

describe("horizontal pairs on a two by two board", () => {
  // A1 B1 over A2 B2 are cells 0 1 over 2 3; the pairs are divided along A1–A2 and B1–B2.
  const puzzle = board(2, 2, 2);
  const pairs: Answer = {
    colors: [],
    edges: [
      [0, 1, "open"],
      [0, 2, "border"],
      [1, 3, "border"],
      [2, 3, "open"],
    ],
  };
  const painted = play(puzzle, paint([0, 1], "blue"), paint([2, 3], "yellow"));
  const drawn = play(puzzle, line(["0-2", "1-3"]));
  const both = play(puzzle, paint([0, 1, 2, 3], "blue"), line(["0-2", "1-3"]));

  it("read as the same answer from paint, from borders, and from both", () => {
    for (const attempt of [painted, drawn, both]) {
      const reading = readRegions(puzzle, attempt);
      expect(reading).toMatchObject({ answer: pairs, problem: null, autoCheck: true });
      expect(attemptToAnswer(puzzle, attempt)).toEqual({ complete: true, answer: pairs });
    }
  });

  it("tell implied boundaries apart from drawn lines", () => {
    expect([...readRegions(puzzle, painted).implied].sort()).toEqual(["0-2", "1-3"]);
    expect(painted.borders.size).toBe(0);
    expect(readRegions(puzzle, drawn).implied.size).toBe(0);
    expect(readRegions(puzzle, both).implied.size).toBe(0);
  });

  it("read the same whichever paints show the partition", () => {
    for (const top of PAINTS) {
      for (const bottom of PAINTS) {
        const recolored = play(puzzle, paint([0, 1], top), paint([2, 3], bottom));
        // One paint throughout shows a single region; any two paints show the pairs.
        const edges = top === bottom ? pairs.edges.map(([a, b]) => [a, b, "open"]) : pairs.edges;
        expect(readRegions(puzzle, recolored).answer).toEqual({ colors: [], edges });
      }
    }
  });

  it("never treat fixed clues as the player's answer", () => {
    const fixedTop = withEdgeClue(puzzle, 0, 1, "open");
    expect(readRegions(fixedTop, emptyAttempt())).toMatchObject({ problem: null, autoCheck: false });
    const solved = withEdgeClue(withEdgeClue(puzzle, 0, 2, "border"), 1, 3, "border");
    const untouched = readRegions(solved, emptyAttempt());
    expect(untouched).toMatchObject({ answer: pairs, problem: null, autoCheck: false });
    expect(untouched.implied.size).toBe(0);
    // An explicit check still gets the answer, including one with every side open.
    expect(attemptToAnswer(solved, emptyAttempt())).toEqual({ complete: true, answer: pairs });
    expect(attemptToAnswer(puzzle, emptyAttempt())).toEqual({
      complete: true,
      answer: { colors: [], edges: pairs.edges.map(([a, b]) => [a, b, "open"]) },
    });
  });

  it("pass a lone divider on as drawn, for the checker to reject its open path", () => {
    const reading = readRegions(puzzle, play(puzzle, line(["0-2"])));
    expect(borderKeys(reading.answer)).toEqual(["0-2"]);
    expect(reading).toMatchObject({ problem: null, autoCheck: true });
  });
});

describe("a stepped divider on a three by two board", () => {
  // A A B over A B B: cells 0 1 2 over 3 4 5, divided along B1–C1, B1–B2 and A2–B2.
  const puzzle = board(3, 2, 3);
  const steps = ["1-2", "1-4", "3-4"];
  const traced = play(puzzle, line(steps));

  it("reads the same traced as one line or painted as two groups", () => {
    const painted = play(puzzle, paint([0, 1, 3], "teal"), paint([2, 4, 5], "coral"));
    expect(borderKeys(readRegions(puzzle, traced).answer)).toEqual(steps);
    expect(readRegions(puzzle, painted).answer).toEqual(readRegions(puzzle, traced).answer);
    expect([...readRegions(puzzle, painted).implied].sort()).toEqual(steps);
  });

  it("applies a whole gesture as one edit that leaves the earlier state intact", () => {
    const before = play(puzzle, paint([0], "blue"));
    const after = applyRegionStroke(puzzle, before, line(["1-2", "1-4", "1-2", "3-4", "1-4"]));
    expect(after).toEqual(marks([[0, "blue"]], steps));
    expect(before).toEqual(marks([[0, "blue"]]));
    expect(after.paint).toBe(before.paint);
    expect(applyRegionStroke(puzzle, after, line(steps, false))).toEqual(before);
  });

  it("keeps the gesture's action on sides and cells it crosses again", () => {
    const erased = applyRegionStroke(puzzle, traced, line(["1-2", "1-4", "1-2"], false));
    expect([...erased.borders]).toEqual(["3-4"]);
    const repainted = play(puzzle, paint([0, 1], "blue"), paint([1, 2, 1, 0], "yellow"));
    expect(repainted).toEqual(marks([[0, "yellow"], [1, "yellow"], [2, "yellow"]]));
  });

  it("returns the same attempt when a gesture changes nothing", () => {
    const attempt = play(puzzle, paint([0, 1], "blue"), line(["1-2"]));
    const idle = [paint([0, 1], "blue"), paint([4, 5], null), paint([], "teal"), line(["1-2"]), line(["3-4"], false), line([])];
    for (const stroke of idle) expect(applyRegionStroke(puzzle, attempt, stroke)).toBe(attempt);
  });

  it("gives a cutout no marks", () => {
    const holed = cut(puzzle, 4);
    expect(play(holed, paint([4], "blue"), line(["1-4", "3-4", "4-5"]))).toEqual(emptyAttempt());
    const around = play(holed, paint([3, 4, 5], "blue"), line(["1-4", "1-2"]));
    expect(around).toEqual(marks([[3, "blue"], [5, "blue"]], ["1-2"]));
    const stale = marks([[3, "blue"], [4, "yellow"]], ["3-4"]);
    expect(applyRegionStroke(holed, stale, paint([4], null))).toBe(stale);
    expect(applyRegionStroke(holed, stale, line(["3-4"], false))).toBe(stale);
    // The cells beside a cutout no longer share a side with it or through it.
    expect(readRegions(holed, sanitizeAttempt(holed, stale))).toMatchObject({ problem: null, autoCheck: false });
    expect(readRegions(holed, stale).answer.edges.map(([a, b]) => `${a}-${b}`)).toEqual(["0-1", "0-3", "1-2", "2-5"]);
  });

  it("ignores targets that are not cells or shared sides of the board", () => {
    const attempt = play(puzzle, paint([0], "blue"));
    expect(applyRegionStroke(puzzle, attempt, paint([-1, 6, 99, 1.5, Number.NaN], "teal"))).toBe(attempt);
    // Reversed, not neighbors (C1 and A2 are cells 2 and 3), a cell with itself, and not sides at all.
    const strays = ["1-0", "2-3", "0-4", "0-0", "5-6", "0-1-2", " 0-1", "0", "", "A1-B1"];
    expect(applyRegionStroke(puzzle, attempt, line(strays))).toBe(attempt);
    expect(applyRegionStroke(puzzle, attempt, line([...strays, "0-1"]))).toEqual(marks([[0, "blue"]], ["0-1"]));
  });

  it("leaves fixed sides to the puzzle", () => {
    const fixed = withEdgeClue(withEdgeClue(puzzle, 0, 1, "border"), 1, 2, "open");
    expect(play(fixed, line(["0-1", "1-2"]))).toEqual(emptyAttempt());
    const stale = marks([], ["0-1", "1-2"]);
    expect(applyRegionStroke(fixed, stale, line(["0-1", "1-2"], false))).toBe(stale);
    expect(play(fixed, line(["0-1", "1-2", "3-4"]))).toEqual(marks([], ["3-4"]));
  });

  it("only makes marks the answer mode has a place for", () => {
    const combined = blankPuzzle(3, 2);
    const colors = withAnswerMode(combined, "colors");
    expect(play(colors, paint([0], "blue"), line(["0-1"]))).toEqual(emptyAttempt());
    expect(play(combined, paint([0], "blue"), line(["0-1"]))).toEqual(marks([], ["0-1"]));
    const colored: Attempt = { ...emptyAttempt(), colors: new Map([[0, "yellow"]]) };
    expect(applyRegionStroke(combined, colored, line(["0-1"])).colors).toBe(colored.colors);
  });
});

describe("erasing one kind of mark", () => {
  const puzzle = board(2, 1);
  const attempt = play(puzzle, paint([0], "blue"), paint([1], "yellow"), line(["0-1"]));

  it("keeps the other kind", () => {
    expect(applyRegionStroke(puzzle, attempt, paint([0, 1], null))).toEqual(marks([], ["0-1"]));
    expect(applyRegionStroke(puzzle, attempt, line(["0-1"], false))).toEqual(marks([[0, "blue"], [1, "yellow"]]));
  });

  it("reveals the implied boundary under an erased line without changing the answer", () => {
    const erased = applyRegionStroke(puzzle, attempt, line(["0-1"], false));
    expect(readRegions(puzzle, attempt).implied.size).toBe(0);
    expect([...readRegions(puzzle, erased).implied]).toEqual(["0-1"]);
    expect(readRegions(puzzle, erased).answer).toEqual(readRegions(puzzle, attempt).answer);
  });

  it("joins cells of one paint again once the line between them goes", () => {
    const alike = play(puzzle, paint([0, 1], "teal"), line(["0-1"]));
    expect(borderKeys(readRegions(puzzle, alike).answer)).toEqual(["0-1"]);
    const joined = applyRegionStroke(puzzle, alike, line(["0-1"], false));
    expect(readRegions(puzzle, joined)).toMatchObject({ answer: { edges: [[0, 1, "open"]] }, problem: null });
  });

  it("stops checking unasked once every mark is gone", () => {
    const cleared = [paint([0, 1], null), line(["0-1"], false)].reduce(
      (current, stroke) => applyRegionStroke(puzzle, current, stroke),
      attempt,
    );
    expect(cleared).toEqual(emptyAttempt());
    expect(readRegions(puzzle, cleared).autoCheck).toBe(false);
  });
});

describe("unpainted cells", () => {
  const row = board(3, 1);

  it("are not given to either of two paints they connect", () => {
    const unclear = play(row, paint([0], "blue"), paint([2], "yellow"));
    const reading = readRegions(row, unclear);
    expect(reading.problem).toMatch(/^A1 is blue and C1 is yellow, but unpainted cells join them/);
    expect(reading.autoCheck).toBe(false);
    expect(reading.implied.size).toBe(0);
    expect(attemptToAnswer(row, unclear)).toEqual({ complete: false, uncolored: [], problem: reading.problem });
  });

  it("read the same once painted like a neighbor or closed off by a line", () => {
    const start = play(row, paint([0], "blue"), paint([2], "yellow"));
    const filled = applyRegionStroke(row, start, paint([1], "blue"));
    const divided = applyRegionStroke(row, start, line(["1-2"]));
    for (const attempt of [filled, divided]) {
      expect(readRegions(row, attempt)).toMatchObject({
        answer: {
          colors: [],
          edges: [
            [0, 1, "open"],
            [1, 2, "border"],
          ],
        },
        problem: null,
        autoCheck: true,
      });
    }
    expect([...readRegions(row, filled).implied]).toEqual(["1-2"]);
    expect(readRegions(row, divided).implied.size).toBe(0);
  });

  it("join a region when they touch only one paint", () => {
    const reading = readRegions(row, play(row, paint([0], "blue"), paint([2], "blue")));
    expect(reading).toMatchObject({ problem: null, autoCheck: false });
    expect(borderKeys(reading.answer)).toEqual([]);
    expect(readRegions(board(2, 2), play(board(2, 2), paint([0], "coral")))).toMatchObject({
      problem: null,
      autoCheck: false,
    });
  });

  it("bridge two paints around a corner even where a boundary between them is implied", () => {
    const square = board(2, 2);
    const reading = readRegions(square, play(square, paint([0], "blue"), paint([1], "yellow")));
    expect([...reading.implied]).toEqual(["0-1"]);
    expect(reading.problem).toMatch(/^A1 is blue and B1 is yellow, but unpainted cells join them/);
    expect(reading.autoCheck).toBe(false);
  });

  it("are reported with the painted cells on either side of the gap", () => {
    const long = board(5, 1);
    const gap = play(long, paint([0, 1], "blue"), paint([3, 4], "yellow"));
    const withLine = (key: string) => readRegions(long, applyRegionStroke(long, gap, line([key])));
    expect(readRegions(long, gap).problem).toMatch(/^B1 is blue and D1 is yellow/);
    expect(withLine("2-3")).toMatchObject({ problem: null, autoCheck: true });
    expect(withLine("1-2")).toMatchObject({ problem: null, autoCheck: true });
    // A line elsewhere leaves the gap in doubt.
    expect(withLine("0-1").problem).toMatch(/^B1 is blue and D1 is yellow/);
  });

  it("do not bridge across a fixed border", () => {
    const fixed = withEdgeClue(row, 1, 2, "border");
    const reading = readRegions(fixed, play(fixed, paint([0], "blue"), paint([2], "yellow")));
    // The fixed clue is the only boundary, so the player has not yet shown one.
    expect(reading).toMatchObject({ problem: null, autoCheck: false });
    expect(reading.implied.size).toBe(0);
  });
});

describe("fixed sides under paint", () => {
  const row = board(3, 1);

  it("report unlike paint across a fixed open side", () => {
    const fixed = withEdgeClue(row, 0, 1, "open");
    const reading = readRegions(fixed, play(fixed, paint([0], "blue"), paint([1, 2], "yellow")));
    expect(reading.problem).toBe(
      "A1 is blue and B1 is yellow, but the side between them is fixed open, so they belong to one region.",
    );
    expect(reading.autoCheck).toBe(false);
    expect(reading.implied.size).toBe(0);
    expect(reading.answer.edges).toEqual([
      [0, 1, "open"],
      [1, 2, "open"],
    ]);
    const alike = readRegions(fixed, play(fixed, paint([0, 1], "blue"), paint([2], "yellow")));
    expect(alike).toMatchObject({ problem: null, autoCheck: true });
    expect([...alike.implied]).toEqual(["1-2"]);
  });

  it("keep a fixed border out of the implied boundaries, whatever the paint", () => {
    const fixed = withEdgeClue(row, 0, 1, "border");
    for (const second of ["yellow", "blue"] as const) {
      const reading = readRegions(fixed, play(fixed, paint([0], "blue"), paint([1], second)));
      expect(reading).toMatchObject({ problem: null, autoCheck: false });
      expect(reading.implied.size).toBe(0);
      expect(borderKeys(reading.answer)).toEqual(["0-1"]);
    }
  });
});

describe("checking unasked", () => {
  const puzzle = board(2, 2);

  it("waits for a boundary or a fully painted board", () => {
    expect(readRegions(puzzle, emptyAttempt()).autoCheck).toBe(false);
    expect(readRegions(puzzle, play(puzzle, paint([0, 1, 2], "blue"))).autoCheck).toBe(false);
    // One paint everywhere states that the whole board is one region.
    const whole = readRegions(puzzle, play(puzzle, paint([0, 1, 2, 3], "blue")));
    expect(whole).toMatchObject({ problem: null, autoCheck: true });
    expect(borderKeys(whole.answer)).toEqual([]);
    expect(readRegions(puzzle, play(puzzle, line(["2-3"]))).autoCheck).toBe(true);
    expect(readRegions(puzzle, play(puzzle, paint([0, 2], "blue"), paint([1, 3], "teal"))).autoCheck).toBe(true);
  });

  it("counts a full board of paint around a cutout", () => {
    const holed = cut(puzzle, 3);
    expect(readRegions(holed, play(holed, paint([0, 1], "blue"))).autoCheck).toBe(false);
    expect(readRegions(holed, play(holed, paint([0, 1, 2, 3], "blue"))).autoCheck).toBe(true);
  });
});

describe("every marking of a two by two board", () => {
  const sides = internalEdges(board(2, 2));
  const cells = [0, 1, 2, 3];
  const sideKinds = ["free", "drawn", "open", "border"] as const;
  const paints = [undefined, "blue", "yellow"] as const;
  const digit = (code: number, base: number, place: number): number => Math.floor(code / base ** place) % base;

  it("is a problem exactly when open sides connect two paints", () => {
    const wrong: string[] = [];
    let problems = 0;
    let candidates = 0;
    for (let sideCode = 0; sideCode < 4 ** sides.length; sideCode += 1) {
      const kinds = sides.map((_, index) => sideKinds[digit(sideCode, 4, index)]!);
      const puzzle = sides.reduce((current, { a, b }, index) => {
        const kind = kinds[index];
        return kind === "open" || kind === "border" ? withEdgeClue(current, a, b, kind) : current;
      }, board(2, 2));
      const drawn = sides.filter((_, index) => kinds[index] === "drawn").map((side) => side.key);
      for (let paintCode = 0; paintCode < 3 ** cells.length; paintCode += 1) {
        const attempt = marks(
          cells.flatMap((cell): [number, Paint][] => {
            const value = paints[digit(paintCode, 3, cell)];
            return value === undefined ? [] : [[cell, value]];
          }),
          drawn,
        );
        const differ = (a: number, b: number): boolean =>
          attempt.paint.has(a) && attempt.paint.has(b) && attempt.paint.get(a) !== attempt.paint.get(b);
        // Read each side on its own, then merge the cells on either side of every open one.
        const implied = sides.filter(({ a, b }, index) => kinds[index] === "free" && differ(a, b));
        const edges = sides.map(({ a, b }, index) => {
          const kind = kinds[index];
          const border = kind === "border" || kind === "drawn" || (kind === "free" && differ(a, b));
          return [a, b, border ? "border" : "open"] as const;
        });
        const group = [...cells];
        const root = (cell: number): number => (group[cell] === cell ? cell : root(group[cell]!));
        for (const [a, b, state] of edges) if (state === "open") group[root(a)] = root(b);
        const mixed = cells.some((a) => cells.some((b) => root(a) === root(b) && differ(a, b)));
        const shown = drawn.length > 0 || implied.length > 0 || attempt.paint.size === cells.length;
        const reading = readRegions(puzzle, attempt);
        const agrees =
          (reading.problem !== null) === mixed &&
          reading.autoCheck === (!mixed && shown) &&
          [...reading.implied].sort().join() === implied.map((side) => side.key).join() &&
          JSON.stringify(reading.answer) === JSON.stringify({ colors: [], edges });
        if (!agrees) wrong.push(`${kinds.join()} with ${JSON.stringify([...attempt.paint])}`);
        if (mixed) problems += 1;
        else if (shown) candidates += 1;
      }
    }
    expect(wrong).toEqual([]);
    expect(problems).toBeGreaterThan(0);
    expect(candidates).toBeGreaterThan(0);
  });
});

describe("the answer read from the marks", () => {
  it("lists every shared side in the engine's order, whatever order the marks were made in", () => {
    const puzzle = board(3, 2);
    const forward = play(puzzle, line(["0-1"]), line(["4-5"]), paint([2], "blue"), paint([5], "teal"));
    const backward = play(puzzle, paint([5], "teal"), paint([2], "blue"), line(["4-5"]), line(["0-1"]));
    const answer: Answer = {
      colors: [],
      edges: [
        [0, 1, "border"],
        [0, 3, "open"],
        [1, 2, "open"],
        [1, 4, "open"],
        [2, 5, "border"],
        [3, 4, "open"],
        [4, 5, "border"],
      ],
    };
    expect(readRegions(puzzle, forward).answer).toEqual(answer);
    expect(readRegions(puzzle, backward).answer).toEqual(answer);
  });

  it("ignores marks left over from another board", () => {
    const puzzle = board(2, 1);
    const stale: Attempt = { ...marks([[5, "blue"]], ["1-2", "7-8"]), colors: new Map([[0, "yellow"]]) };
    expect(readRegions(puzzle, stale)).toEqual({
      answer: { colors: [], edges: [[0, 1, "open"]] },
      implied: new Set(),
      problem: null,
      autoCheck: false,
    });
  });

  it("recognizes exactly the four paints", () => {
    expect(PAINTS).toEqual(["blue", "yellow", "teal", "coral"]);
    expect(PAINTS.every(isPaint)).toBe(true);
    for (const value of ["green", "Blue", "", 0, null, undefined, ["blue"]]) expect(isPaint(value)).toBe(false);
  });
});
