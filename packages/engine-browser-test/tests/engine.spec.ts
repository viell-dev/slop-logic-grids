import { expect, test } from "@playwright/test";
import large from "../../../fixtures/large-grids.json" with { type: "json" };
import type { Puzzle } from "../../../apps/web/src/engine/index.ts";

test.beforeEach(async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  page.on("request", (request) => {
    // Puzzle data must stay in the browser: only static files from the same origin are fetched.
    expect(new URL(request.url()).origin, request.url()).toBe(origin);
    expect(request.method(), request.url()).toBe("GET");
  });
  page.on("pageerror", (error) => {
    throw error;
  });
  await page.goto("./");
  await expect(page.locator("#status")).toHaveText("Ready");
});

/** Puts solutions in a fixed order so that search order does not matter. */
const sorted = <T>(items: T[]): T[] =>
  [...items].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));

test("loads the worker and WebAssembly from the URL subpath", async ({ page }) => {
  const wasm = page.waitForResponse((response) => response.url().endsWith(".wasm"));
  await page.evaluate(() =>
    window.harness.engine.runEngine({ op: "solve", puzzle: window.harness.fixtures["unique.json"] }),
  );
  const response = await wasm;
  expect(response.status()).toBe(200);
  expect(new URL(response.url()).pathname).toMatch(/^\/nested\/engine\/assets\/.+\.wasm$/);
});

for (const name of ["multiple.json", "unique.json", "none.json"] as const) {
  test(`solves ${name} like the shared expectation`, async ({ page }) => {
    const { response, want } = await page.evaluate(async (file) => {
      const { engine, fixtures, expected } = window.harness;
      return {
        response: await engine.runEngine({ op: "solve", puzzle: fixtures[file] }),
        want: expected[file]!,
      };
    }, name);
    expect(response.status).toBe(want.status);
    expect("solutions" in response && sorted(response.solutions)).toEqual(sorted(want.solutions));
  });
}

for (const [file, solution] of [
  ["even-picture.logic-grid.json", "1243431221343421"],
  ["prime-time.logic-grid.json", "346857912215964873879231654638179425752348196194625387487596231521483769963712548"],
] as const) {
  test(`${file} has one linked answer but many independent ones`, async ({ page }) => {
    const result = await page.evaluate(async (file) => {
      const { engine, fixtures } = window.harness;
      const puzzle = fixtures[file];
      if (puzzle.version !== 13 || !puzzle.rules.shading) throw new Error("Missing shading rule");
      const independent = {
        ...puzzle,
        rules: { ...puzzle.rules, shading: { ...puzzle.rules.shading, digits: null } },
      };
      const linked = await engine.runEngine({ op: "solve", puzzle });
      if (linked.status !== "unique") throw new Error(linked.status);
      const answer = linked.solutions[0]!;
      const checked = await engine.runEngine({ op: "check", puzzle, answer });
      const pairs = await engine.runEngine({ op: "solve", puzzle: independent });
      if (pairs.status !== "multiple") throw new Error(pairs.status);
      const verdicts = [];
      for (const pair of pairs.solutions) {
        const reply = await engine.runEngine({ op: "check", puzzle: independent, answer: pair });
        verdicts.push(reply.status);
      }
      return { answer, checked, pairs, verdicts };
    }, file);
    expect(result.answer).toEqual({ colors: [], edges: [], digits: [...solution].map((d, cell) => [cell, Number(d)]) });
    expect(result.checked.status).toBe("valid");
    expect(result.verdicts).toEqual(["valid", "valid"]);
    expect(result.pairs.solutions[0]).not.toEqual(result.pairs.solutions[1]);
    for (const pair of result.pairs.solutions) expect(pair.shaded).toBeDefined();
  });
}

test("Morning squares needs C1 for uniqueness and a wrong F1 fails without a duplicate", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { engine, fixtures } = window.harness;
    const puzzle = fixtures["morning-squares.logic-grid.json"];
    const solve = (givens: typeof puzzle.givens, limit?: number) =>
      engine.runEngine({ op: "solve", puzzle: { ...puzzle, givens }, limit });
    const full = await solve(puzzle.givens);
    if (full.status !== "unique") throw new Error(JSON.stringify(full));
    const solution = full.solutions[0]!;
    const pair = await solve(puzzle.givens.filter(([id]) => id !== 2));
    if (pair.status !== "multiple") throw new Error(JSON.stringify(pair));
    const witnesses = [];
    for (const answer of pair.solutions) {
      // Check both against the original givens. Only one still has 4 at C1.
      const check = await engine.runEngine({ op: "check", puzzle, answer });
      witnesses.push([answer.digits![2]![1], check.status]);
    }
    const wrong = await solve(puzzle.givens.map(([id, value]) => [id, id === 5 ? 7 : value]));
    const blank = await solve([], 1);
    const legacy = await engine.runEngine({ op: "check", puzzle: fixtures["unique.json"], answer: solution });
    return { solution, witnesses, wrong, blank: blank.status, legacy: legacy.status };
  });
  const digits = "364791258782356149951482637519627483237814965648935712173248596496573821825169374";
  expect(result.solution).toEqual({ colors: [], edges: [], digits: [...digits].map((d, id) => [id, Number(d)]) });
  expect(result.witnesses.sort()).toEqual([[4, "valid"], [8, "invalid"]]);
  expect(result.wrong).toEqual({ status: "none", solutions: [] });
  expect(result.blank).toBe("inconclusive");
  expect(result.legacy).toBe("error");
});

test("only one Latin square for Four corners respects its boxes", async ({ page }) => {
  const readings = await page.evaluate(async () => {
    const { engine, fixtures } = window.harness;
    const puzzle = fixtures["four-corners.logic-grid.json"];
    if (puzzle.version !== 11) throw new Error("Expected the original Four corners file");
    const latin = { ...puzzle, rules: { boxes: null } };
    const response = await engine.runEngine({ op: "solve", puzzle: latin });
    if (response.status !== "multiple") throw new Error(JSON.stringify(response));
    const results = [];
    for (const answer of response.solutions) {
      const boxed = await engine.runEngine({ op: "check", puzzle, answer });
      const plain = await engine.runEngine({ op: "check", puzzle: latin, answer });
      results.push([answer.digits!.map(([, digit]) => digit).join(""), boxed.status, plain.status]);
    }
    return results;
  });
  expect(sorted(readings)).toEqual([
    ["1234341241232341", "valid", "valid"],
    ["4231241331241342", "invalid", "valid"],
  ]);
});

