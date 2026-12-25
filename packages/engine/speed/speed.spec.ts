import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { expect, test } from "@playwright/test";
import type { Possible, Proof } from "../src/index.ts";

const LIMIT = 10_000;

/** The speed list, as `trials list` prints it. */
async function* list() {
  for await (const line of createInterface({ input: createReadStream(process.env.LIST ?? "") })) {
    const one = JSON.parse(line) as { name: string; puzzle: unknown; said: Proof };
    if (one.name.startsWith("speed/")) yield one;
  }
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.waitForFunction(() => "engine" in window);
});

/** The clock runs on the page: from the text of a file to the verdict, with the way to the worker and back. */
test("how many answers there are", async ({ page }, { project }) => {
  const times: number[] = [];
  const slow: string[] = [];
  for await (const { name, puzzle, said } of list()) {
    const { proof, ms } = await page.evaluate(async ({ file, ms }) => {
      const start = performance.now();
      const proof = (await window.engine.prove(file, { ms })) as Proof;
      return { proof, ms: performance.now() - start };
    }, { file: JSON.stringify(puzzle), ms: LIMIT });
    times.push(ms);
    if (proof.verdict === "stopped") slow.push(name);
    else expect(proof, name).toEqual(said);
    console.log(`${project.name} ${name}: ${proof.verdict} ${Math.round(ms)} ms`);
  }
  expect(times.length).toBeGreaterThan(0);
  times.sort((a, b) => a - b);
  const [half, most] = [0.5, 0.95].map((part) => Math.round(times[Math.ceil(times.length * part) - 1]!));
  console.log(`${project.name}: ${times.length - slow.length} of ${times.length} have a verdict. Half take up to ${half} ms, and 95% up to ${most} ms.`);
  if (slow.length) console.log(`${project.name} without a verdict: ${slow.join(", ")}`);
});

/** The same for what stands where in some answer, for those that have several. */
test("what each place can hold", async ({ page }, { project }) => {
  let count = 0;
  const slow: string[] = [];
  for await (const { name, puzzle, said } of list()) {
    if (said.verdict !== "more") continue;
    const { told, ms, first } = await page.evaluate(async ({ file, ms }) => {
      const start = performance.now();
      let first: number | undefined;
      const hear = () => { first ??= performance.now() - start; };
      const told = (await window.engine.possible(file, { ms }, hear)) as Possible;
      return { told, ms: performance.now() - start, first };
    }, { file: JSON.stringify(puzzle), ms: LIMIT });
    const places = Object.values(told.layers).flatMap((layer) => Object.values(layer));
    const done = places.filter(({ open }) => !open).length;
    count += 1;
    if (told.verdict !== "known") slow.push(name);
    const soon = first === undefined ? "nothing" : `something after ${Math.round(first)} ms`;
    console.log(`${project.name} ${name}: ${told.verdict} ${Math.round(ms)} ms, ${done} of ${places.length} places, ${soon}`);
  }
  expect(count).toBeGreaterThan(0);
  console.log(`${project.name}: everything is known for ${count - slow.length} of ${count}.`);
  if (slow.length) console.log(`${project.name} without that: ${slow.join(", ")}`);
});
