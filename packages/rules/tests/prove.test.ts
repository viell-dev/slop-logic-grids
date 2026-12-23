import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { check, judge, prove, readPuzzle, view, type PuzzleFile, type RuleFile } from "../src/index.ts";
import { solver } from "./solver.ts";

const load = (name: string) => JSON.parse(readFileSync(new URL(`../puzzles/${name}.json`, import.meta.url), "utf8")) as PuzzleFile;
function verdict(file: PuzzleFile, ms = 20_000) {
  const { puzzle, problems } = readPuzzle(file);
  expect(problems).toEqual([]);
  return { puzzle: puzzle!, ...prove(puzzle!, solver, { ms }) };
}
const without = (file: PuzzleFile, k: number): PuzzleFile => ({ ...file, rules: file.rules.filter((_, i) => i !== k) });
const withRule = (file: PuzzleFile, rule: RuleFile): PuzzleFile => ({ ...file, rules: [...file.rules, rule] });

/** Checked by hand against the rules of each puzzle. The wrong sign of the campers is the one of the first column. */
const ANSWERS: Record<string, string> = {
  "dots-and-shade": "1 2 3 - 2 - 1 3 - 3 2 1 3 1 - 2",
  rosettes: "4 6 2 5 2 4 1 3 5 1 5 3 6 4 2 6",
  campers: ["#..#.", ".....", ".....", "#...#", "..#.."].join("").replaceAll("#", "true ").replaceAll(".", "false ").trim(),
};

describe.each(Object.keys(ANSWERS))("The puzzle '%s'", (name) => {
  const file = load(name);
  it("has exactly one answer", () => {
    const { puzzle, answers, found } = verdict(file);
    expect(answers).toBe("one");
    expect(found.map((answer) => view(puzzle, answer))).toEqual([ANSWERS[name]]);
    expect(check(puzzle, found[0]!)).toEqual([]);
  });
  it("has none when a rule contradicts the others", () => {
    const { answers, found } = verdict(withRule(file, { must: ["=", 1, 2] }));
    expect([answers, found]).toEqual(["none", []]);
  });
  it("has more without its last rule, and two of them are shown", () => {
    const { puzzle, answers, found } = verdict(without(file, file.rules.length - 1));
    expect(answers).toBe("more");
    expect(new Set(found.map((answer) => view(puzzle, answer))).size).toBe(2);
  });
  it("is not judged when the time is up", () => {
    const { answers, found, stopped } = verdict(file, 0);
    expect([answers, found, stopped]).toEqual(["unknown", [], "time"]);
  });
});

describe("A rule that the solver cannot be asked about", () => {
  it("leaves the verdict open and is named", () => {
    const file = load("dots-and-shade");
    const { answers, found, stopped } = verdict(withRule(file, { must: ["not", ["connected", "c", ["every", "cell"], ["has", "digit", "c"]]] }));
    expect([answers, found]).toEqual(["unknown", []]);
    expect(stopped).toMatchObject({ rule: file.rules.length, text: expect.stringContaining("hang together") as string });
  });
});

describe("Hidden choices", () => {
  const file = load("campers");
  it("do not make two answers out of one", () => {
    // Two tents beside two trees can belong to them in two ways, and the player sees one picture.
    const ring: PuzzleFile = {
      ...file, grid: { kind: "square", wide: 2, high: 2 }, marks: { tree: { on: "cell", at: ["f:0,0", "f:1,1"] } }, sets: { sign: [] },
      rules: file.rules.filter(({ text }) => text !== "Tents do not touch each other, not even at a corner." && text !== "Exactly one sign is wrong."),
    };
    expect(verdict(ring).answers).toBe("one");
  });
  it("are found for an answer that a person made", () => {
    const { puzzle, found } = verdict(file);
    const tents = found[0]!.get("tent")!;
    const made = (list: typeof tents) => new Map([["tent", list]]);
    expect(judge(puzzle, made(tents), solver, { ms: 20_000 })).toBe("right");
    expect(judge(puzzle, made(tents.map((on, i) => (i === 7 ? !on : on))), solver, { ms: 20_000 })).toBe("wrong");
    expect(judge(puzzle, made(tents), solver, { ms: 0 })).toBe("unknown");
  });
  it("are the same for all rules", () => {
    const { puzzle, found } = verdict(file);
    const swapped = new Map(found[0]!);
    swapped.set("path", found[0]!.get("path")!.map((on) => !on));
    expect(check(puzzle, swapped).length).toBeGreaterThan(0);
  });
});

describe("A broken answer", () => {
  const { puzzle, found: [answer] } = verdict(load("dots-and-shade"));
  const changed = (index: number, value: number | null) => new Map([["digit", answer!.get("digit")!.map((old, i) => (i === index ? value : old))]]);
  it("names the rules it breaks, and where", () => {
    const broken = check(puzzle, changed(0, 3));
    expect(broken.map(({ rule }) => rule)).toEqual([1, 3]);
    expect(broken[0]!.places.map(({ name }) => name)).toEqual(["row 1", "column 1"]);
  });
  it("cannot change what is printed, or hold a value that does not exist", () => {
    expect(check(puzzle, changed(1, 1))[0]).toMatchObject({ layer: "digit", places: [{ name: "f:1,0" }] });
    expect(check(puzzle, changed(0, 9))[0]).toMatchObject({ layer: "digit", places: [{ name: "f:0,0" }] });
    expect(check(puzzle, new Map())[0]).toMatchObject({ layer: "digit" });
  });
});
