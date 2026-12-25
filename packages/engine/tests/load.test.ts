import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { loadEngine, type Built, type Check, type Clash, type Fits, type Offers, type Possible, type Proof, type Sentences } from "../src/index.ts";

const at = (path: string) => new URL(path, import.meta.url);
const wasm = readFileSync(at("../dist/engine.wasm"));
const engine = await loadEngine(wasm);
const puzzle = (name: string) => readFileSync(at(`../../../crates/engine/puzzles/${name}.json`), "utf8");
const campers = puzzle("campers");
const long = { ms: 60_000 };

test("every call answers", () => {
  expect(engine.read(campers)).toEqual({ problems: [], notes: [] });
  const { areas, rules, parts } = engine.say(campers) as Sentences;
  expect(areas).toEqual({});
  expect(rules[0]).toBe("No tree has tent.");
  expect(parts[0]).toEqual(["No tree has tent."]);
  const { offers } = engine.offer(campers, {}, long) as Offers;
  expect(offers.find(({ use }) => use === "never touch")).toEqual({
    use: "never touch",
    with: { star: "tent", touch: "by side" },
    parts: [
      "Two cells with ", { blank: "star", text: "tent" }, " never touch ",
      { blank: "touch", text: "by side", choices: ["by side", "by side or corner"] }, ".",
    ],
  });
  expect(engine.offer("{}", {}, long)).toEqual(engine.read("{}"));
  expect(engine.say("{}")).toEqual(engine.read("{}"));
  const proof = engine.prove(campers, long) as Proof;
  expect(proof.verdict).toBe("one");
  expect(engine.check(campers, proof.answers[0]!, long)).toEqual({ verdict: "right" });
  expect(engine.check(campers, { tent: {} }, long)).toEqual({ verdict: "wrong" });
  expect(engine.compare(campers, { one: [0], other: [0] }, long)).toEqual({ verdict: "same", one: null, other: null });
  expect(engine.recognise(campers, { rule: 0 }, long)).toEqual({ verdict: "different" });
  expect(engine.recognise(campers, { rule: 1 }, long)).toMatchObject({ verdict: "same", offer: { use: "never touch" } });
  expect(engine.clash(campers, long)).toEqual({ verdict: "some" });
  // Letters outside of ASCII take more than one byte.
  expect(engine.check(campers, { "Zelt ⛺": {} }, long)).toEqual({
    problems: [{ text: "The answer speaks of 'Zelt ⛺', but there is no such layer." }],
  });
});

test("a rule is built from blocks", () => {
  const file = JSON.parse(campers) as { rules: unknown[] };
  const rule = file.rules.push({ must: ["not", null] }) - 1;
  const text = JSON.stringify(file);
  expect((engine.build(text, { rule }) as Built).blocks).toContainEqual({
    path: ["must"],
    is: "truth",
    help: expect.any(String),
    parts: ["it is not so that ", { path: ["must", 1], is: "truth", gap: "a condition" }],
  });
  const { fits, number } = engine.fill(text, { rule, path: ["must", 1] }) as Fits;
  expect(number).toBe(false);
  expect(fits).toContainEqual({
    with: ["value", "tent"], text: "___ has a tent", of: "thing", help: expect.any(String),
  });
  // A ready-made rule is taken apart.
  const apart = engine.build(campers, { rule: 0 }) as Built;
  expect(apart.rule).toMatchObject({ must: expect.any(Array) });
  expect(apart.blocks[0]).toMatchObject({ path: ["each"], help: expect.any(String) });
  expect(engine.build(campers, { rule: 99 })).toEqual({ problems: [{ text: expect.any(String) }] });
});

test("an unfinished answer tells what it can", () => {
  const { answers: [answer] } = engine.prove(campers, long) as Proof;
  const [cell] = Object.entries(answer!.tent!).find(([, has]) => has)!;
  const draft = { tent: { ...answer!.tent, [cell]: null } };
  const told = engine.check(campers, draft, long) as Check & { verdict: "open" };
  expect(told.verdict).toBe("open");
  expect(told.open.length).toBeGreaterThan(0);
  const { offers } = engine.offer(campers, { answer: draft }, long) as Offers;
  expect(offers.find(({ use }) => use === "never touch")!.fit).toMatchObject({ broken: 0, places: [] });
  expect(offers.some(({ fit }) => fit!.broken > 0)).toBe(true);
  // Without any time, there are the same rules, but nobody knows how they fit.
  const hurried = (engine.offer(campers, { answer: draft }, { ms: 0 }) as Offers).offers;
  expect(hurried).toEqual((engine.offer(campers, {}, long) as Offers).offers);
});

test("rules that can't hold together are named", () => {
  const file = JSON.parse(campers) as { rules: unknown[] };
  const count = file.rules.push({ must: ["not", ["some", "c", ["every", "cell"], ["value", "tent", "c"]]] });
  const told = engine.clash(JSON.stringify(file), long) as Clash & { verdict: "none" };
  expect(told).toMatchObject({ verdict: "none", least: true });
  expect(told.rules).toContainEqual({ rule: count - 1, places: [] });
  expect(told.rules.length).toBeGreaterThan(1);
});

