import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { decodeDigitPuzzle, MAX_DIGIT_GROUPS, type DigitPuzzle } from "../src/index.ts";
import { solveByCells } from "./enumerate-digits.ts";
import { linkedAnswers } from "./enumerate-shading.ts";
import { repoRoot } from "./fixtures.ts";

const script = join(repoRoot, "scripts", "rules.mjs");
const scratchRoot = join(repoRoot, "target", "proposal-cli");
let scratch = "";
let fileCount = 0;

interface Result {
  code: number | null;
  stdout: string;
  stderr: string;
}

// Run catalog cases in this process. Keep a separate process test for the working directory,
// output streams and exit codes so the large set of examples doesn't start dozens of Node VMs.
const { runRules }: { runRules: (args: string[]) => Result } = await import(pathToFileURL(script).href);

async function run(args: string[], cwd?: string): Promise<Result> {
  if (cwd === undefined) return runRules(args);
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script, ...args], {
      cwd,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => (stdout += chunk));
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => (stderr += chunk));
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, stdout, stderr }));
  });
}

/** Writes a scratch file and returns its path. Strings and buffers are written as they are. */
function file(content: unknown, name = "input.json"): string {
  fileCount += 1;
  const path = join(scratch, `${fileCount}-${name}`);
  const raw = typeof content === "string" || Buffer.isBuffer(content);
  const data = raw ? content : JSON.stringify(content, null, 2);
  writeFileSync(path, data);
  return path;
}

/** Expects a successful run whose standard output is only JSON, and returns it. */
function succeeded(result: Result): unknown {
  expect(result.stderr).toBe("");
  expect(result.code).toBe(0);
  expect(result.stdout.endsWith("\n")).toBe(true);
  return JSON.parse(result.stdout);
}

/** Expects a rejection with nothing on standard output, and returns the diagnostics. */
function rejected(result: Result, code = 1): string {
  expect(result.stdout).toBe("");
  expect(result.code).toBe(code);
  expect(result.stderr).toMatch(/^error: /);
  return result.stderr;
}

interface Plan {
  changes: unknown[];
  assumptions: string[];
}

interface Example {
  name: string;
  base: string;
  plan: Plan;
}

interface Catalog {
  kind: string;
  version: number;
  inputs: { maxFileBytes: number };
  plan: {
    limits: {
      minChanges: number;
      maxChanges: number;
      maxAssumptions: number;
      minAssumptionLength: number;
      maxAssumptionLength: number;
    };
  };
  operations: Array<{ op: string; arguments: Record<string, string> }>;
  bases: Record<string, unknown>;
  examples: Example[];
  rejected: Example[];
  cannot: string[];
}

interface Proposal {
  kind: string;
  version: number;
  base: unknown;
  changes: unknown[];
  assumptions: string[];
}

interface Review {
  summaries: string[];
  assumptions: string[];
  puzzle: unknown;
}

let catalog: Catalog;

beforeAll(async () => {
  mkdirSync(scratchRoot, { recursive: true });
  scratch = mkdtempSync(join(scratchRoot, "test-"));
  catalog = succeeded(await run(["catalog"])) as Catalog;
});

afterAll(() => {
  if (scratch !== "") rmSync(scratch, { recursive: true, force: true });
});

const baseOf = (name: string): unknown => {
  const base = catalog.bases[name];
  if (base === undefined) throw new Error(`No base ${name}`);
  return base;
};

async function propose(base: unknown, plan: unknown): Promise<Result> {
  return run(["propose", file(base, "puzzle.json"), file(plan, "plan.json")]);
}

const each = <T>(items: readonly T[], check: (item: T) => Promise<void>): Promise<unknown> =>
  Promise.all(items.map(check));

