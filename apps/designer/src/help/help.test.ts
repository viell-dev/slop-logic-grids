import { describe, expect, it } from "vitest";
import { placeOf, type Paint } from "../document/design";
import { TOOLS } from "../ui/toolList";
import { play } from "./play";
import { HELP, type Row } from "./rows";

const N = "#22335c";
const T = "#2f9c95";

/** What every row leaves behind, cell by cell. The last frame shows this. */
const ENDS: Record<string, Record<string, Paint>> = {
  "Drag over cells to paint them.": { "0,1": N, "1,1": N, "2,1": N, "3,1": N, "3,2": N },
  "A click paints one cell or clears it.": {},
  "Backing up puts back what was underneath.": { "0,0": N, "1,0": N, "2,0": T },
  "The first cell decides: erase, repaint or paint.": { "0,1": N, "1,1": N, "2,1": N, "3,1": N, "0,2": N, "1,2": N, "2,2": N, "3,2": N },
  "The right button erases any colour.": { "1,1": N },
  "Cells outside the grid take paint too.": { "0,1,R": N, "1,1,L": N, "1,1,R": N, "2,1,L": N },
};

const rows = TOOLS.flatMap(({ id, name }) => HELP[id].map((row): [string, string, typeof id, Row] => [name, row.caption, id, row]));

describe.each(rows)("Help for %s: %s", (_, caption, tool, row) => {
  const { pictures, document } = play(tool, row);
  const left = Object.fromEntries([...document.marks("start")].map(([key, mark]) =>
    [placeOf(key).replace("g1/f:", ""), (mark.look as { paint: Paint }).paint]));

  it("leaves what the rule says", () => {
    expect(left).toEqual(tool === "fill" ? ENDS[caption] : {});
  });

  it("is short, says in words what happens, and ends where its last move ends", () => {
    expect(caption.split(/\s+/).length).toBeLessThanOrEqual(8);
    expect(row.says.length).toBeGreaterThan(40);
    expect(pictures.length).toBeGreaterThanOrEqual(2);
    expect(pictures.length).toBeLessThanOrEqual(4);
    expect(row.frames.at(-1)).toEqual({ move: row.moves.length - 1, point: row.moves.at(-1)!.way.length - 1 });
  });

  it("shows something new in every frame", () => {
    const seen = pictures.map((picture) => JSON.stringify(picture));
    expect(new Set(seen).size).toBe(seen.length);
  });
});

it("has an expected end for every row of Fill and no other", () => {
  expect(Object.keys(ENDS).sort()).toEqual(HELP.fill.map((row) => row.caption).sort());
});