test("a short group can rule out a filling without having room for every digit", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { engine, fixtures } = window.harness;
    const puzzle = fixtures["three-and-two.logic-grid.json"];
    if (puzzle.version !== 12) throw new Error("Missing digit groups");
    const solve = (groups: number[][]) =>
      engine.runEngine({ op: "solve", puzzle: { ...puzzle, rules: { ...puzzle.rules, groups } } });
    const [first, second] = puzzle.rules.groups;
    if (!first || !second) throw new Error("Both groups are required");
    const full = await solve([first, second]);
    if (full.status !== "unique") throw new Error(JSON.stringify(full));
    const pair = await solve([first]);
    if (pair.status !== "multiple") throw new Error(JSON.stringify(pair));
    const checks = [];
    for (const answer of pair.solutions) {
      const check = await engine.runEngine({ op: "check", puzzle, answer });
      checks.push({ digits: answer.digits!.map(([, d]) => d).join(""), check });
    }
    const impossible = await solve([first, [5, 12]]);
    const malformed = await solve([first, [5, 5]]);
    return { full, checks, impossible, malformed: malformed.status, secondOnly: (await solve([second])).status };
  });
  const digits = "1234431221433421";
  expect(result.full.solutions[0]?.digits).toEqual([...digits].map((v, id) => [id, Number(v)]));
  expect(result.checks.find((entry) => entry.digits === digits)?.check.status).toBe("valid");
  const wrong = result.checks.find((entry) => entry.digits === "1234341221434321")?.check;
  expect(wrong).toMatchObject({ status: "invalid" });
  if (wrong?.status !== "invalid") throw new Error("The group-only violation went undetected");
  expect(wrong.message).toMatch(/group 2/i);
  expect(wrong.message).toContain("B2");
  expect(wrong.message).toContain("C3");
  expect(result.secondOnly).toBe("multiple");
  expect(result.impossible).toEqual({ status: "none", solutions: [] });
  expect(result.malformed).toBe("error");
});

test("Four hooks replaces the standard boxes with four irregular groups", async ({ page }) => {
  const statuses = await page.evaluate(async () => {
    const { engine, fixtures } = window.harness;
    const puzzle = fixtures["four-hooks.logic-grid.json"];
    if (puzzle.version !== 12) throw new Error("Missing digit groups");
    const outcomes = [];
    for (const boxes of [null, { width: 2, height: 2 }]) {
      for (const groups of [[], puzzle.rules.groups]) {
        const response = await engine.runEngine({ op: "solve", puzzle: { ...puzzle, rules: { boxes, groups } } });
        outcomes.push(response.status);
        if (response.status === "unique") outcomes.push(response.solutions[0]!.digits!.map(([, d]) => d).join(""));
      }
    }
    return outcomes;
  });
  expect(statuses).toEqual(["multiple", "unique", "2431124331244312", "multiple", "none"]);
});

test("both Crossing nine diagonals matter, even when drawn backwards or repeated", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { engine, fixtures } = window.harness;
    const puzzle = fixtures["crossing-nine.logic-grid.json"];
    if (puzzle.version !== 12) throw new Error("Missing digit groups");
    const solve = (groups: number[][]) =>
      engine.runEngine({ op: "solve", puzzle: { ...puzzle, rules: { ...puzzle.rules, groups } } });
    const [first, second] = puzzle.rules.groups;
    if (!first || !second) throw new Error("Both diagonals are required");
    const single = await solve([first]);
    if (single.status !== "multiple") throw new Error(JSON.stringify(single));
    const verdicts = [];
    for (const answer of single.solutions) {
      const verdict = await engine.runEngine({ op: "check", puzzle, answer });
      verdicts.push(verdict.status);
    }
    const both = await solve([first, second]);
    const repeated = await solve([second.toReversed(), first.toReversed(), second]);
    return { both, repeated, verdicts, other: (await solve([second])).status };
  });
  const digits = "314785269785269431269134587697512843821346795453897612546923178978651324132478956";
  expect(result.both).toEqual({
    status: "unique",
    solutions: [{ colors: [], edges: [], digits: [...digits].map((value, cell) => [cell, Number(value)]) }],
  });
  expect(result.repeated).toEqual(result.both);
  expect(result.verdicts.sort()).toEqual(["invalid", "valid"]);
  expect(result.other).toBe("multiple");
});

test("a hint names the only place on a diagonal and never fills a shorter group by elimination", async ({ page }) => {
  const { step, shortened, filled, conflict, overlap } = await page.evaluate(async () => {
    const { engine, fixtures } = window.harness;
    const puzzle = fixtures["one-place.logic-grid.json"];
    if (puzzle.version !== 12) throw new Error("Missing custom group");
    const step = await engine.runEngine({ op: "hint", puzzle, entries: [] });
    const short = { ...puzzle, rules: { ...puzzle.rules, groups: [[0, 5, 15]] } };
    const shortened = await engine.runEngine({ op: "hint", puzzle: short, entries: [] });
    // The same constraint must be used when the two 3s came from Play.
    const filled = await engine.runEngine({ op: "hint", puzzle: { ...puzzle, givens: [] }, entries: [[4, 3], [2, 3]] });
    const conflict = await engine.runEngine({ op: "hint", puzzle, entries: [[0, 1], [15, 1]] });
    const overlap = await engine.runEngine({ op: "hint", puzzle, entries: [[2, 3]] });
    return { step, shortened, filled, conflict, overlap };
  });
  for (const result of [step, filled]) {
    expect(result).toMatchObject({ status: "hint", technique: "hidden-single", cell: 15, digit: 3 });
    expect(result.message).toMatch(/group 1/i);
    expect(result.message).toContain("D4");
    expect(result).not.toHaveProperty("solutions");
  }
  expect(shortened).toMatchObject({ status: "no-hint", reason: "stuck" });
  expect(conflict).toMatchObject({ status: "no-hint", reason: "conflict" });
  expect(overlap.status).toBe("error");
});

