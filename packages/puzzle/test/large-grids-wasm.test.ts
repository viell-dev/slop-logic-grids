import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { decodePuzzle, decodeResponse, type Answer, type Response } from "../src/index.ts";
import { instantiateEngine, type WasmEngine } from "../src/wasm.ts";
import { largeGrids, repoRoot } from "./fixtures.ts";
import { largePuzzle, multipleAnswers, uniqueAnswers, witnessIssue } from "./large-grids.ts";

const wasmPath = join(repoRoot, "target", "wasm32-unknown-unknown", "release", "puzzle_wasm.wasm");

let engine: WasmEngine;

beforeAll(async () => {
  if (!existsSync(wasmPath)) {
    throw new Error(`${wasmPath} is missing. Build it with "npm run build:wasm".`);
  }
  engine = await instantiateEngine(readFileSync(wasmPath));
});

/** Sends a request and checks that the reply follows the response contract. */
const call = (request: unknown): Response => decodeResponse(JSON.parse(engine.call(JSON.stringify(request))));

/** Solving and checking boards of up to 625 cells can take longer than the default timeout. */
const SLOW = 30_000;

describe("WebAssembly engine on large grids", () => {
  it("can read a separate 8 by 8 shape on every cell of a 25 by 25 grid", () => {
    const base = largeGrids.find(({ name }) => name === "Single cells with clues at the far corner")!;
    const cells = Array.from({ length: 64 }, (_, i) => [i % 8, Math.floor(i / 8)]);
    const shapes = Array.from({ length: 625 }, (_, i) => [i, { cells, transformations: "rotations" }]);
    const puzzle = decodePuzzle({ ...decodePuzzle(base.puzzle), shapes });
    expect(JSON.stringify(puzzle).length).toBeGreaterThan(256 * 1024);
    // The base requires every region to contain just one cell.
    expect(call({ op: "solve", puzzle }).status).toBe("none");
  }, SLOW);

  it.each(largeGrids.map((entry) => [entry.name, entry] as const))(
    "solves %s as expected, with genuine witnesses",
    (name, entry) => {
      const response = call({ op: "solve", puzzle: entry.puzzle });
      expect(response.status).toBe(entry.status);
      if (entry.status === "error") return;
      if (!("solutions" in response)) throw new Error(`Unexpected response ${JSON.stringify(response)}`);
      const puzzle = decodePuzzle(entry.puzzle);
      const found = response.solutions.map((answer) => JSON.stringify(answer));
      expect(new Set(found).size).toBe(found.length);
      for (const answer of response.solutions) {
        expect(witnessIssue(puzzle, answer)).toBeUndefined();
        expect(call({ op: "check", puzzle, answer })).toEqual({ status: "valid" });
      }
      const build = uniqueAnswers[name];
      if (build !== undefined) expect(response.solutions).toEqual([build(puzzle)]);
    },
    SLOW,
  );

  it.each(Object.entries(multipleAnswers))(
    "accepts both hand-built answers to %s",
    (name, build) => {
      const puzzle = largePuzzle(name);
      for (const answer of build(puzzle)) expect(call({ op: "check", puzzle, answer })).toEqual({ status: "valid" });
    },
    SLOW,
  );

  it("checks answers at the far corner of a 25 by 25 board", () => {
    const puzzle = largePuzzle("Tiles on twenty-five by twenty-five fixed at the far corner");
    const answer = uniqueAnswers["Tiles on twenty-five by twenty-five fixed at the far corner"]!(puzzle);
    expect(call({ op: "check", puzzle, answer })).toEqual({ status: "valid" });
    const background: Answer = { ...answer, tiles: answer.tiles!.map(([cell, value]) => [cell, cell === 624 ? "." : value]) };
    expect(call({ op: "check", puzzle, answer: background }).status).toBe("invalid");
    // A value beyond the last cell does not fit the board.
    const beyond: Answer = { ...answer, tiles: [...answer.tiles!, [625, "A"]] };
    expect(call({ op: "check", puzzle, answer: beyond }).status).toBe("error");
  });

  it("checks borders on the last row and column of a 25 by 25 board", () => {
    const puzzle = largePuzzle("Single cells with clues at the far corner");
    const answer = uniqueAnswers["Single cells with clues at the far corner"]!(puzzle);
    expect(call({ op: "check", puzzle, answer })).toEqual({ status: "valid" });
    const open: Answer = {
      ...answer,
      edges: answer.edges.map(([a, b, state]) => [a, b, a === 599 && b === 624 ? "open" : state]),
    };
    expect(call({ op: "check", puzzle, answer: open }).status).toBe("invalid");
  });

  it("reports a large search that runs out of budget as inconclusive", () => {
    const puzzle = largePuzzle("Blank twenty-five by twenty-five borders");
    expect(call({ op: "solve", puzzle, limit: 1 }).status).toBe("inconclusive");
  });
});
