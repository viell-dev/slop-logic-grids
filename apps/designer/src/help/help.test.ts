import { describe, expect, it } from "vitest";
import type { AreaMark, BorderLook, LineMark, Look, Mark, Paint } from "../document/design";
import { covers } from "../document/lines";
import { TOOLS } from "../ui/toolList";
import { play } from "./play";
import type { ToolId } from "../tools/toolbox";
import { HELP, type Row } from "./rows";
import type { Run } from "../geometry/cells";
import type { Gap } from "../geometry/gaps";
import { hexagon, rectangle } from "../document/newDesign";

const N = "#22335c";
const T = "#2f9c95";
const R = "#c8452f";

const K = "#1a2030";
const G = "#cdc7ba";

/** Teal and sand, as two colours store them. */
const TS = `${T}/#cdc7ba`;

/** What every row leaves behind, as the places of each colour, with what a text says, and `end:` before what is in End. The last frame shows this. */
const ENDS: Record<string, Record<string, string>> = {
  "Click takes the top mark, Alt the next.": { [G]: "line=f:0,1-f:1,1-f:2,1-f:3,1(bulb,none)", auto: "f:1,1=5" },
  "Dragging a mark moves it by whole cells.": { [G]: "line=f:1,1-f:2,1-f:2,2(bulb,none)", auto: "f:3,0=3" },
  "A drag from empty paper draws a box.": { auto: "f:2,1=1 f:2,2=2 f:3,1=3" },
  "Shift and a click add or take out.": { auto: "e:1,0,W=dot e:2,1,W=dot" },
  "Double-click edits a text, words and look.": { auto: "f:0,0=1", [R]: "f:1,1=12" },
  "Double-click takes a whole border.": { [N]: "e:1,1,N e:2,1,N e:3,1,W e:3,2,W", [R]: "e:3,2,N" },
  "Hold I and click to copy a look.": { [R]: "line=f:0,0-f:0,1-f:0,2 line=f:2,0-f:3,0-f:3,1" },
  "Arrows move what is selected, Delete removes it.": { [N]: "f:2,0" },
  "Ctrl and a drag make a copy.": { [G]: "line=f:0,2-f:0,1-f:0,0(bulb,none) line=f:2,2-f:2,1-f:2,0(bulb,none)" },
  "Ctrl+C copies, Ctrl+V pastes at the pointer.": { [G]: "line=f:0,0-f:1,0-f:1,1(bulb,none) line=f:2,1-f:3,1-f:3,2(bulb,none)" },
  "Page Up brings forward, Page Down sends back.": { [G]: "line=f:0,1-f:1,1-f:2,1-f:3,1(bulb,none)+1", [R]: "line=f:2,0-f:2,1-f:2,2", auto: "f:1,1=5" },
  "Side by side makes room for each mark.": { auto: "f:1,1=3(beside) f:1,1=arrow(beside)" },
  "Alt moves a mark off the grid.": { auto: "@1.75,1.2=dot" },
  "R turns symbols and two colours.": { auto: "f:1,1=arrow@90" },
  "A number can stand on two colours.": { [TS]: "f:0,0 f:1,0=3" },
  "Patterns run on from cell to cell.": { [`cross ${N}`]: "f:0,0 f:1,0", [`dots ${R}`]: "f:2,0 f:3,0", [`hatch ${T}`]: "f:0,1 f:1,1 f:2,1 f:3,1" },
  "The pipette takes a colour from the sheet.": { [TS]: "f:0,0", [N]: "f:2,0", [T]: "f:0,1 f:1,1 f:2,1" },
  "R turns two colours to the next split.": { [TS]: "f:0,0 f:1,0>2 f:2,0>4 f:3,0>6" },
  "On triangles two colours split to a side.": { [TS]: "f:0,1,R>5 f:1,1,L f:1,1,R>5 f:2,1,L f:2,1,R>5 f:3,1,L f:3,1,R>5" },
  "Click and type. The place keeps it.": { auto: "f:1,1=6" },
  "A click elsewhere moves the caret there.": { auto: "f:0,0=1 f:2,0=2" },
  "With Continue the caret moves on.": { auto: "f:0,1=1 f:1,1=2 f:2,1=3" },
  "Dragging out of the place sets the way.": { auto: "f:1,0=4 f:1,1=5" },
  "On squares a drag can go slantwise.": { auto: "f:0,0=1 f:1,1=2 f:2,2=3" },
  "Space skips a place. Enter starts a line.": { auto: "f:0,0=1 f:2,0=2 f:0,1=3" },
  "Start three slots out for three clues.": { auto: "g1.top/f:0;2=3 g1.top/f:0;1=1 g1.top/f:0;0=2" },
  "Begun at the grid, clues move out.": { auto: "g1.top/f:0;1=3 g1.top/f:0;0=1 g1.top/f:1;0=2" },
  "Space leaves a clue without its number.": { [T]: "g1.left/f:0;1= g1.left/f:0;0=3 g1.left/f:1;0=2" },
  "Near a corner or side, it lands there.": { auto: "v:1,1=3 e:2,0,W=2" },
  "Shift writes in a corner of the cell.": { auto: "f:1,0#0=a" },
  "Shift and the arrows reach every place.": { auto: "e:1,0,W=>" },
  "Typing replaces. The right button erases.": { auto: "f:0,0=8" },
  "Ctrl and a click add a second text.": { auto: "e:1,0,W=1 e:1,0,W~1=2" },
  "A double click edits a text.": { auto: "f:1,0=123" },
  "Longer text waits until Enter.": { auto: "f:0,0=12" },
  "A cut cell takes two totals.": { auto: "p:1,1,4-7=16 p:1,1,0-3=7", [K]: "r:1,1,0 r:1,1,4" },
  "Run on goes on over the next cells.": { auto: "f:0,0=Samson" },
  "Alt and a click place a free text.": { auto: "@1.1,2.45=Hi" },
  "On triangles a drag sets six ways.": { auto: "f:2,0,R=1 f:2,1,L=2 f:1,1,R=3" },
  "A click places a symbol. Another erases it.": {},
  "Drag to stamp every place you pass.": { [K]: "f:0,0=star f:1,0=star f:2,0=star f:3,0=star" },
  "The pointer aims arrows and chevrons.": { [K]: "e:1,0,W=chevron@90 e:2,0,W=chevron@270" },
  "R turns the next symbol one step.": { [K]: "f:0,0=arrow f:1,0=arrow@45" },
  "A black dot replaces a white one.": { [K]: "e:1,0,W=dot" },
  "Thermometer, wall, dot and sign share a side.": { [K]: "e:1,0,W e:1,0,W=dot e:1,0,W~1=chevron@90", [G]: "line=f:0,0-f:1,0-f:2,0(bulb,none)" },
  "Ctrl keeps a second dot beside the first.": { [K]: "e:1,0,W=dot e:1,0,W~1=dot(open)" },
  "The right button erases any symbol.": {},
  "Shift puts it in a cell's corner.": { [K]: "f:1,0#0=dot" },
  "Alt places a symbol off the grid.": { [K]: "@1.1,2.45=star" },
  "Drag over cells to paint them.": { [N]: "f:0,1 f:1,1 f:2,1 f:3,1 f:3,2" },
  "A click paints one cell or clears it.": {},
  "Backing up puts back what was underneath.": { [N]: "f:0,0 f:1,0", [T]: "f:2,0" },
  "The first cell decides: erase, repaint or paint.": { [N]: "f:0,1 f:0,2 f:1,1 f:1,2 f:2,1 f:2,2 f:3,1 f:3,2" },
  "The right button erases any colour.": { [N]: "f:1,1" },
  "Fill gives clues another colour too.": { [R]: "g1.top/f:0;1=3", auto: "g1.top/f:0;0=1" },
  "Own colour changes a colour everywhere, clues too.": { [R]: "f:0,0 f:0,1 f:1,1 f:2,1 g1.top/f:0;0=2 g1.top/f:1;0=1 g1.top/f:2;0=1", [N]: "f:2,0 g1.top/f:2;1=1" },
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
  "Drag through cells to draw a line.": { [N]: "line=f:0,1-f:1,1-f:2,1-f:3,0" },
  "Backing up takes the line back.": { [N]: "line=f:0,0-f:1,0-f:2,0" },
  "From an end it goes on, else branches.": { [N]: "line=f:0,1-f:1,1-f:2,1-f:3,1-f:4,1+f:1,1-f:1,2" },
  "Back where it began, the line closes.": { [N]: "line=f:1,0-f:2,0-f:2,1-f:1,1-f:1,0" },
  "Same look erases a line, another replaces it.": { [N]: "line=f:2,0-f:3,0 line=f:0,1-f:1,1-f:2,1", [T]: "line=f:2,1-f:3,1" },
  "Right button erases a line of any look.": {},
  "Ctrl draws a second line over the first.": { [N]: "line=f:0,0-f:1,0-f:2,0-f:3,0-f:3,1", [G]: "line=f:0,0-f:1,0-f:2,0-f:3,0(bulb,none)" },
  "A ring can cover two or three cells.": { [N]: "line=f:0,0-f:1,0-f:2,0-f:3,0-f:4,0(ring*2,arrow)" },
  "Near a corner, it runs along corners.": { [N]: "line=v:1,1-v:2,1-v:3,2" },
  "Shift mixes centres, corners and middles.": { [N]: "line=f:0,0-e:1,0,W-v:1,1-f:1,1" },
  "Alt part way goes straight from there.": { [N]: "line=f:0,0-f:1,0-f:2,1-f:3,2-f:3,1" },
  "Alt draws a line from grid to grid.": { [N]: "line=f:2,0-g2/f:1,0(none,arrow)" },
  "Alt draws one straight piece.": { [N]: "line=f:0,0-f:1,1-f:2,2 line=f:2,0-@3.6,0.8" },
  "Drag over cells, then type the total.": { [K]: "area=f:0,0+f:1,0+f:1,1 f:0,0#0=12 area=f:3,0+f:3,1+f:3,2 f:3,0#0=7" },
  "Tab takes the total to another corner.": { [K]: "v:1,1=3 area=f:1,1+f:2,1+f:2,2 f:2,1#2=14" },
  "A drag out of a cage grows it.": { [K]: "area=f:0,0+f:1,0+f:2,0+f:2,1" },
  "A first step inside takes cells away.": { [K]: "area=f:0,0" },
  "Another look takes the cells it covers.": { [K]: "area=f:1,0+f:1,1", [R]: "area=f:0,0+f:2,0" },
  "A region and a cage share cells.": { [K]: "area=f:1,0+f:1,1", [N]: "area=f:0,0+f:1,0+f:2,0" },
  "Round corners over two cells make a pill.": { [N]: "area=f:0,0+f:1,0" },
  "The right button takes cells from any area.": { [K]: "area=f:0,0+f:2,0", [N]: "area=f:0,1+f:2,1" },
  "A click erases the top mark.": { [T]: "f:1,1" },
  "A drag erases all that it passes.": { [T]: "f:0,2", [R]: "e:1,0,W e:1,2,W", [N]: "line=f:2,0-f:2,1" },
  "Backing up brings marks back.": { [T]: "f:2,0", auto: "f:2,0=7" },
  "Kinds that are switched off stay.": { auto: "f:1,0=3 f:2,0=7" },
  "A number takes up a ready-made tool.": { auto: "area=f:0,0+f:1,0+f:1,1 f:0,0#0=9" },
  "X goes to End. Draw the solution there.": { auto: "f:1,0=2 f:3,1=3", [N]: "end:f:0,0 end:f:1,0 end:f:2,0" },
  "Correct a clue in Start. End follows.": { auto: "f:1,0=3", [N]: "end:f:0,0 end:f:1,0 end:f:2,0" },
  "Drawn in Start? Move to End takes it.": { auto: "f:3,1=3", [N]: "end:line=f:0,0-f:1,0-f:2,0" },
  "Erasing in End leaves Start as it is.": { [G]: "f:1,0" },
  "Typing in End passes the given numbers.": { auto: "f:2,0=4", [T]: "end:f:0,0=3 end:f:1,0=1 end:f:3,0=2" },
  "Select the star. Tick Leave out of answer.": { auto: "end:f:0,0=3 end:f:1,0=1 end:f:2,0=2 end:f:3,0=★" },
  "Picture clues follows the colours of the cells.": { "#e07a1f": "f:0,0 f:0,1 f:1,1 f:2,0 f:2,1" },
  "Hold I and click to draw more alike.": { [R]: "line=f:0,0-f:1,0-f:2,0 line=f:1,1-f:2,1-f:3,1" },
  "Each drag is its own line.": { [N]: "line=f:0,0-f:1,0-f:2,0(none,arrow) line=f:2,0-f:2,1-f:3,1(none,arrow)" },
};
/** A colour, or a pattern by its name and colour, or two colours one after the other. */
const colourOf = (look: Look): string => {
  const paint: Paint = "paint" in look ? look.paint : "backingPaint" in look && look.backingPaint ? look.backingPaint : (look as BorderLook).ink;
  return typeof paint === "string" ? paint : "split" in paint ? paint.split.join("/") : `${paint.pattern} ${paint.ink}`;
};
/** Where two colours start, when not at the first corner. */
const fromOf = (mark: Mark): string => ("from" in mark && mark.from ? `>${mark.from}` : "");
/** A line by its stops, its branches after a plus, and its ends where it has any, with how many cells a ring covers. */
const lineName = ({ runs, over, look: { ends } }: LineMark): string => {
  const shapes = ends.map((end) => (over && covers(end) ? `${end}*${over}` : end));
  return `line=${runs.map((run) => run.map((stop) => stop.replace(/^g1\//, "")).join("-")).join("+")}${ends.some((end) => end !== "none") ? `(${shapes.join(",")})` : ""}`;
};
/** How far a mark is brought forward, or sent back, and how it shares its place where it says so. */
const order = (mark: Mark): string => `${mark.z ? (mark.z > 0 ? `+${mark.z}` : mark.z) : ""}${"share" in mark && mark.share ? `(${mark.share})` : ""}`;
const named = (key: string, mark: Mark): string => {
  if ("runs" in mark) return lineName(mark);
  if ("cells" in mark) return `area=${(mark as AreaMark).cells.map((cell) => cell.replace(/^g1\//, "")).join("+")}`;
  const place = "at" in mark && mark.at ? mark.at : key.replace(/^.*\|(g1\/)?/, "");
  if ("text" in mark) return `${place}=${mark.text}${fromOf(mark)}`;
  if (!("shape" in mark.look)) return `${place}${fromOf(mark)}`;
  const { shape, open } = mark.look;
  const turn = "turn" in mark && mark.turn ? `@${mark.turn}` : "";
  return `${place}=${typeof shape === "string" ? shape : JSON.stringify(shape)}${open ? "(open)" : ""}${turn}`;
};