test("a hint can prove one placement on a puzzle with three answers and no initial single", async ({ page }) => {
  const step = await page.evaluate(() => {
    const { engine, fixtures } = window.harness;
    return engine.runEngine({ op: "hint", puzzle: fixtures["the-other-choice.logic-grid.json"], entries: [] });
  });
  if (step.status !== "hint") throw new Error(JSON.stringify(step));
  expect(step.technique).toBe("contradiction");
  // These are all the open cells fixed across the three completions, regardless of search order.
  expect([[0, 1], [3, 4], [5, 4], [12, 4]]).toContainEqual([step.cell, step.digit]);
  expect(step.message).toContain("ABCD"[step.cell % 4]! + (1 + Math.floor(step.cell / 4)));
  expect(step).not.toHaveProperty("solutions");
});

test("an aborted hint cannot reach its caller and a fresh worker can check the final move", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { engine, fixtures, workers } = window.harness;
    const puzzle = fixtures["morning-squares.logic-grid.json"];
    const controller = new AbortController();
    const pending = engine.runEngine({ op: "hint", puzzle, entries: [] }, controller.signal);
    controller.abort();
    const outcome = await pending.then((r) => r.status, (error: unknown) => (error as Error).name);
    const solve = await engine.runEngine({ op: "solve", puzzle });
    if (solve.status !== "unique") throw new Error(JSON.stringify(solve));
    const answer = solve.solutions[0]!;
    const givens = new Map(puzzle.givens);
    const entries = answer.digits!.filter(([id]) => !givens.has(id));
    const step = await engine.runEngine({ op: "hint", puzzle, entries: entries.slice(0, -1) });
    const done = await engine.runEngine({ op: "hint", puzzle, entries });
    const limited = await engine.runEngine({ op: "hint", puzzle: { ...puzzle, givens: [] }, entries: [], limit: 1 });
    const check = await engine.runEngine({ op: "check", puzzle, answer });
    return { outcome, stopped: workers[0]!.terminated, count: workers.length, step, done, limited, check };
  });
  expect(result).toMatchObject({
    outcome: "AbortError",
    stopped: true,
    count: 2,
    step: { status: "hint", cell: 80, digit: 4, technique: "naked-single" },
    done: { status: "no-hint", reason: "complete" },
    limited: { status: "no-hint", reason: "limit" },
    check: { status: "valid" },
  });
});

test("the client rejects misplaced hints and replies meant for another operation", async ({ page }) => {
  const results = await page.evaluate(async () => {
    const { engine, fixtures } = window.harness;
    const puzzle = fixtures["one-place.logic-grid.json"];
    const original = Worker.prototype.postMessage;
    const bogus = { status: "hint", technique: "naked-single", cell: 8, digit: 2, message: "Invalid move" };
    const replies = [
      { ...bogus, cell: 16 }, // Beyond the last cell.
      { ...bogus, digit: 5 }, // Above the largest digit on this board.
      { ...bogus, cell: 2 }, // A given.
      { ...bogus, cell: 0 }, // The player's entry.
      { ...bogus, cell: 15, digit: 1 }, // Repeats A1 only on the diagonal.
      { ...bogus, cell: 8, digit: 1 }, // Repeats A1 only in the column.
      { status: "none", solutions: [] },
    ];
    const outcomes: string[] = [];
    try {
      for (const reply of replies) {
        Worker.prototype.postMessage = function (this: Worker, message: { id: number }): void {
          const data = { id: message.id, ok: true, json: JSON.stringify(reply) };
          queueMicrotask(() => this.dispatchEvent(new MessageEvent("message", { data })));
        } as Worker["postMessage"];
        const outcome = await engine.runEngine({ op: "hint", puzzle, entries: [[0, 1]] })
          .then((response) => response.status, (error: unknown) => (error as Error).name);
        outcomes.push(outcome);
      }
    } finally {
      Worker.prototype.postMessage = original;
    }
    return outcomes;
  });
  expect(results).toEqual(Array(7).fill("Error"));
});

test("the downloadable shape puzzle needs both side clues for uniqueness", async ({ page }) => {
  const results = await page.evaluate(async () => {
    const { engine, fixtures } = window.harness;
    const puzzle = fixtures["turn-the-corner.logic-grid.json"];
    const full = await engine.runEngine({ op: "solve", puzzle });
    if (full.status !== "unique") return [full.status];
    const check = await engine.runEngine({ op: "check", puzzle, answer: full.solutions[0]! });
    const single = [];
    for (const clue of puzzle.edges) {
      const partial = await engine.runEngine({ op: "solve", puzzle: { ...puzzle, edges: [clue] } });
      single.push(partial.status);
    }
    return [full.status, check.status, ...single];
  });
  expect(results).toEqual(["unique", "valid", "multiple", "multiple"]);
});

test("the order of equal-total runs changes the number of answers to Little key", async ({ page }) => {
  const results = await page.evaluate(async () => {
    const { engine, fixtures } = window.harness;
    const puzzle = fixtures["little-key.logic-grid.json"];
    const runs = engine.runsOf(puzzle);
    if (!runs) throw new Error("Missing run clues");
    const solve = (middle: number[]) =>
      engine.runEngine({
        op: "solve",
        puzzle: engine.decodePuzzle({
          ...puzzle,
          rules: {
            ...puzzle.rules,
            runs: { ...runs, columns: runs.columns.with(2, middle) },
          },
        }),
      });

    // Keep an independent solution here. The downloadable file contains only the clues.
    const picture = ["..##.", ".#..#", "..##.", "..#..", ".##.."];
    const answer = engine.decodeAnswer({
      colors: Array.from(picture.join(""), (mark, id) => [id, mark === "#" ? "blue" : "yellow"]),
      edges: [],
    });
    const check = await engine.runEngine({ op: "check", puzzle, answer });
    const original = await engine.runEngine({ op: "solve", puzzle });
    const reversed = await solve([3, 1]);
    const split = await solve([2, 2]);
    return { check, original, answer, reversed: reversed.status, split: split.status };
  });
  expect(results.check).toEqual({ status: "valid" });
  expect(results.original).toEqual({ status: "unique", solutions: [results.answer] });
  expect(results.reversed).toBe("multiple");
  expect(results.split).toBe("none");
});

