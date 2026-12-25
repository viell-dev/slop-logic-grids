import { describe, expect, it } from "vitest";
import { withEngine } from "../testing/engine";
import { KINDS, SORTS, randomDrawing, type Drawing } from "../testing/random/drawing";
import { judge } from "../testing/random/judge";

/** So many drawings with each sort of mark on each kind of grid, and the number that they begin with. */
const EACH = Number(process.env.DRAWINGS ?? 5);
const FROM = Number(process.env.DRAWINGS_FROM ?? 0);

function judged(drawing: Drawing): ReturnType<typeof judge> {
  try {
    return judge(drawing);
  } catch (error) {
    return { wrong: String(error) };
  }
}

describe.runIf(withEngine).each(KINDS)("random drawings on %ss", (kind) => {
  it.each(SORTS.filter(({ only }) => !only || only === kind))("have the answers that trying gives, with $sort", ({ sort }) => {
    const wrong: string[] = [];
    const count = { none: 0, one: 0, more: 0, untold: 0 };
    for (let seed = FROM; seed < FROM + EACH; seed++) {
      const drawing = randomDrawing(seed, sort, kind);
      const said = judged(drawing);
      count[said.untold ? "untold" : (["none", "one", "more"] as const)[drawing.solutions.length]!]++;
      if (said.wrong) wrong.push(`${seed}: ${said.wrong} ${JSON.stringify(drawing.told)}`);
    }
    if (process.env.DRAWINGS) console.log(JSON.stringify({ kind, sort, ...count, wrong }));
    expect(wrong.slice(0, 3)).toEqual([]);
  }, 0);
});