/** Everything that a report knows is in the end, and it leaves nothing out without saying so. */
function isPartOf(known: Possible["layers"], end: Possible["layers"]): boolean {
  return Object.entries(end).every(([layer, places]) => Object.entries(places).every(([place, { can: all }]) => {
    const { can, open = [] } = known[layer]![place]!;
    return can.every((one) => all.includes(one)) && all.every((one) => can.includes(one) || open.includes(one));
  }));
}

test("what each place can hold is told while it is found out", () => {
  const { answers: [answer] } = engine.prove(campers, long) as Proof;
  const { verdict, layers } = engine.possible(campers, long) as Possible;
  expect(verdict).toBe("known");
  // With one answer, every place that isn't printed has what is in there.
  expect(Object.keys(layers)).toEqual(["tent"]);
  for (const [place, options] of Object.entries(layers.tent!)) expect(options).toEqual({ can: [answer!.tent![place]] });

  const file = JSON.parse(campers) as { rules: unknown[] };
  file.rules.pop();
  const text = JSON.stringify(file);
  const reports: Possible["layers"][] = [];
  const all = engine.possible(text, long, (soFar) => reports.push(soFar)) as Possible;
  expect(Object.values(all.layers.tent!).some(({ can }) => can.length > 1)).toBe(true);
  expect(reports.length).toBeGreaterThan(0);
  for (const report of reports) expect(isPartOf(report, all.layers)).toBe(true);
  expect(engine.possible("{}", long)).toEqual(engine.read("{}"));
});

test("the caller says when to stop, and hears why", () => {
  expect(engine.prove(campers, { ms: 0 })).toEqual({ verdict: "stopped", why: "time", answers: [] });
  expect(engine.check(campers, { tent: {} }, { ms: 0 })).toEqual({ verdict: "stopped", why: "time" });
  expect(engine.clash(campers, { ms: 0 })).toEqual({ verdict: "stopped", why: "time" });
  const { layers, ...told } = engine.possible(campers, { ms: 0 }) as Possible;
  expect(told).toEqual({ verdict: "stopped", why: "time" });
  expect(Object.values(layers.tent!).every(({ can, open }) => !can.length && open!.length === 2)).toBe(true);
  expect(engine.prove(campers, { ...long, megabytes: 1 })).toEqual({ verdict: "stopped", why: "memory", answers: [] });
});

test("nothing is left over after memory ran out", () => {
  // Every side needs a number that can have ninety thousand values.
  const product = ["product", "c", ["at", "s", "cell"], ["value", "x", "c"]];
  const huge = JSON.stringify({
    version: 1,
    grid: { kind: "square", wide: 10, high: 10 },
    layers: { x: { on: "cell", from: 0, to: 300 } },
    rules: [{ each: ["s", ["every", "inner side"]], must: ["!=", product, 7] }],
  });
  const all = { ms: Infinity, megabytes: Infinity };
  expect(engine.prove(huge, all)).toEqual({ verdict: "stopped", why: "memory", answers: [] });
  expect(engine.possible(huge, all)).toEqual({ verdict: "stopped", why: "memory", layers: {} });
  expect((engine.prove(campers, long) as Proof).verdict).toBe("one");
}, 120_000);

test("a mistake in the engine is told in words", async () => {
  const heard: string[] = [];
  const read = (from: number, size: number) => new TextDecoder().decode(new Uint8Array(exports.memory.buffer, from, size));
  const failed = (from: number, size: number) => {
    heard.push(read(from, size));
    throw new Error("failed");
  };
  const env = { stop: () => 0, told() {}, listens: () => 0, so_far() {}, out_of_memory() {}, failed };
  const { instance } = await WebAssembly.instantiate(wasm, { env });
  const exports = instance.exports as {
    memory: WebAssembly.Memory; room(size: number): number; read(at: number, size: number): void;
  };
  const place = exports.room(1);
  new Uint8Array(exports.memory.buffer)[place] = 0xff;
  expect(() => exports.read(place, 1)).toThrow("failed");
  expect(heard).toEqual([expect.stringContaining("text comes in as UTF-8")]);
});

test("the ordinary build says the same", () => {
  const args = ["run", "--quiet", "--release", "--locked", "-p", "logic-grids-trials", "--", "lines", "300"];
  const lines = execFileSync("cargo", args, { cwd: at("../../.."), encoding: "utf8", maxBuffer: 2 ** 28 });
  let count = 0;
  for (const line of lines.trim().split("\n")) {
    const { puzzle, said } = JSON.parse(line) as { puzzle: unknown; said: unknown };
    expect(engine.prove(JSON.stringify(puzzle), long), line).toEqual(said);
    count += 1;
  }
  expect(count).toBeGreaterThan(280);
}, 300_000);