test("the two clues on A1–B1 in Bend and count constrain different parts of the answer", async ({ page }) => {
  const { original, noLink, noRelation } = await page.evaluate(async () => {
    const { engine, fixtures } = window.harness;
    const puzzle = fixtures["bend-and-count.logic-grid.json"];
    if (puzzle.version !== 4 || !puzzle.rules.runs || !puzzle.rules.regionShape) {
      throw new Error("Bend and count must combine runs with a region shape");
    }
    return {
      original: await engine.runEngine({ op: "solve", puzzle }),
      noLink: await engine.runEngine({ op: "solve", puzzle: { ...puzzle, edges: [] } }),
      noRelation: await engine.runEngine({ op: "solve", puzzle: { ...puzzle, relations: [] } }),
    };
  });

  expect([original.status, noLink.status, noRelation.status]).toEqual(["unique", "multiple", "multiple"]);
  if (!("solutions" in original && "solutions" in noLink && "solutions" in noRelation)) {
    throw new Error("The solver did not return answers for all three puzzles");
  }
  const answer = original.solutions[0]!;
  expect(noLink.solutions).toContainEqual(answer);
  expect(noRelation.solutions).toContainEqual(answer);
  for (const other of noLink.solutions) expect(other.colors).toEqual(answer.colors);
  for (const other of noRelation.solutions) expect(other.edges).toEqual(answer.edges);
  expect(noLink.solutions[0]!.edges).not.toEqual(noLink.solutions[1]!.edges);
  expect(noRelation.solutions[0]!.colors).not.toEqual(noRelation.solutions[1]!.colors);
});

// Letters identify the expected regions, independent of the order the solver discovers them in.
for (const example of [
  { file: "around-the-gap.logic-grid.json", rows: ["ABB", "A.C", "ACC"], cell: 8, size: 3 },
  { file: "four-from-the-top.logic-grid.json", rows: ["ABCD", "ABCD", "ABBD", "DDDD"], cell: 3, size: 7 },
] as const) {
  test(`one area clue decides the partition of ${example.file}`, async ({ page }) => {
    const result = await page.evaluate(async ({ file, rows, cell, size }) => {
      const { engine, fixtures } = window.harness;
      const puzzle = fixtures[file];
      if (puzzle.version !== 5) throw new Error("Missing area clues");
      const regions = rows.join("");
      const answer = engine.decodeAnswer({
        colors: [],
        edges: engine.internalEdges(puzzle).map(([a, b]) => [a, b, regions[a] === regions[b] ? "open" : "border"]),
      });
      const changed = (value: number) => engine.decodePuzzle({
        ...puzzle,
        areas: puzzle.areas.map(([id, n]) => [id, id === cell ? value : n]),
      });
      const original = await engine.runEngine({ op: "solve", puzzle });
      const check = await engine.runEngine({ op: "check", puzzle, answer });
      const smaller = await engine.runEngine({ op: "solve", puzzle: changed(size - 1) });
      const mismatch = await engine.runEngine({ op: "check", puzzle: changed(size - 1), answer });
      const larger = await engine.runEngine({ op: "solve", puzzle: changed(size + 1) });
      return { answer, original, check, smaller, mismatch, larger };
    }, example);
    expect(result.original).toEqual({ status: "unique", solutions: [result.answer] });
    expect(result.check.status).toBe("valid");
    expect(result.smaller.status).toBe("multiple");
    expect(result.mismatch.status).toBe("invalid");
    expect(result.larger.status).toBe("none");
  });
}

test("the zero in Zero, one, two is satisfied by a single region", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { engine, fixtures } = window.harness;
    const puzzle = fixtures["zero-one-two.logic-grid.json"];
    if (puzzle.version !== 6) throw new Error("Missing differences");
    const regions = "AAB" + "A.C" + "DEC";
    const answer = engine.decodeAnswer({
      colors: [],
      edges: engine.internalEdges(puzzle).map(([a, b]) => [a, b, regions[a] === regions[b] ? "open" : "border"]),
    });
    const original = await engine.runEngine({ op: "solve", puzzle });
    const check = await engine.runEngine({ op: "check", puzzle, answer });
    const divided = await engine.runEngine({ op: "solve", puzzle: { ...puzzle, edges: [[0, 1, "border"]] } });
    const omitted = [];
    for (const clue of puzzle.differences) {
      const differences = puzzle.differences.filter((other) => other !== clue);
      const response = await engine.runEngine({ op: "solve", puzzle: { ...puzzle, differences } });
      omitted.push(response.status);
    }
    return { original, answer, check, divided, omitted };
  });
  expect(result.original).toEqual({ status: "unique", solutions: [result.answer] });
  expect(result.check.status).toBe("valid");
  expect(result.divided.status).toBe("none");
  expect(result.omitted).toEqual(["multiple", "multiple", "multiple"]);
});

test("each of the three clues on A1–B1 in Three in one rules out a different answer", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { engine, fixtures } = window.harness;
    const puzzle = fixtures["three-in-one.logic-grid.json"];
    if (puzzle.version !== 6) throw new Error("Missing differences");
    const answer = (regions: string, ink: string) => engine.decodeAnswer({
      colors: Array.from(ink, (mark, id) => [id, mark === "#" ? "blue" : "yellow"]),
      edges: engine.internalEdges(puzzle).map(([a, b]) => [a, b, regions[a] === regions[b] ? "open" : "border"]),
    });
    const ink = "##...#";
    const regions = "ABBACD";
    const solution = answer(regions, ink);
    const original = await engine.runEngine({ op: "solve", puzzle });
    const others = [];
    for (const [change, alternative] of [
      [{ edges: [] }, answer("AABCDD", ink)],
      [{ differences: [[2, 5, 1]] }, answer("ABCADD", ink)],
      [{ relations: [] }, answer(regions, ".###..")],
    ] as const) {
      const modified = engine.decodePuzzle({ ...puzzle, ...change });
      const solve = await engine.runEngine({ op: "solve", puzzle: modified });
      const rejected = await engine.runEngine({ op: "check", puzzle, answer: alternative });
      const accepted = await engine.runEngine({ op: "check", puzzle: modified, answer: alternative });
      others.push({ alternative, solve, rejected: rejected.status, accepted: accepted.status });
    }
    return { original, solution, others };
  });
  expect(result.original).toEqual({ status: "unique", solutions: [result.solution] });
  for (const { alternative, solve, rejected, accepted } of result.others) {
    expect(solve.status).toBe("multiple");
    expect("solutions" in solve && sorted(solve.solutions)).toEqual(sorted([result.solution, alternative]));
    expect([rejected, accepted]).toEqual(["invalid", "valid"]);
  }
});