const rows = [
  ...TOOLS.flatMap(({ id, name }) => HELP[id].map((row): [string, string, typeof id, Row] => [name, row.caption, id, row])),
  ...HELP.toolsets.map((row): [string, string, ToolId, Row] => ["Toolsets", row.caption, row.tool!, row]),
  ...HELP.drawings.map((row): [string, string, ToolId, Row] => ["Start and End", row.caption, row.tool!, row]),
];

describe.each(rows)("Help for %s: %s", (_, caption, tool, row) => {
  const { pictures, document } = play(tool, row);
  const left: Record<string, string[]> = {};
  for (const drawing of ["start", "end"] as const) {
    for (const [key, mark] of document.marks(drawing)) (left[colourOf(mark.look)] ??= []).push((drawing === "end" ? "end:" : "") + named(key, mark) + order(mark));
  }

  it("leaves what the rule says", () => {
    if (row.moves.some((move) => move.omit)) {
      expect(document.play.leftOut?.map((key) => (document.get("end", key) as { text: string }).text)).toEqual(["★"]);
      expect(pictures.at(-1)?.leftOut).toBe(true);
    }
    // Grid leaves the marks as they were, which its own test checks.
    if (tool === "grid") return;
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

/** The cells of the grid that each row of Grid leaves, as runs of the file: line, first and last. */
const SHAPES: Record<string, Run[]> = {
  "A click cuts a cell or restores it.": [[0, 0, 2], [1, 0, 2], [2, 0, 2]],
  "Drag over cells to cut them out.": [[0, 0, 4], [1, 4, 4], [2, 0, 4]],
  "Dragging from a cut cell brings cells back.": [[0, 0, 4], [1, 0, 2], [1, 4, 4], [2, 0, 4]],
  "Pull a grip out to add lines.": [[0, 0, 4], [1, 0, 4]],
  "Push a grip in to take lines away.": [[0, 0, 3], [1, 0, 3]],
  // A new bottom row under the old one, one cell narrower, so that the slanted sides beside it are longer.
  "On triangles each of six sides has one.": [[0, 3, 7], [1, 1, 7], [2, 0, 6], [3, 0, 4], [4, 0, 2]],
  "A grip between two lines opens a gap.": rectangle(4, 2),
  "Gaps open between lines in every direction.": hexagon(2),
  "Pull a + clues tab out for clues.": rectangle(4, 2),
  "Their own grip makes clues deeper or shallower.": rectangle(3, 3),
  "Triangles take clues in three directions.": hexagon(2),
  "Drag its name to move a grid.": rectangle(3, 2),
};

/** The clue blocks that each row of Grid leaves, with how many slots each line has. */
const CLUES: Record<string, Record<string, number>> = {
  "Pull a + clues tab out for clues.": { "Columns, top": 2 },
  "Triangles take clues in three directions.": { "Rows, left": 1, "/ strips, upper right": 1, "\\ strips, lower right": 1 },
};

/** The gaps that each row of Grid leaves. */
const GAPS: Record<string, Gap[]> = {
  "A grip between two lines opens a gap.": [{ axis: "y", before: 2, size: 0.5 }],
  "Gaps open between lines in every direction.": [{ axis: "s", before: 4, size: 0.5 }],
};

describe.each(HELP.grid.map((row) => [row.caption, row] as const))("Help for Grid: %s", (caption, row) => {
  it("leaves the grid in the shape the rule says, and moves no mark", () => {
    const { document, field } = play("grid", row);
    expect(document.fields.get(field.id)!.grid.cells).toEqual(SHAPES[caption]);
    expect(document.fields.get(field.id)!.grid.gaps).toEqual(GAPS[caption] ?? []);
    const { blocks } = document.fields.get(field.id)!;
    expect(Object.fromEntries(blocks.map(({ block }) => [block!.name, block!.depth]))).toEqual(CLUES[caption] ?? {});
    expect([...document.marks("start").keys()].sort()).toEqual(Object.keys(row.before ?? {}).map((key) => key.replace("|", "|g1/")).sort());
  });
});

it("moves the second grid in the row about names, and leaves the first where it was", () => {
  const { document } = play("grid", HELP.grid.find(({ second }) => second)!);
  expect(["g1", "g2"].map((id) => document.fields.get(id)!.at)).toEqual([[0, 0], [1.5, 3]]);
});

it("has an expected end for every row of a tool that draws and no other", () => {
  expect(Object.keys(ENDS).sort()).toEqual([...HELP.select, ...HELP.text, ...HELP.symbol, ...HELP.fill, ...HELP.border, ...HELP.line, ...HELP.area, ...HELP.eraser, ...HELP.toolsets, ...HELP.drawings].map((row) => row.caption).sort());
});
