import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { decodePuzzle, decodeResponse, type Request, type Response } from "../src/index.ts";
import { instantiateEngine, type WasmEngine } from "../src/wasm.ts";
import { enumerateAnswers } from "./enumerate.ts";
import {
  accepted,
  areas,
  cellShapes,
  chains,
  checkPuzzle,
  checks,
  counts,
  differences,
  expected,
  malformed,
  modes,
  puzzleFiles,
  readFixture,
  repoRoot,
  runs,
  shapes,
  sortSolutions,
  tiles,
} from "./fixtures.ts";

const wasmPath = join(
  repoRoot,
  "target",
  "wasm32-unknown-unknown",
  "release",
  "puzzle_wasm.wasm",
);

let engine: WasmEngine;

beforeAll(async () => {
  if (!existsSync(wasmPath)) {
    throw new Error(`${wasmPath} is missing. Build it with "npm run build:wasm".`);
  }
  engine = await instantiateEngine(readFileSync(wasmPath));
});

/** Sends raw JSON text and checks that the reply follows the response contract. */
const callText = (json: string): Response => decodeResponse(JSON.parse(engine.call(json)));
const call = (request: Request | Record<string, unknown>): Response =>
  callText(JSON.stringify(request));

describe("WebAssembly engine against the shared fixtures", () => {
  it.each(puzzleFiles)("solves %s as expected", (name) => {
    const response = call({ op: "solve", puzzle: decodePuzzle(readFixture(name)) });
    const want = expected[name];
    expect(response.status).toBe(want.status);
    if ("solutions" in response) {
      expect(sortSolutions(response.solutions)).toEqual(sortSolutions(want.solutions));
    }
  });

  it.each(puzzleFiles)("accepts every answer it returns for %s", (name) => {
    const puzzle = decodePuzzle(readFixture(name));
    const response = call({ op: "solve", puzzle });
    if (!("solutions" in response)) throw new Error(`Unexpected response ${JSON.stringify(response)}`);
    for (const answer of response.solutions) {
      expect(call({ op: "check", puzzle, answer })).toEqual({ status: "valid" });
    }
  });

  it.each([
    ...modes.map((entry) => [`version 2 example ${entry.name}`, entry] as const),
    ...shapes.map((entry) => [`version 3 example ${entry.name}`, entry] as const),
    ...runs.map((entry) => [`version 4 example ${entry.name}`, entry] as const),
    ...areas.map((entry) => [`version 5 example ${entry.name}`, entry] as const),
    ...differences.map((entry) => [`version 6 example ${entry.name}`, entry] as const),
    ...cellShapes.map((entry) => [`version 7 example ${entry.name}`, entry] as const),
    ...counts.map((entry) => [`version 8 example ${entry.name}`, entry] as const),
    ...chains.map((entry) => [`version 9 example ${entry.name}`, entry] as const),
    ...tiles.map((entry) => [`version 10 example ${entry.name}`, entry] as const),
  ])(
    "solves %s as expected",
    (_name, entry) => {
      const puzzle = decodePuzzle(entry.puzzle);
      const response = call({ op: "solve", puzzle });
      expect(response.status).toBe(entry.status);
      if (!("solutions" in response)) throw new Error(`Unexpected response ${JSON.stringify(response)}`);
      // Every witness is a genuine answer, distinct from the other, and passes the engine's check.
      const all = enumerateAnswers(puzzle).map((answer) => JSON.stringify(answer));
      const found = response.solutions.map((answer) => JSON.stringify(answer));
      expect(new Set(found).size).toBe(found.length);
      for (const [index, answer] of response.solutions.entries()) {
        expect(all).toContain(found[index]);
        expect(call({ op: "check", puzzle, answer })).toEqual({ status: "valid" });
      }
    },
    // The rows-only five by five has 18,000 answers to enumerate.
    30_000,
  );

  it("reports a search that runs out of budget as inconclusive", () => {
    const puzzle = decodePuzzle(readFixture("multiple.json"));
    const response = call({ op: "solve", puzzle, limit: 1 });
    expect(response.status).toBe("inconclusive");
  });

  it("reports a region shape search that runs out of budget as inconclusive", () => {
    const entry = shapes.find((candidate) => candidate.name === "four by four without the top left quarter, L shape and region size three");
    const response = call({ op: "solve", puzzle: decodePuzzle(entry!.puzzle), limit: 1 });
    expect(response.status).toBe("inconclusive");
  });

  it("reports a run clue search that runs out of budget as inconclusive", () => {
    // The rows alone allow 1,920 boards. With all columns present even an ambiguous
    // variant can yield both witnesses after just one choice.
    const entry = runs.find((candidate) => candidate.name === "Little key rows without column clues");
    if (!entry) throw new Error("Missing rows-only run puzzle");
    const puzzle = decodePuzzle(entry.puzzle);
    expect(call({ op: "solve", puzzle, limit: 1 }).status).toBe("inconclusive");
    expect(call({ op: "solve", puzzle }).status).toBe("multiple");
  });

  it("reports an area clue search that runs out of budget as inconclusive", () => {
    const entry = areas.find((candidate) => candidate.name === "Ring of eight around a hole without numbers");
    if (!entry) throw new Error("Missing unnumbered ring");
    const puzzle = decodePuzzle(entry.puzzle);
    expect(call({ op: "solve", puzzle, limit: 1 }).status).toBe("inconclusive");
    expect(call({ op: "solve", puzzle }).status).toBe("multiple");
  });

  it("returns the issue's unique ring answer for the clues in either order", () => {
    const want = enumerateAnswers(decodePuzzle(areas.find((entry) => entry.name === "Ring, A1 is 3, B1 is 2 and C3 is 3")!.puzzle));
    expect(want).toHaveLength(1);
    for (const name of [
      "Ring, A1 is 3, B1 is 2 and C3 is 3",
      "Ring, C3 is 3 then B1 is 2 then A1 is 3, listed late first",
      "Ring, A1 is 3, B1 is 2, C3 is 3 and A2 repeats 3",
    ]) {
      const puzzle = decodePuzzle(areas.find((entry) => entry.name === name)!.puzzle);
      expect(call({ op: "solve", puzzle })).toEqual({ status: "unique", solutions: want });
    }
  });

  it("reports a size difference search that runs out of budget as inconclusive", () => {
    const entry = differences.find((candidate) => candidate.name === "Ring without C1-C2");
    if (!entry) throw new Error("Missing ring without C1-C2");
    const puzzle = decodePuzzle(entry.puzzle);
    expect(call({ op: "solve", puzzle, limit: 1 }).status).toBe("inconclusive");
    expect(call({ op: "solve", puzzle }).status).toBe("multiple");
  });

  it("returns the issue's unique size difference answers, whatever the clue order", () => {
    for (const [name, others] of [
      ["Ring, A1-B1 is 0, C1-C2 is 1 and A2-A3 is 2", ["Ring, the same three differences listed in reverse"]],
      ["Both mode ring, the three differences with alternation and A1 blue", []],
      ["Three by two, B1 is 1 and A1-A2 differs by 2", []],
      ["Row of five, late anchor: only D1-E1 differs by 3", []],
    ] as const) {
      const want = enumerateAnswers(decodePuzzle(differences.find((entry) => entry.name === name)!.puzzle));
      expect(want).toHaveLength(1);
      for (const variant of [name, ...others]) {
        const puzzle = decodePuzzle(differences.find((entry) => entry.name === variant)!.puzzle);
        expect(call({ op: "solve", puzzle })).toEqual({ status: "unique", solutions: want });
      }
    }
  });

  it("reports a shape clue search that runs out of budget as inconclusive", () => {
    const entry = cellShapes.find((candidate) => candidate.name === "Ring, L at C2");
    if (!entry) throw new Error("Missing ring with an L at C2");
    const puzzle = decodePuzzle(entry.puzzle);
    expect(call({ op: "solve", puzzle, limit: 1 }).status).toBe("inconclusive");
    expect(call({ op: "solve", puzzle }).status).toBe("multiple");
  });

  it("returns the issue's unique shape clue answers, whatever the clue order or template orientation", () => {
    for (const [name, others] of [
      ["Ring, L at A1 and C2", ["Ring, L at C2 and A1 listed in reverse"]],
      ["Three by two, T at A1", ["Three by two, T at B1 and T at A1"]],
      ["Three by two, S at A1", ["Three by two, S at A1 drawn upright", "Three by two, S at A1 drawn elsewhere on its grid"]],
      ["Three by two, late anchor: only T at C2", []],
      ["Four by three, every clue", []],
      ["Four by three with C1-C2 differing by 3", []],
      ["Both mode, T at A1 with A1 blue and alternation", []],
    ] as const) {
      const want = enumerateAnswers(decodePuzzle(cellShapes.find((entry) => entry.name === name)!.puzzle));
      expect(want).toHaveLength(1);
      for (const variant of [name, ...others]) {
        const puzzle = decodePuzzle(cellShapes.find((entry) => entry.name === variant)!.puzzle);
        expect(call({ op: "solve", puzzle })).toEqual({ status: "unique", solutions: want });
      }
    }
  });

  it("reports a count clue search that runs out of budget as inconclusive, never unique", () => {
    // The full One crossing is settled by propagation before a single choice is needed.
    for (const name of ["Row of three, one blue", "Path around a hole", "Both mode, one coloring and one partition"]) {
      const entry = counts.find((candidate) => candidate.name === name);
      if (!entry) throw new Error(`Missing count example ${name}`);
      const puzzle = decodePuzzle(entry.puzzle);
      expect(call({ op: "solve", puzzle, limit: 1 }).status).toBe("inconclusive");
      expect(call({ op: "solve", puzzle }).status).toBe(entry.status);
    }
  });

  it("returns the issue's unique count answers, whatever the clue order, label, direction or stroke", () => {
    for (const [name, others] of [
      [
        "One crossing",
        [
          "One crossing with the row label at the end",
          "One crossing with the path reversed",
          "One crossing with a dashed path",
          "One crossing with the counts listed in reverse",
        ],
      ],
      ["Around the bend", []],
      ["Eight by eight, a 64-cell path with eight yellow", []],
      ["Both mode, one coloring and one partition", []],
    ] as const) {
      const want = enumerateAnswers(decodePuzzle(counts.find((entry) => entry.name === name)!.puzzle));
      expect(want).toHaveLength(1);
      for (const variant of [name, ...others]) {
        const puzzle = decodePuzzle(counts.find((entry) => entry.name === variant)!.puzzle);
        expect(call({ op: "solve", puzzle })).toEqual({ status: "unique", solutions: want });
      }
    }
  });

  it("reports a path condition search that runs out of budget as inconclusive, never unique", () => {
    for (const name of [
      "Row of three, not both steps change",
      "Crossing conditions without A1 blue",
      "Both mode, one coloring and two partitions",
      "Eight by eight, a 64-cell snake failing at least one step",
    ]) {
      const entry = chains.find((candidate) => candidate.name === name);
      if (!entry) throw new Error(`Missing path condition example ${name}`);
      const puzzle = decodePuzzle(entry.puzzle);
      expect(call({ op: "solve", puzzle, limit: 1 }).status).toBe("inconclusive");
      expect(call({ op: "solve", puzzle }).status).toBe(entry.status);
    }
  });

  it("returns the issue's unique path condition answers, whatever the order, direction or stroke", () => {
    for (const [name, others] of [
      [
        "Crossing conditions",
        [
          "Crossing conditions with the first path reversed",
          "Crossing conditions with the second path reversed",
          "Crossing conditions listed in reverse",
          "Crossing conditions with dashed paths",
        ],
      ],
      ["Crossing conditions with the first path required whole", []],
      ["Eight by eight, a 64-cell snake matching every step", ["Eight by eight, a 64-cell snake matching none of the opposite steps"]],
      ["Both mode, one coloring and one partition", []],
    ] as const) {
      const want = enumerateAnswers(decodePuzzle(chains.find((entry) => entry.name === name)!.puzzle));
      expect(want).toHaveLength(1);
      for (const variant of [name, ...others]) {
        const puzzle = decodePuzzle(chains.find((entry) => entry.name === variant)!.puzzle);
        expect(call({ op: "solve", puzzle })).toEqual({ status: "unique", solutions: want });
      }
    }
  });

  it("reports a tile run search that runs out of budget as inconclusive, never unique", () => {
    // The rows alone leave thousands of boards; no search can show two of them without a choice.
    for (const name of ["Five by five, rows only"]) {
      const entry = tiles.find((candidate) => candidate.name === name);
      if (!entry) throw new Error(`Missing tile example ${name}`);
      const puzzle = decodePuzzle(entry.puzzle);
      expect(call({ op: "solve", puzzle, limit: 1 }).status).toBe("inconclusive");
      expect(call({ op: "solve", puzzle }).status).toBe(entry.status);
    }
    // A budget can stop a search early but never changes a conclusion it reaches.
    for (const entry of tiles) {
      const puzzle = decodePuzzle(entry.puzzle);
      for (const limit of [1, 2, 10, 100]) {
        expect(["inconclusive", entry.status]).toContain(call({ op: "solve", puzzle, limit }).status);
      }
    }
  });

  it("returns the issue's unique tile answers, whatever the palette order, ink colors or ink order", () => {
    for (const [name, others] of [
      [
        "Three by two",
        [
          "Three by two with the inks of A and B reversed",
          "Three by two with ink 2 repainted",
          "Three by two with the palette listed in reverse",
          "Three by two on a light background",
          "Three by two with every given fixed",
          "Three by two, rows only with B fixed at B2",
        ],
      ],
      ["Five by five", ["Five by five with a look-alike of A that no clue uses"]],
      ["Two by two, all four orientations", []],
      ["Eight by two with the largest palette and a maximal line", []],
      ["Eight by eight with every line maximal", []],
      ["Row of three without the middle, 1A 1A", []],
      ["Both mode, four orientations with region size 2 and A1-B1 open", []],
    ] as const) {
      const want = enumerateAnswers(decodePuzzle(tiles.find((entry) => entry.name === name)!.puzzle));
      expect(want).toHaveLength(1);
      for (const variant of [name, ...others]) {
        const puzzle = decodePuzzle(tiles.find((entry) => entry.name === variant)!.puzzle);
        expect(call({ op: "solve", puzzle })).toEqual({ status: "unique", solutions: want });
      }
    }
  });

  it("returns two distinct tile witnesses from the enumerated answers", () => {
    for (const name of ["Five by five, first two column clues swapped", "Both mode, four orientations with region size 2"]) {
      const puzzle = decodePuzzle(tiles.find((entry) => entry.name === name)!.puzzle);
      const response = call({ op: "solve", puzzle });
      if (!("solutions" in response)) throw new Error(`Unexpected response ${JSON.stringify(response)}`);
      expect(response.status).toBe("multiple");
      expect(sortSolutions(response.solutions)).toEqual(sortSolutions(enumerateAnswers(puzzle)));
    }
  });
  it("explains a path condition mismatch with the path and its comparisons", () => {
    for (const name of ["chains: blue, yellow, blue changes at both steps", "chains: crossing answer that matches the whole first pattern"]) {
      const entry = checks.find((candidate) => candidate.name === name)!;
      const response = call({ op: "check", puzzle: checkPuzzle(entry), answer: entry.answer });
      expect(response.status).toBe("invalid");
      const message = (response as { message: string }).message;
      expect(message).toMatch(/\bA1\b/);
      expect(message).toMatch(/\b(different|same)\b/i);
    }
  });

  it("explains a count mismatch with the number of matching cells", () => {
    for (const [name, matched] of [
      ["counts: one crossing answer with C2 blue as well", 2],
      ["counts: around the bend answer with A2 blue too", 2],
    ] as const) {
      const entry = checks.find((candidate) => candidate.name === name)!;
      const response = call({ op: "check", puzzle: checkPuzzle(entry), answer: entry.answer });
      expect(response.status).toBe("invalid");
      expect((response as { message: string }).message).toMatch(new RegExp(`\\b${matched}\\b`));
    }
  });

  it("names a cell whose region does not match its shape clue", () => {
    for (const [name, cell] of [
      ["cell shapes: the ring with a straight three at C2 where an L belongs", 5],
      ["cell shapes: the S answer drawn for its mirror image", 0],
    ] as const) {
      const entry = checks.find((candidate) => candidate.name === name)!;
      const response = call({ op: "check", puzzle: checkPuzzle(entry), answer: entry.answer });
      expect(response.status).toBe("invalid");
      expect((response as { message: string }).message).toMatch(new RegExp(`\\b${["A", "B", "C"][cell % 3]}${Math.floor(cell / 3) + 1}\\b|\\bcell ${cell}\\b`, "i"));
    }
  });

  it.each(checks.map((entry) => [entry.name, entry] as const))("checks %s", (_name, entry) => {
    const response = call({ op: "check", puzzle: checkPuzzle(entry), answer: entry.answer });
    expect(response.status).toBe(entry.status);
    if (response.status !== "valid") {
      expect((response as { message: string }).message.length).toBeGreaterThan(0);
    }
  });

  it.each(accepted.map((entry) => [entry.name, entry.input] as const))(
    "agrees that %s is a valid puzzle",
    (_name, input) => {
      expect(call({ op: "solve", puzzle: input as Record<string, unknown>, limit: 1000 }).status).not.toBe(
        "error",
      );
    },
  );

  it.each(malformed.map((entry) => [entry.name, entry.input] as const))(
    "agrees that %s is malformed",
    (_name, input) => {
      expect(() => decodePuzzle(input)).toThrow();
      const solve = call({ op: "solve", puzzle: input as Record<string, unknown> });
      expect(solve.status).toBe("error");
      expect((solve as { message: string }).message.length).toBeGreaterThan(0);
    },
  );

  it.each([
    ["text that is not JSON", "{"],
    ["an unknown operation", JSON.stringify({ op: "explain", puzzle: readFixture("unique.json") })],
    ["a zero budget", JSON.stringify({ op: "solve", puzzle: readFixture("unique.json"), limit: 0 })],
    ["a check without an answer", JSON.stringify({ op: "check", puzzle: readFixture("unique.json") })],
    ["an unknown request field", JSON.stringify({ op: "solve", puzzle: readFixture("unique.json"), seed: 1 })],
  ])("reports %s as an error", (_name, json) => {
    expect(callText(json).status).toBe("error");
  });

  it("keeps working after an error and across many calls", () => {
    const puzzle = decodePuzzle(readFixture("unique.json"));
    for (let index = 0; index < 50; index += 1) {
      expect(callText("not json").status).toBe("error");
      expect(call({ op: "solve", puzzle }).status).toBe("unique");
    }
  });

  it.each([200_000, 3_000_000])("answers a %i-character title with an error", (length) => {
    const puzzle = { ...decodePuzzle(readFixture("unique.json")), title: "x".repeat(length) };
    expect(call({ op: "solve", puzzle }).status).toBe("error");
    expect(call({ op: "solve", puzzle: decodePuzzle(readFixture("unique.json")) }).status).toBe("unique");
  });
});