test("straightening the second L in Double bend leaves one undecided side", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { engine, fixtures } = window.harness;
    const puzzle = fixtures["double-bend.logic-grid.json"];
    if (puzzle.version !== 7) throw new Error("Missing cell shapes");
    const straight = engine.decodePuzzle({
      ...puzzle,
      shapes: [puzzle.shapes[0], [5, { cells: [[0, 0], [1, 0], [2, 0]], transformations: "rotations" }]],
    });
    const expected = (regions: string) => engine.decodeAnswer({
      colors: [],
      edges: engine.internalEdges(puzzle).map(([a, b]) => [a, b, regions[a] === regions[b] ? "open" : "border"]),
    });
    const bent = expected("AAB" + "A.D" + "CDD");
    const together = expected("AAB" + "A.B" + "CCB");
    const apart = expected("AAB" + "A.B" + "CDB");
    const original = await engine.runEngine({ op: "solve", puzzle });
    const check = await engine.runEngine({ op: "check", puzzle, answer: bent });
    const changed = await engine.runEngine({ op: "solve", puzzle: straight });
    const mismatch = await engine.runEngine({ op: "check", puzzle: straight, answer: bent });
    const choices = [];
    for (const n of [0, 1, 2]) {
      const variant = engine.decodePuzzle({ ...straight, differences: [[3, 6, n]] });
      choices.push(await engine.runEngine({ op: "solve", puzzle: variant }));
    }
    return { bent, together, apart, original, check, changed, mismatch, choices };
  });
  expect(result.original).toEqual({ status: "unique", solutions: [result.bent] });
  expect(result.check.status).toBe("valid");
  expect(result.changed.status).toBe("multiple");
  expect("solutions" in result.changed && sorted(result.changed.solutions)).toEqual(sorted([result.together, result.apart]));
  expect(result.mismatch).toMatchObject({ status: "invalid", message: expect.stringContaining("C2") });
  expect(result.choices).toEqual([
    { status: "none", solutions: [] },
    { status: "unique", solutions: [result.together] },
    { status: "unique", solutions: [result.apart] },
  ]);
});

test("each clue matters in Two elbows and only the stated handedness works", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { engine, fixtures } = window.harness;
    const puzzle = fixtures["two-elbows.logic-grid.json"];
    if (puzzle.version !== 7) throw new Error("Missing cell shapes");
    const [small, large] = puzzle.shapes;
    if (!small || !large) throw new Error("Expected two shape clues");
    const [cell, shape] = large;
    const mirror = engine.decodePuzzle({
      ...puzzle,
      shapes: [small, [cell, { ...shape, cells: shape.cells.map(([x, y]) => [1 - x, y]) }]],
    });
    const regions = "AABB" + "A.CB" + "DCCB";
    const answer = engine.decodeAnswer({
      colors: [],
      edges: engine.internalEdges(puzzle).map(([a, b]) => [a, b, regions[a] === regions[b] ? "open" : "border"]),
    });
    const original = await engine.runEngine({ op: "solve", puzzle });
    const check = await engine.runEngine({ op: "check", puzzle, answer });
    const reflected = await engine.runEngine({ op: "solve", puzzle: mirror });
    const mismatch = await engine.runEngine({ op: "check", puzzle: mirror, answer });
    const omissions = [];
    for (const edit of [{ shapes: [small] }, { shapes: [large] }, { areas: [] }, { differences: [] }]) {
      const variant = engine.decodePuzzle({ ...puzzle, ...edit });
      const response = await engine.runEngine({ op: "solve", puzzle: variant });
      omissions.push(response.status);
    }
    return { answer, original, check, reflected, mismatch, omissions };
  });
  expect(result.original).toEqual({ status: "unique", solutions: [result.answer] });
  expect(result.check.status).toBe("valid");
  expect(result.reflected.status).toBe("none");
  expect(result.mismatch).toMatchObject({ status: "invalid", message: expect.stringContaining("D2") });
  expect(result.omissions).toEqual(["multiple", "multiple", "multiple", "multiple"]);
});

test("forced shapes settle a conflict at either end of a large board within budget", async ({ page }) => {
  const statuses = await page.evaluate(async () => {
    const { engine, fixtures } = window.harness;
    const domino = { cells: [[0, 0], [1, 0]], transformations: "rotations" };
    const bar = { cells: [[0, 0], [1, 0], [2, 0]], transformations: "rotations" };
    const results = [];
    for (const rotated of [false, true]) {
      const cell = (i: number) => rotated ? 63 - i : i;
      // Seven rows of domino clues leave only horizontal placements for the bars
      // at A8 and E8. The hole at F8 forces both bars through C8.
      const pairs = Array.from({ length: 56 }, (_, i) => [cell(i), domino]);
      for (const anchors of [[56, 60], [56], [60]]) {
        const puzzle = engine.decodePuzzle({
          ...fixtures["double-bend.logic-grid.json"],
          width: 8,
          height: 8,
          holes: [cell(61)],
          shapes: [...pairs, ...anchors.map((i) => [cell(i), bar])],
        });
        const response = await engine.runEngine({ op: "solve", puzzle, limit: 100 });
        results.push(response.status);
      }
    }
    return results;
  });
  expect(statuses).toEqual(["none", "multiple", "multiple", "none", "multiple", "multiple"]);
});