describe("rules command line", () => {
  it("prints help on standard output", async () => {
    const asks = [["--help"], ["-h"], ["help"], ["help", "review"], ["propose", "--help"]];
    await each(asks, async (args) => {
      const result = await run(args);
      expect(result.code).toBe(0);
      expect(result.stderr).toBe("");
      expect(result.stdout).toMatch(/^Usage/);
    });
    expect((await run(["review", "-h"])).stdout).toContain("stale");
  });

  it("rejects bad command lines with status 2", async () => {
    const puzzle = file(baseOf("even-picture"));
    const lines = [
      [],
      ["solve"],
      ["catalog", puzzle],
      ["propose", puzzle],
      ["propose", puzzle, puzzle, puzzle],
      ["propose", "--out", puzzle, puzzle],
      ["propose", "-", puzzle],
      ["help", "solve"],
    ];
    await each(lines, async (args) => {
      expect(rejected(await run(args), 2)).toContain("--help");
    });
  });

  it("describes every operation, with bases that are ordinary puzzles", () => {
    expect(catalog.kind).toBe("logic-grids-rule-catalog");
    expect(catalog.version).toBe(1);
    expect(catalog.operations.map(({ op }) => op).sort()).toEqual(
      ["addGroup", "samePositionInBoxes", "setRun", "shadeByDigit"].sort(),
    );
    const groupLimit = `at most ${MAX_DIGIT_GROUPS} custom groups`;
    expect(JSON.stringify(catalog.operations)).toContain(groupLimit);
    for (const base of Object.values(catalog.bases)) decodeDigitPuzzle(base);
    const used = [...catalog.examples, ...catalog.rejected].map((example) => example.base);
    expect(new Set(used)).toEqual(new Set(Object.keys(catalog.bases)));
    const opOf = (change: unknown): string => (change as { op: string }).op;
    const covered = new Set(catalog.examples.flatMap(({ plan }) => plan.changes.map(opOf)));
    expect(covered).toEqual(new Set(catalog.operations.map(({ op }) => op)));
    expect(catalog.cannot.length).toBeGreaterThan(0);
  });

  /** What each catalog example must do to its base, beyond being proposed and reviewed. */
  const outcomes: Record<string, (before: DigitPuzzle, after: DigitPuzzle) => void> = {
    shading: (before, after) => {
      expect(solveByCells(before)).toHaveLength(12);
      expect(after.version).toBe(13);
      expect(linkedAnswers(after)).toEqual(["1243431221343421"]);
      // Changing column D's clue to 3 by hand leaves no answer.
      if (after.version !== 13 || after.rules.shading === null) throw new Error("Expected shading");
      const shading = after.rules.shading;
      const columns = shading.columns.map((clue, index) => (index === 3 ? [3] : clue));
      const edited = { ...after, rules: { ...after.rules, shading: { ...shading, columns } } };
      expect(linkedAnswers(decodeDigitPuzzle(edited))).toEqual([]);
    },
    "same-position": (before, after) => {
      expect(solveByCells(before)).toHaveLength(5);
      expect(after.version).toBe(12);
      expect(after.version !== 11 && after.rules.groups).toHaveLength(4);
      expect(solveByCells(after)).toEqual(["1234432121433412"]);
    },
    "same-position-nine": (_, after) => {
      if (after.version === 11) throw new Error("Expected groups");
      expect(after.rules.groups).toHaveLength(9);
      expect(after.rules.groups[0]).toEqual([0, 3, 6, 27, 30, 33, 54, 57, 60]);
      expect(after.rules.groups[8]).toEqual([20, 23, 26, 47, 50, 53, 74, 77, 80]);
    },
    diagonal: (_, after) => {
      expect(after.version).toBe(12);
      expect(after.version !== 11 && after.rules.groups).toEqual([[0, 5, 10, 15]]);
    },
    "edit-free-shading": (_, after) => {
      if (after.version !== 13) throw new Error("Expected shading");
      expect(after.rules.shading).toEqual({
        rows: [null, null, null, null],
        columns: [null, [], null, null],
        digits: null,
      });
    },
  };

  it("has an outcome for every catalog example", () => {
    const names = catalog.examples.map(({ name }) => name);
    expect(new Set(names)).toEqual(new Set(Object.keys(outcomes)));
  });

  for (const name of Object.keys(outcomes)) {
    it(`proposes and reviews the ${name} example`, async () => {
      const example = catalog.examples.find((candidate) => candidate.name === name)!;
      const base = baseOf(example.base);
      const puzzlePath = file(base, "puzzle.json");
      const planPath = file(example.plan, "plan.json");
      const proposal = succeeded(await run(["propose", puzzlePath, planPath])) as Proposal;
      expect(proposal).toEqual({
        kind: "logic-grids-rule-proposal",
        version: 1,
        base,
        changes: example.plan.changes,
        assumptions: example.plan.assumptions,
      });
      const proposalPath = file(proposal, "proposal.json");
      const review = succeeded(await run(["review", puzzlePath, proposalPath])) as Review;
      expect(Object.keys(review)).toEqual(["summaries", "assumptions", "puzzle"]);
      expect(review.summaries).toHaveLength(example.plan.changes.length);
      for (const summary of review.summaries) expect(summary.trim()).not.toBe("");
      expect(review.assumptions).toEqual(example.plan.assumptions);
      const after = decodeDigitPuzzle(review.puzzle);
      const before = decodeDigitPuzzle(base);
      expect(after.title).toBe(before.title);
      expect(after.givens).toEqual(before.givens);
      outcomes[name]!(before, after);
    });
  }

  it("rejects each catalog counterexample without output", async () => {
    await each(catalog.rejected, async (example) => {
      rejected(await propose(baseOf(example.base), example.plan));
    });
  });

  it("enforces the catalog's plan bounds", async () => {
    const { limits } = catalog.plan;
    const nine = { ...(baseOf("blank-nine") as object), title: "Bounds" };
    const lines = [..."ABCDEFGHI"].flatMap((column, index) => [
      { op: "setRun", axis: "row", line: index + 1, runs: [1] },
      { op: "setRun", axis: "column", line: column, runs: [1] },
    ]);
    const partners = ["D4", "G7", "D7", "G4", "E5", "H8", "E8", "H5", "F6", "I9", "F9", "I6"];
    const pairs = partners.map((cell) => ({ op: "addGroup", cells: ["A1", cell] }));
    const last = { op: "addGroup", cells: ["B1", "E4"] };
    const changes = [{ op: "shadeByDigit", digits: [1] }, ...lines, ...pairs, last];
    expect(changes).toHaveLength(limits.maxChanges);
    const extra = { op: "addGroup", cells: ["B1", "H7"] };
    const longest = "🧩".repeat(limits.maxAssumptionLength);
    const notes = Array.from({ length: limits.maxAssumptions }, (_, index) => `Note ${index + 1}`);
    const tooMuch = [
      { changes: [...changes, extra], assumptions: [] },
      { changes: [extra], assumptions: [...notes, "One more"] },
      { changes: [extra], assumptions: [`${longest}x`] },
      { changes: [extra], assumptions: ["   "] },
    ];
    await Promise.all([
      propose(nine, { changes, assumptions: [longest, ...notes.slice(1)] }).then(succeeded),
      each(tooMuch, async (plan) => void rejected(await propose(nine, plan))),
    ]);
  });

  it("rejects a review against a puzzle that has changed since the proposal", async () => {
    const example = catalog.examples.find(({ name }) => name === "diagonal")!;
    const base = baseOf(example.base) as DigitPuzzle;
    const proposal = succeeded(await propose(base, example.plan));
    const proposalPath = file(proposal, "proposal.json");
    const changed = [
      { ...base, title: `${base.title}!` },
      { ...base, authorHints: ["Look at the corners."] },
      { ...base, givens: [...base.givens].reverse() },
    ];
    await each(changed, async (current) => {
      const stderr = rejected(await run(["review", file(current), proposalPath]));
      expect(stderr).toContain("Stale rule proposal");
    });
  });

  it("reads only ordinary named files of at most the catalog's size", async () => {
    const example = catalog.examples.find(({ name }) => name === "diagonal")!;
    const base = JSON.stringify(baseOf(example.base));
    const plan = file(example.plan, "plan.json");
    const limit = catalog.inputs.maxFileBytes;
    const padded = file(base + " ".repeat(limit - Buffer.byteLength(base)), "padded.json");
    const over = file(base + " ".repeat(limit + 1 - Buffer.byteLength(base)), "over.json");
    const marked = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(base)]);
    const bom = file(marked, "bom.json");
    const latin1 = file(Buffer.from(`{"title": "Caf\xe9"}`, "latin1"), "latin1.json");
    const failures: Array<[string, string]> = [
      [over, "256 KiB"],
      [join(scratch, "missing.json"), "does not exist"],
      [scratch, "not an ordinary file"],
      [latin1, "not UTF-8"],
    ];
    await Promise.all([
      each([padded, bom], async (path) => void succeeded(await run(["propose", path, plan]))),
      each(failures, async ([path, message]) => {
        expect(rejected(await run(["propose", path, plan]))).toContain(message);
      }),
    ]);
  });

  it("accepts only strict JSON and never quotes the input", async () => {
    const plan = file(catalog.examples[0]!.plan, "plan.json");
    const secret = "PRIVATE-TITLE-7f3a";
    const cases: Array<[string, RegExp]> = [
      [`{"title": "${secret}", }`, /not valid JSON/],
      [
        `{\n  "title": "${secret}",\n  "title": "Other"\n}`,
        /Repeated key "title" at line 3, column 3/,
      ],
      [`// ${secret}\n{}`, /not valid JSON/],
      [`export default { title: "${secret}" }`, /not valid JSON/],
      [`{"title": "${secret}"} []`, /not valid JSON/],
      [`${"[".repeat(100)}"${secret}"${"]".repeat(100)}`, /nesting/],
      [`{"title": "${secret}\u0001"}`, /not valid JSON/],
    ];
    await each(cases, async ([text, message]) => {
      const stderr = rejected(await run(["propose", file(text, "bad.json"), plan]));
      expect(stderr).toMatch(message);
      expect(stderr).not.toContain(secret);
    });
  });

  it("keeps diagnostics short and writes no files", { timeout: 15_000 }, async () => {
    const empty = mkdtempSync(join(scratch, "cwd-"));
    const base = { ...(baseOf("even-picture") as object), title: "x".repeat(200_000) };
    const example = catalog.examples[0]!;
    const [result] = await Promise.all([
      run(["propose", file(base, "long.json"), file(example.plan)], empty),
      run(["propose", file(baseOf(example.base)), file(example.plan)], empty).then(succeeded),
    ]);
    expect(rejected(result).length).toBeLessThan(2200);
    expect(readdirSync(empty)).toEqual([]);
  });
});
