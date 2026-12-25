import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type { Possible, Proof } from "../src/index.ts";

const read = (path: string) => readFileSync(new URL(`../../../crates/${path}.json`, import.meta.url), "utf8");
/** Fourteen cells and thirteen numbers. That takes far longer than any of these tests waits, but little memory. */
const slow = JSON.stringify({
  version: 1,
  grid: { kind: "square", wide: 14, high: 1 },
  layers: { x: { on: "cell", from: 1, to: 13 } },
  rules: [{
    each: ["a", ["every", "cell"]],
    must: ["all", "b", ["after", "a", ["every", "cell"]], ["!=", ["value", "x", "a"], ["value", "x", "b"]]],
  }],
});

/** Twelve numbers in every row and column. Every cell can hold all of them, and that takes hundreds of milliseconds. */
const wide = JSON.stringify({
  version: 1,
  grid: { kind: "square", wide: 12, high: 12 },
  layers: { x: { on: "cell", from: 1, to: 12 } },
  rules: ["row", "column"].map((line) => ({ use: "no repeats", with: { digit: "x", group: ["lines", line] } })),
});

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.waitForFunction(() => "engine" in window);
});

for (const name of ["campers", "dots-and-shade", "rosettes"]) {
  test(`proves '${name}'`, async ({ page }) => {
    const proof = await page.evaluate((file) => window.engine.prove(file, { ms: 20_000 }), read(`engine/puzzles/${name}`));
    expect((proof as Proof).verdict).toBe("one");
  });
}

test("says the rules in plain words", async ({ page }) => {
  const said = await page.evaluate((file) => window.engine.say(file), read("engine/puzzles/campers"));
  expect(said).toMatchObject({ areas: {}, rules: expect.arrayContaining(["No tree has tent."]) });
});

test("compares two rules", async ({ page }) => {
  const told = await page.evaluate(
    (file) => window.engine.compare(file, { one: [0], other: [0, 1] }, { ms: 20_000 }),
    read("engine/puzzles/campers"),
  );
  // Whoever obeys both of them also obeys the first.
  expect(told).toMatchObject({ verdict: "different", one: { tent: {} }, other: null });
});

test("the page keeps working during a proof", async ({ page }) => {
  const { proof, longest } = await page.evaluate(async (file) => {
    let last = performance.now();
    let longest = 0;
    const timer = setInterval(() => {
      longest = Math.max(longest, performance.now() - last);
      last = performance.now();
    }, 10);
    const proof = await window.engine.prove(file, { ms: 1000 });
    clearInterval(timer);
    return { proof, longest };
  }, slow);
  expect(proof).toEqual({ verdict: "stopped", why: "time", answers: [] });
  expect(longest).toBeLessThan(500);
});

test("a page hears what is known while the engine works", async ({ page }) => {
  const { told, reports, early } = await page.evaluate(async (file) => {
    const reports: { at: number; layers: Possible["layers"] }[] = [];
    const told = (await window.engine.possible(file, { ms: 60_000 }, (layers) => reports.push({ at: performance.now(), layers }))) as Possible;
    return { told, reports, early: performance.now() - reports[0]!.at };
  }, wide);
  const count = (layers: Possible["layers"]) => Object.values(layers.x!).reduce((sum, { can }) => sum + can.length, 0);
  expect(told.verdict).toBe("known");
  expect(count(told.layers)).toBe(12 ** 3);
  // The first came well before the end, and each knew more than the one before it.
  expect(early).toBeGreaterThan(100);
  const known = reports.map(({ layers }) => count(layers));
  expect(known.length).toBeGreaterThan(1);
  expect(known).toEqual([...new Set(known)].sort((a, b) => a - b));
});

test("a signal ends a proof at once, and the next call works", async ({ page }) => {
  const files = { slow, campers: read("engine/puzzles/campers") };
  const { ended, after, proof } = await page.evaluate(async ({ slow, campers }) => {
    const limit = { ms: 60_000 };
    const controller = new AbortController();
    const start = performance.now();
    const running = window.engine.prove(slow, limit, controller.signal).catch((error: Error) => error.name);
    const queued = window.engine.prove(slow, limit, controller.signal).catch((error: Error) => error.name);
    const next = window.engine.prove(campers, limit);
    setTimeout(() => controller.abort(), 300);
    const ended = [await running, await queued];
    const after = performance.now() - start;
    return { ended, after, proof: await next };
  }, files);
  expect(ended).toEqual(["AbortError", "AbortError"]);
  expect(after).toBeLessThan(2500);
  expect((proof as Proof).verdict).toBe("one");
});

test("calls still work after one failed or the engine was closed", async ({ page }) => {
  const told = await page.evaluate(async (file) => {
    const name = (error: Error) => error.name;
    const failed = await window.engine.prove("{}", undefined as unknown as { ms: number }).catch(name);
    const read = await window.engine.read(file);
    const running = window.engine.prove(file, { ms: 60_000 }).catch(name);
    setTimeout(() => window.engine.close(), 300);
    const closed = await running;
    return { failed, read, closed, again: await window.engine.read(file) };
  }, slow);
  const fine = { problems: [], notes: [] };
  expect(told).toEqual({ failed: "TypeError", read: fine, closed: "AbortError", again: fine });
});