test("moving a label and restyling a path preserve One crossing, shortening it changes the answer", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { engine, fixtures } = window.harness;
    const puzzle = fixtures["one-crossing.logic-grid.json"];
    if (puzzle.version !== 8) throw new Error("Missing counts");
    const [row, path] = puzzle.counts;
    if (!row || path?.target.kind !== "path") throw new Error("Expected a row and a path");
    const { cells } = path.target;
    const redrawn = engine.decodePuzzle({
      ...puzzle,
      counts: [
        { ...row, display: "end" },
        { ...path, target: { kind: "path", cells: cells.toReversed() }, display: "dashed" },
      ],
    });
    const shorter = engine.decodePuzzle({
      ...puzzle,
      counts: [row, { ...path, target: { kind: "path", cells: cells.slice(0, -1) } }],
    });
    const answer = (last: string) => engine.decodeAnswer({
      colors: ["blue", "yellow", "yellow", "yellow", "blue", last].map((color, i) => [i, color]),
      edges: [],
    });
    const only = answer("yellow");
    const extra = answer("blue");
    const solve = (file: Puzzle) => engine.runEngine({ op: "solve", puzzle: file });
    return {
      only,
      extra,
      original: await solve(puzzle),
      moved: await solve(redrawn),
      shortened: await solve(shorter),
      rejected: await engine.runEngine({ op: "check", puzzle, answer: extra }),
      accepted: await engine.runEngine({ op: "check", puzzle: shorter, answer: extra }),
    };
  });
  expect(result.original).toEqual({ status: "unique", solutions: [result.only] });
  expect(result.moved).toEqual(result.original);
  expect(result.shortened.status).toBe("multiple");
  expect("solutions" in result.shortened && sorted(result.shortened.solutions)).toEqual(sorted([result.only, result.extra]));
  expect(result.rejected).toMatchObject({ status: "invalid", message: expect.stringContaining("Count #2") });
  expect(result.accepted.status).toBe("valid");
});

test("Around the bend counts the shared segment in each path and skips the hole", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { engine, fixtures } = window.harness;
    const puzzle = fixtures["around-the-bend.logic-grid.json"];
    if (puzzle.version !== 8) throw new Error("Missing counts");
    const answer = engine.decodeAnswer({
      colors: [0, 1, 2, 3, 5, 6, 7, 8].map((id) => [id, [2, 5, 7].includes(id) ? "blue" : "yellow"]),
      edges: [],
    });
    const solve = (changes: object) =>
      engine.runEngine({ op: "solve", puzzle: engine.decodePuzzle({ ...puzzle, ...changes }) });
    const missing = [];
    for (const index of puzzle.counts.keys()) {
      missing.push((await solve({ counts: puzzle.counts.toSpliced(index, 1) })).status);
    }
    missing.push((await solve({ relations: [] })).status);
    const conflict = await solve({ relations: [...puzzle.relations, [2, 5, "different"]] });
    const repeated = await solve({ counts: [...puzzle.counts, ...puzzle.counts] });
    const check = await engine.runEngine({ op: "check", puzzle, answer });
    return { answer, original: await solve({}), repeated, missing, conflict, check };
  });
  expect(result.original).toEqual({ status: "unique", solutions: [result.answer] });
  expect(result.repeated).toEqual(result.original);
  expect(result.check.status).toBe("valid");
  expect(result.missing).toEqual(Array(5).fill("multiple"));
  expect(result.conflict).toEqual({ status: "none", solutions: [] });
});

test("one repeat anywhere on the path is enough, including two repeats", async ({ page }) => {
  const valid = await page.evaluate(async () => {
    const { engine, fixtures } = window.harness;
    const puzzle = fixtures["one-repeat.logic-grid.json"];
    const accepted = [];
    for (const row of ["BBB", "BBY", "BYB", "BYY", "YBB", "YBY", "YYB", "YYY"]) {
      const answer = engine.decodeAnswer({
        colors: Array.from(row, (color, i) => [i, color === "B" ? "blue" : "yellow"]),
        edges: [],
      });
      const result = await engine.runEngine({ op: "check", puzzle, answer });
      if (result.status === "error") throw new Error(result.message);
      if (result.status === "valid") accepted.push(row);
    }
    return accepted;
  });
  expect(valid).toEqual(["BBB", "BBY", "BYY", "YBB", "YYB", "YYY"]);
});

test("the two paths in A shared step each rule out a different bottom row", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { engine, fixtures } = window.harness;
    const puzzle = fixtures["shared-step.logic-grid.json"];
    if (puzzle.version !== 9) throw new Error("Missing path conditions");
    const [first, second] = puzzle.chains;
    if (!first || !second) throw new Error("Expected two paths");
    const solve = (file: Puzzle) => engine.runEngine({ op: "solve", puzzle: file });
    const answer = (row: string) => engine.decodeAnswer({
      colors: Array.from("BYY" + row, (color, i) => [i, color === "B" ? "blue" : "yellow"]),
      edges: [],
    });
    const rows = [answer("BBY"), answer("BYB"), answer("YBB")];
    const checks = [];
    for (const candidate of rows) {
      const result = await engine.runEngine({ op: "check", puzzle, answer: candidate });
      checks.push(result.status);
    }
    const reversed = { ...first, cells: first.cells.toReversed() };
    return {
      rows,
      checks,
      original: await solve(puzzle),
      firstFlipped: await solve({ ...puzzle, chains: [{ ...first, negate: false }, second] }),
      secondFlipped: await solve({ ...puzzle, chains: [first, { ...second, negate: true }] }),
      changed: await solve({ ...puzzle, chains: [reversed, second] }),
      restored: await solve({ ...puzzle, chains: [{ ...reversed, steps: first.steps.toReversed() }, second] }),
    };
  });
  const [both, failsSecond, failsFirst] = result.rows;
  expect(result.checks).toEqual(["valid", "invalid", "invalid"]);
  expect(result.original).toEqual({ status: "unique", solutions: [both] });
  expect(result.firstFlipped).toEqual({ status: "unique", solutions: [failsFirst] });
  expect(result.secondFlipped).toEqual({ status: "unique", solutions: [failsSecond] });
  expect(result.changed.status).toBe("multiple");
  expect(result.restored).toEqual(result.original);
});

