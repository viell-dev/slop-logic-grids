import { describe, expect, it } from "vitest";
import type { BorderLook, Look, Paint } from "../document/design";
import { TOOLS } from "../ui/toolList";
import { play } from "./play";
import { HELP, type Row } from "./rows";

const N = "#22335c";
const T = "#2f9c95";

const K = "#1a2030";

/** What every row leaves behind, as the places of each colour. The last frame shows this. */
const ENDS: Record<string, Record<string, string>> = {
  "Drag over cells to paint them.": { [N]: "f:0,1 f:1,1 f:2,1 f:3,1 f:3,2" },
  "A click paints one cell or clears it.": {},
  "Backing up puts back what was underneath.": { [N]: "f:0,0 f:1,0", [T]: "f:2,0" },
  "The first cell decides: erase, repaint or paint.": { [N]: "f:0,1 f:0,2 f:1,1 f:1,2 f:2,1 f:2,2 f:3,1 f:3,2" },
  "The right button erases any colour.": { [N]: "f:1,1" },
  "Cells outside the grid take paint too.": { [N]: "f:0,1,R f:1,1,L f:1,1,R f:2,1,L" },
  "A cut cell is painted piece by piece.": { [T]: "f:1,1", [K]: "r:1,1,0 r:1,1,4" },
  "Shift paints the part at one side.": { [T]: "p:1,0,L,4-5 p:0,1,R,2-3" },
  "Trace along sides, from corner to corner.": { [N]: "e:1,1,N e:2,1,N e:3,1,W" },
  "Backing up takes sides back.": { [N]: "e:1,1,N e:2,1,N", [T]: "e:3,1,N" },
  "Same look erases. Another look replaces.": { [N]: "e:0,2,N e:1,2,N e:2,2,N e:3,1,N", [T]: "e:3,2,N" },
  "Right button erases a border of any look.": { [N]: "e:1,0,W" },
  "Shift cuts through the centre of a cell.": { [N]: "r:1,1,0 r:1,1,4" },
  "Cuts stop at corners, centres and middles.": { [N]: "r:1,0,L,0 r:1,0,L,3 r:1,0,L,4" },
};
const colourOf = (look: Look): Paint => ("paint" in look ? look.paint : (look as BorderLook).ink);

const rows = TOOLS.flatMap(({ id, name }) => HELP[id].map((row): [string, string, typeof id, Row] => [name, row.caption, id, row]));

describe.each(rows)("Help for %s: %s", (_, caption, tool, row) => {
  const { pictures, document } = play(tool, row);
  const left: Record<string, string[]> = {};
  for (const [key, mark] of document.marks("start")) (left[colourOf(mark.look) as string] ??= []).push(key.replace(/^.*\|g1\//, ""));

  it("leaves what the rule says", () => {
    const wanted = Object.entries(tool === "hand" ? {} : ENDS[caption]!).map(([colour, places]) => [colour, places.split(" ").sort()]);
    expect(Object.fromEntries(Object.entries(left).map(([colour, places]) => [colour, places.sort()]))).toEqual(Object.fromEntries(wanted));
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

it("has an expected end for every row of a tool that draws and no other", () => {
  expect(Object.keys(ENDS).sort()).toEqual([...HELP.fill, ...HELP.border].map((row) => row.caption).sort());
});
