import { describe, expect, it } from "vitest";
import type { BorderLook, Look, Mark, Paint } from "../document/design";
import { TOOLS } from "../ui/toolList";
import { play } from "./play";
import { HELP, type Row } from "./rows";

const N = "#22335c";
const T = "#2f9c95";

const K = "#1a2030";

/** What every row leaves behind, as the places of each colour, with what a text says. The last frame shows this. */
const ENDS: Record<string, Record<string, string>> = {
  "Click a place and type. Enter ends it.": { auto: "f:1,1=6" },
  "A click elsewhere only ends the typing.": { auto: "f:0,0=1" },
  "With Continue the caret moves on.": { auto: "f:0,1=1 f:1,1=2 f:2,1=3" },
  "Dragging out of the place sets the way.": { auto: "f:1,0=4 f:1,1=5" },
  "Space skips a place. Enter starts a line.": { auto: "f:0,0=1 f:2,0=2 f:0,1=3" },
  "Near a corner or side, it lands there.": { auto: "v:1,1=3 e:2,0,W=2" },
  "Shift lands on the spots of a cell.": { auto: "f:1,0#0=a" },
  "Shift and the arrows reach every place.": { auto: "e:1,0,W=>" },
  "Typing replaces. The right button erases.": { auto: "f:0,0=8" },
  "Ctrl and a click add a second text.": { auto: "e:1,0,W=1 e:1,0,W~1=2" },
  "A double click edits a text.": { auto: "f:1,0=123" },
  "Longer text waits until Enter.": { auto: "f:0,0=12" },
  "A cut cell takes two totals.": { auto: "p:1,1,4-7=16 p:1,1,0-3=7", [K]: "r:1,1,0 r:1,1,4" },
  "Alt and a click place a free text.": { auto: "@1.1,2.45=Hi" },
  "On triangles a drag sets six ways.": { auto: "f:2,0,R=1 f:2,1,L=2 f:1,1,R=3" },
  "A click places a symbol. Another erases it.": {},
  "Drag to stamp every place you pass.": { [K]: "f:0,0=star f:1,0=star f:2,0=star f:3,0=star" },
  "The pointer aims arrows and chevrons.": { [K]: "e:1,0,W=chevron@90 e:2,0,W=chevron@270" },
  "R turns the next symbol one step.": { [K]: "f:0,0=arrow f:1,0=arrow@45" },
  "A black dot replaces a white one.": { [K]: "e:1,0,W=dot" },
  "A wall, dot and sign share a side.": { [K]: "e:1,0,W e:1,0,W=dot e:1,0,W~1=chevron@90" },
  "Ctrl keeps a second dot beside the first.": { [K]: "e:1,0,W=dot e:1,0,W~1=dot(open)" },
  "The right button erases any symbol.": {},
  "With Shift a symbol lands on a spot.": { [K]: "f:1,0#0=dot" },
  "Alt places a symbol off the grid.": { [K]: "@1.1,2.45=star" },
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
  "Shift stops at the middle of a side.": { [N]: "h:1,2,N,0 e:1,1,W h:1,1,N,0", [K]: "r:1,1,1 r:1,1,5" },
};
const colourOf = (look: Look): Paint => ("paint" in look ? look.paint : (look as BorderLook).ink);
const named = (key: string, mark: Mark): string => {
  const place = "at" in mark && mark.at ? mark.at : key.replace(/^.*\|g1\//, "");
  if ("text" in mark) return `${place}=${mark.text}`;
  if (!("shape" in mark.look)) return place;
  const { shape, open } = mark.look;
  const turn = "turn" in mark && mark.turn ? `@${mark.turn}` : "";
  return `${place}=${typeof shape === "string" ? shape : JSON.stringify(shape)}${open ? "(open)" : ""}${turn}`;
};

const rows = TOOLS.flatMap(({ id, name }) => HELP[id].map((row): [string, string, typeof id, Row] => [name, row.caption, id, row]));

describe.each(rows)("Help for %s: %s", (_, caption, tool, row) => {
  const { pictures, document } = play(tool, row);
  const left: Record<string, string[]> = {};
  for (const [key, mark] of document.marks("start")) (left[colourOf(mark.look) as string] ??= []).push(named(key, mark));

  it("leaves what the rule says", () => {
    const wanted = Object.entries(tool === "hand" ? {} : ENDS[caption]!).map(([colour, places]) => [colour, places.split(" ").sort()]);
    expect(Object.fromEntries(Object.entries(left).map(([colour, places]) => [colour, places.sort()]))).toEqual(Object.fromEntries(wanted));
  });

  it("is short, says in words what happens, and ends where its last move ends", () => {
    expect(caption.split(/\s+/).length).toBeLessThanOrEqual(8);
    expect(row.says.length).toBeGreaterThan(40);
    expect(pictures.length).toBeGreaterThanOrEqual(2);
    expect(pictures.length).toBeLessThanOrEqual(4);
    const last = row.moves.at(-1)!;
    const end = last.typed?.length ? { key: last.typed.length - 1 } : { point: last.way.length - 1 };
    expect(row.frames.at(-1)).toEqual({ move: row.moves.length - 1, ...end });
  });

  it("shows every move, so that no press or key is hidden between two frames", () => {
    const shown = new Set(row.frames.flatMap((frame) => (typeof frame === "object" ? [frame.move] : [])));
    expect(row.moves.map((_, index) => shown.has(index))).not.toContain(false);
  });

  it("shows something new in every frame", () => {
    const seen = pictures.map((picture) => JSON.stringify(picture));
    expect(new Set(seen).size).toBe(seen.length);
  });
});

it("has an expected end for every row of a tool that draws and no other", () => {
  expect(Object.keys(ENDS).sort()).toEqual([...HELP.text, ...HELP.symbol, ...HELP.fill, ...HELP.border].map((row) => row.caption).sort());
});