test("a path across a region difference can reverse every color without moving a border", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { engine, fixtures } = window.harness;
    const elbows = fixtures["two-elbows.logic-grid.json"];
    const variants = [];
    for (const count of [3, 2]) {
      const puzzle = engine.decodePuzzle({
        ...elbows,
        version: 8,
        answerMode: "both",
        rules: { ...elbows.rules, alternate: true },
        counts: [{ color: "blue", count, target: { kind: "path", cells: [0, 1, 2, 6, 7] }, display: "solid" }],
      });
      const solved = await engine.runEngine({ op: "solve", puzzle });
      if (solved.status !== "unique") throw new Error(`Expected unique, got ${solved.status}`);
      const answer = solved.solutions[0]!;
      const check = await engine.runEngine({ op: "check", puzzle, answer });
      variants.push({ answer, status: check.status });
    }
    return variants;
  });
  const [first, second] = result;
  expect(result.map(({ status }) => status)).toEqual(["valid", "valid"]);
  if (!first || !second) throw new Error("Missing a count variant");
  expect(first.answer.edges).toEqual(second.answer.edges);
  expect(first.answer.edges).toContainEqual([2, 6, "border"]);
  expect(first.answer.colors.filter(([, color]) => color === "blue").map(([id]) => id)).toEqual([0, 2, 7, 8, 10]);
  expect(second.answer.colors).toEqual(
    first.answer.colors.map(([id, color]) => [id, color === "blue" ? "yellow" : "blue"]),
  );
});

test("Twin sails distinguishes tile identities even when every ink looks identical", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { engine, fixtures } = window.harness;
    const puzzle = fixtures["twin-sails.logic-grid.json"];
    if (!puzzle.tileRuns) throw new Error("Missing tile runs");
    const runs = puzzle.tileRuns;
    const solve = (tileRuns: typeof runs) => engine.runEngine({ op: "solve", puzzle: { ...puzzle, tileRuns } });
    const checks = [];
    for (const row of ["AB.", "A.B", ".AB"]) {
      const answer = engine.decodeAnswer({
        colors: [], edges: [], tiles: Array.from("W.W" + row, (tile, id) => [id, tile]),
      });
      checks.push((await engine.runEngine({ op: "check", puzzle, answer })).status);
    }
    return {
      checks,
      full: await solve(runs),
      repainted: await solve({
        ...runs,
        inks: runs.inks.toReversed().map((ink) => ({ ...ink, color: "#FFFFFF" })),
        tiles: runs.tiles.toReversed(),
      }),
      swapped: await solve({ ...runs, columns: [[[1, "W"], [1, "B"]], [[1, "A"]], [[1, "W"]]] }),
    };
  });
  expect(result.checks).toEqual(["valid", "invalid", "invalid"]);
  expect(result.full).toEqual({
    status: "unique",
    solutions: [{ colors: [], edges: [], tiles: Array.from("W.WAB.", (tile, id) => [id, tile]) }],
  });
  expect(result.repainted).toEqual(result.full);
  expect(result.swapped).toEqual({ status: "none", solutions: [] });
});

test("Cross stitch has one, two or no solutions with the same totals for every tile", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { engine, fixtures } = window.harness;
    const puzzle = fixtures["cross-stitch.logic-grid.json"];
    if (!puzzle.tileRuns) throw new Error("Missing tile runs");
    const runs = puzzle.tileRuns;
    const swap = (index: number) => {
      const columns = [...runs.columns];
      [columns[0], columns[index]] = [columns[index]!, columns[0]!];
      return engine.runEngine({ op: "solve", puzzle: { ...puzzle, tileRuns: { ...runs, columns } } });
    };
    return { full: await swap(0), pair: await swap(1), none: await swap(3) };
  });
  const values = ["A...B", ".B.A.", "..W..", ".A.A.", "B...B"].join("");
  expect(result.full).toEqual({
    status: "unique",
    solutions: [{ colors: [], edges: [], tiles: Array.from(values, (tile, id) => [id, tile]) }],
  });
  expect(result.pair.status).toBe("multiple");
  expect(result.none).toEqual({ status: "none", solutions: [] });
});

test("A stitch apart can lose uniqueness in the tiles or the borders independently", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { engine, fixtures } = window.harness;
    const puzzle = fixtures["a-stitch-apart.logic-grid.json"];
    if (!puzzle.tileRuns) throw new Error("Missing tile runs");
    const solve = (file: Puzzle) => engine.runEngine({ op: "solve", puzzle: file });
    const full = await solve(puzzle);
    if (full.status !== "unique") throw new Error("Expected one answer");
    const answer = full.solutions[0]!;
    const check = await engine.runEngine({ op: "check", puzzle, answer });
    const noFixed = await solve({ ...puzzle, tileRuns: { ...puzzle.tileRuns, fixed: [] } });
    const noArea = await solve({ ...puzzle, areas: puzzle.areas.slice(0, 2) });
    if (noFixed.status !== "multiple" || noArea.status !== "multiple") throw new Error("Expected two witnesses");
    return { answer, check, tiles: noFixed.solutions, borders: noArea.solutions };
  });
  const { answer, check, tiles, borders } = result;
  expect(check.status).toBe("valid");
  expect(answer.tiles).toEqual([[0, "."], [1, "."], [2, "A"], [3, "W"], [5, "A"], [6, "B"], [7, "A"], [8, "."]]);
  // The two consecutive A tiles in column C span a region boundary.
  expect(answer.edges).toContainEqual([2, 5, "border"]);
  expect(tiles.map((item) => item.edges)).toEqual([answer.edges, answer.edges]);
  expect(tiles[0]!.tiles).not.toEqual(tiles[1]!.tiles);
  expect(borders.map((item) => item.tiles)).toEqual([answer.tiles, answer.tiles]);
  expect(borders[0]!.edges).not.toEqual(borders[1]!.edges);
});

