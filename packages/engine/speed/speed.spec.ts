import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { expect, test } from "@playwright/test";
import type { Proof } from "../src/index.ts";

const LIMIT = 10_000;

/** The clock runs on the page: from the text of a file to the verdict, with the way to the worker and back. */
test("the speed list", async ({ page }, { project }) => {
  await page.goto("/");
  await page.waitForFunction(() => "engine" in window);
  const times: number[] = [];
  const slow: string[] = [];
  for await (const line of createInterface({ input: createReadStream(process.env.LIST ?? "") })) {
    const { name, puzzle, said } = JSON.parse(line) as { name: string; puzzle: unknown; said: Proof };
    if (!name.startsWith("speed/")) continue;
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
