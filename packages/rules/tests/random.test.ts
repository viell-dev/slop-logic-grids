import { describe, expect, it } from "vitest";
import { compare } from "./tryEverything.ts";

/** More of them with `PUZZLES=100000 npx vitest run random`. */
const PUZZLES = Number(process.env.PUZZLES ?? 300);
const FIRST = Number(process.env.FIRST ?? 1);

describe("Random rules on tiny boards", () => {
  it("get the verdict that trying every answer gives", { timeout: 0 }, () => {
    const outcomes: Record<string, number> = {};
    const wrong: string[] = [];
    for (let seed = FIRST; seed < FIRST + PUZZLES; seed += 1) {
      try {
        const outcome = compare(seed);
        outcomes[outcome] = (outcomes[outcome] ?? 0) + 1;
      } catch (error) {
        wrong.push(`${seed}: ${(error as Error).message.slice(0, 300)}`);
      }
    }
    console.log(outcomes);
    expect(wrong.slice(0, 10)).toEqual([]);
    for (const outcome of ["none", "one", "more"]) expect(outcomes[outcome], outcome).toBeGreaterThan(0);
  });
});