test("checks answers separately from analysis", async ({ page }) => {
  const results = await page.evaluate(async () => {
    const { engine, fixtures, expected } = window.harness;
    const [first, second] = expected["multiple.json"]!.solutions;
    return Promise.all([
      engine.runEngine({ op: "check", puzzle: fixtures["unique.json"], answer: first! }),
      engine.runEngine({ op: "check", puzzle: fixtures["unique.json"], answer: second! }),
    ]);
  });
  expect(results[0]).toEqual({ status: "valid" });
  expect(results[1].status).toBe("invalid");
});

test("the production worker reads, solves and checks large grids through the last cell", async ({ page }) => {
  const cases = [
    "Blue frame, twenty by fifteen",
    "Single cells with clues at the far corner",
    "Tiles on twenty-five by twenty-five fixed at the far corner",
  ].map((name) => large.find((entry) => entry.name === name)!.puzzle);
  const results = await page.evaluate(async (files) => {
    const { engine } = window.harness;
    const answers = [];
    for (const file of files) {
      const puzzle = engine.decodePuzzle(file);
      const response = await engine.runEngine({ op: "solve", puzzle });
      if (response.status !== "unique") throw new Error(`${puzzle.title} gave ${response.status}`);
      const answer = response.solutions[0]!;
      const check = await engine.runEngine({ op: "check", puzzle, answer });
      answers.push({ answer, check: check.status });
    }
    return answers;
  }, cases);
  expect(results.map(({ check }) => check)).toEqual(["valid", "valid", "valid"]);
  expect(results[0]!.answer.colors).toEqual(Array.from({ length: 300 }, (_, id) => [
    id, id < 20 || id >= 280 || id % 20 === 0 || id % 20 === 19 ? "blue" : "yellow",
  ]));
  expect(results[1]!.answer.edges).toContainEqual([623, 624, "border"]);
  expect(results[2]!.answer.tiles?.at(-1)?.[0]).toBe(624);
});

test("reports malformed requests as errors and keeps working", async ({ page }) => {
  const results = await page.evaluate(async () => {
    const { engine, fixtures } = window.harness;
    const broken = { ...fixtures["unique.json"], width: 9 };
    return [
      await engine.runEngine({ op: "solve", puzzle: broken }),
      await engine.runEngine({ op: "solve", puzzle: fixtures["unique.json"] }),
    ];
  });
  expect(results[0]!.status).toBe("error");
  expect(results[1]!.status).toBe("unique");
});

test("cancels before the worker replies, then runs a fresh request", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { engine, fixtures, workers } = window.harness;
    const controller = new AbortController();
    const cancelled = engine.runEngine({ op: "solve", puzzle: fixtures["multiple.json"] }, controller.signal);
    controller.abort();
    const outcome = await cancelled.then(
      (response) => ({ resolved: response.status }),
      (error: unknown) => ({ rejected: (error as Error).name }),
    );
    const terminated = workers.at(-1)!.terminated;
    const fresh = await engine.runEngine({ op: "solve", puzzle: fixtures["unique.json"] });
    return { outcome, terminated, fresh: fresh.status, workerCount: workers.length };
  });
  expect(result.outcome).toEqual({ rejected: "AbortError" });
  expect(result.terminated).toBe(true);
  expect(result.fresh).toBe("unique");
  expect(result.workerCount).toBe(2);
});

test("cancels a running search and a newer request still gets its own answer", async ({ page }) => {
  // Warm the actual module. The next request will reuse this worker. Signal receipt on the same
  // channel as the reply so even a fast search cannot deliver its result before the signal.
  await page.evaluate(() =>
    window.harness.engine.runEngine({ op: "solve", puzzle: window.harness.fixtures["unique.json"] }),
  );
  expect(page.workers()).toHaveLength(1);
  await page.workers()[0]!.evaluate(() => {
    const handle = self.onmessage!;
    self.onmessage = (event) => {
      self.postMessage("search-received");
      return handle.call(self, event);
    };
  });
  const result = await page.evaluate(async () => {
    const { engine, fixtures, slow, workers } = window.harness;
    const staleWorker = workers.at(-1)!;
    const controller = new AbortController();
    const started = performance.now();
    staleWorker.worker.addEventListener("message", (event) => {
      if (event.data === "search-received") controller.abort();
    }, { once: true });
    const stale = engine
      .runEngine({ op: "solve", puzzle: slow, limit: Number.MAX_SAFE_INTEGER }, controller.signal)
      .then(
        (response) => ({ resolved: response.status }),
        (error: unknown) => ({ rejected: (error as Error).name }),
      );
    const outcome = await stale;
    const newer = await engine.runEngine({ op: "solve", puzzle: fixtures["multiple.json"] });
    return {
      stale: outcome,
      staleTerminated: staleWorker.terminated,
      newer: newer.status,
      workerCount: workers.length,
      elapsed: performance.now() - started,
    };
  });
  expect(result.stale).toEqual({ rejected: "AbortError" });
  expect(result.staleTerminated).toBe(true);
  expect(result.newer).toBe("multiple");
  expect(result.workerCount).toBe(2);
  expect(result.elapsed).toBeLessThan(10_000);
});

test("reports a search that exhausts its budget as inconclusive", async ({ page }) => {
  const response = await page.evaluate(() =>
    window.harness.engine.runEngine({ op: "solve", puzzle: window.harness.slow, limit: 10_000 }),
  );
  expect(response).toEqual({ status: "inconclusive", solutions: [] });
});

test("a reply from a superseded request never reaches its caller", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { engine, fixtures } = window.harness;
    const outcomes: string[] = [];
    const first = new AbortController();
    const older = engine
      .runEngine({ op: "solve", puzzle: fixtures["multiple.json"] }, first.signal)
      .then(
        (response) => outcomes.push(`older resolved ${response.status}`),
        (error: unknown) => outcomes.push(`older rejected ${(error as Error).name}`),
      );
    first.abort();
    const newer = engine
      .runEngine({ op: "solve", puzzle: fixtures["unique.json"] })
      .then((response) => outcomes.push(`newer resolved ${response.status}`));
    await Promise.all([older, newer]);
    // Give a terminated worker every chance to deliver a late message.
    await new Promise((resolve) => setTimeout(resolve, 500));
    return outcomes;
  });
  expect(result).toEqual(["older rejected AbortError", "newer resolved unique"]);
});
