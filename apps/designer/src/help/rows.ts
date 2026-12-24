/**
 * What help shows, as data: a small grid, the way of the hand, what is held, and a caption. The frames are drawn by
 * running the tool along that way, so a row can never show something the tool no longer does.
 */
import type { AreaMark, BorderLook, Ink, Key, LineLook, LineMark, Look, Paint, SymbolLook, TextMark } from "../document/design";
import type { Drawing } from "../document/document";
import type { NewClues, Size } from "../document/newDesign";
import type { Point } from "../geometry/names";
import type { AreaSettings } from "../tools/area";
import type { Erases } from "../tools/eraser";
import type { FillSettings } from "../tools/fill";
import type { LineSettings } from "../tools/line";
import { symbolLook, type SymbolSettings } from "../tools/symbol";
import type { TextSettings } from "../tools/text";
import type { DrawingToolId, ToolId } from "../tools/toolbox";

/** The button that is held, or none while the hand only points. A double click is the left button twice. */
export type Button = "left" | "double" | "right" | "middle" | "wheel" | "none";

export interface Move {
  /** Where the hand goes while a button is held. One point is a click. */
  way: readonly Point[];
  button: Button;
  /** The keys that are held. A click with `I` copies a look: to what is selected, or to the next mark of the tool. */
  keys?: readonly string[];
  /** Where the keys are pressed and let go, as points of the way, when they are not held for the whole move. */
  holds?: { from: number; until?: number };
  /**
   * Keys typed after the move, one character or the name of a key each: `Enter`, `Space`, `ArrowDown` and so on.
   * `Shift+ArrowRight` and `Ctrl+C` hold Shift or Ctrl for that key alone.
   */
  typed?: readonly string[];
  /** Settings that the panel gives what is selected after the click, before the keys are typed. Only Select has them. */
  sets?: Partial<TextSettings>;
  /** How the panel makes the marks on the place of what is selected share it after the click. Only Select has it. */
  shares?: "beside" | "over";
  /** Move to End or Move to Start is pressed, which takes what is selected to the other drawing and goes there. Only Select has it. */
  carries?: true;
  /** After selecting marks in End, tick Leave out of answer. */
  omit?: true;
  /** The pipette is picked up on the colour line before this click, which takes the colour there and draws nothing. */
  pipette?: true;
  /** The colour that the tool's one becomes in the whole design before this move, with Change it everywhere. Only Fill has it. */
  everywhere?: Ink;
  /** The number key that takes up a ready-made tool of the row's toolset before this move: 1 the first, 0 the tenth. */
  picks?: number;
  /** The drawing that X goes to before this move. Text, Fill and Border have it. */
  switches?: Drawing;
}

/** One picture: before anything happens, after a move has gone as far as one of its points, or after a key it typed. */
export type Moment = "before" | { move: number; point: number } | { move: number; key: number };

export interface Row {
  caption: string;
  /** For people who cannot see the frames: what happens from one to the next. */
  says: string;
  grid: Size;
  /**
   * Another grid on the sheet, Grid 2, with the size of its cells and its upper left corner. With Grid the names of both
   * show then, and not their grips.
   */
  second?: { grid: Size; unit: number; at: Point };
  /**
   * What is drawn before anything happens. The names leave out the grid, as in `fill|f:1,0`, or `text|.top/f:0;1` in a
   * clue block of it, and so do the stops of a line. Lines are numbered in the order they are drawn, as `line|#1`.
   */
  before?: Readonly<Record<Key, Look | TextMark | LineMark | AreaMark>>;
  /** For a row about Start and End: the drawing it begins in, whose name stands on every frame, and what End holds then. */
  drawing?: Drawing;
  solution?: Row["before"];
  /** The look that the tool draws with, or the kinds that the Eraser takes when some are switched off. */
  look?: FillSettings | BorderLook | TextSettings | SymbolSettings | LineSettings | AreaSettings | Erases;
  /** For a row of Grid that is about clues: the tabs that pull them out show as well, and the clue blocks there are. */
  tabs?: true;
  clues?: NewClues;
  moves: readonly Move[];
  frames: readonly Moment[];
  /** For a row of no tool: the rail tool that draws, and for one of the toolsets, the one whose ready-made tools a number takes up. */
  tool?: DrawingToolId | "select";
  toolset?: string;
}

const NAVY = "#22335c";
const TEAL = "#2f9c95";
const RED = "#c8452f";
const INK = "#1a2030";
const SAND = "#cdc7ba";
const wide: Size = { kind: "square", columns: 5, rows: 3 };

/** The same look in several places. */
const marks = (kind: "fill" | "border", places: string, look: Look): Record<Key, Look> =>
  Object.fromEntries(places.split(" ").map((place) => [`${kind}|${place}`, look]));
const painted = (paint: Paint, places: string) => marks("fill", places, { paint });
/** A number in a slot that its colour fills. */
const clue = (text: string, backingPaint: Paint): TextMark =>
  ({ look: { ink: "auto", size: 0.6, weight: 700, face: "sans", backing: "place", backingPaint }, text });
const border = (ink: BorderLook["ink"], width = 0.12): BorderLook => ({ ink, width, dash: "solid" });

const fill: Row[] = [
  {
    caption: "Drag over cells to paint them.",
    says: "The left button is held from the first cell to the fourth. Every cell on the way is navy, also around the corner.",
    grid: wide,
    look: { paint: NAVY },
    moves: [{ way: [[0.5, 1.5], [3.4, 1.5], [3.5, 2.6]], button: "left" }],
    frames: [{ move: 0, point: 1 }, { move: 0, point: 2 }],
  },
  {
    caption: "A click paints one cell or clears it.",
    says: "A click on an empty cell makes it navy. A click on the navy cell empties it again.",
    grid: { kind: "square", columns: 3, rows: 3 },
    look: { paint: NAVY },
    moves: [{ way: [[1.6, 1.6]], button: "left" }, { way: [[1.6, 1.6]], button: "left" }],
    frames: ["before", { move: 0, point: 0 }, { move: 1, point: 0 }],
  },
  {
    caption: "Backing up puts back what was underneath.",
    says: "The third cell is teal. A drag over the row makes it navy. Going back one cell with the button still held makes the third cell teal again.",
    grid: { kind: "square", columns: 3, rows: 2 },
    before: painted(TEAL, "f:2,0"),
    look: { paint: NAVY },
    moves: [{ way: [[0.4, 0.4], [2.7, 0.4], [1.5, 0.7]], button: "left" }],
    frames: ["before", { move: 0, point: 1 }, { move: 0, point: 2 }],
  },
  {
    caption: "The first cell decides: erase, repaint or paint.",
    says: "The paint is navy. A drag that starts on navy erases the row. One that starts on teal makes the teal row navy. One that starts on an empty cell paints.",
    grid: { kind: "square", columns: 4, rows: 3 },
    before: { ...painted(NAVY, "f:0,0 f:1,0 f:2,0 f:3,0"), ...painted(TEAL, "f:0,1 f:1,1 f:2,1 f:3,1") },
    look: { paint: NAVY },
    moves: [0.5, 1.5, 2.5].map((y) => ({ way: [[0.5, y], [3.5, y]], button: "left" })),
    frames: ["before", { move: 0, point: 1 }, { move: 1, point: 1 }, { move: 2, point: 1 }],
  },
  {
    caption: "The right button erases any colour.",
    says: "The right button is held across a navy, a teal and a red cell. All three are empty afterwards.",
    grid: { kind: "square", columns: 3, rows: 2 },
    before: { ...painted(NAVY, "f:0,0 f:1,1"), ...painted(TEAL, "f:1,0"), ...painted(RED, "f:2,0") },
    look: { paint: NAVY },
    moves: [{ way: [[0.4, 0.5], [1.5, 0.5], [2.6, 0.5]], button: "right" }],
    frames: ["before", { move: 0, point: 1 }, { move: 0, point: 2 }],
  },
  {
    caption: "Fill gives clues another colour too.",
    says: "Two navy clues stand above the first column, 3 and under it 1, and each fills its slot. A drag with red over both makes them red and keeps their numbers. A click on the 1 takes its red off again and leaves the number.",
    grid: { kind: "square", columns: 3, rows: 2 },
    clues: { sides: [{ axis: "y", end: "start" }], slots: 2 },
    before: { "text|.top/f:0;1": clue("3", NAVY), "text|.top/f:0;0": clue("1", NAVY) },
    look: { paint: RED },
    // The hand keeps to the side, so that the numbers show.
    moves: [{ way: [[0.82, -1.6], [0.82, -0.5]], button: "left" }, { way: [[0.82, -0.5]], button: "left" }],
    frames: ["before", { move: 0, point: 1 }, { move: 1, point: 0 }],
  },
  {
    caption: "Cells outside the grid take paint too.",
    says: "A drag starts in the grid and goes on past its edge. The cells beyond the edge are painted as well.",
    grid: { kind: "triangle", side: 1 },
    look: { paint: NAVY },
    moves: [{ way: [[1.5, 1.2], [2.6, 1.2], [3.3, 1.2]], button: "left" }],
    frames: [{ move: 0, point: 1 }, { move: 0, point: 2 }],
  },
  {
    caption: "A cut cell is painted piece by piece.",
    says: "A cell is cut from corner to corner. A click paints the half under the pointer. A drag from the other half into the first paints that half too.",
    grid: { kind: "square", columns: 3, rows: 3 },
    before: marks("border", "r:1,1,0 r:1,1,4", border(INK, 0.04)),
    look: { paint: TEAL },
    moves: [{ way: [[1.7, 1.3]], button: "left" }, { way: [[1.3, 1.75], [1.7, 1.3]], button: "left" }],
    frames: ["before", { move: 0, point: 0 }, { move: 1, point: 1 }],
  },
  {
    caption: "Patterns run on from cell to cell.",
    says: "The top row has cross-hatching and dots. A drag along the bottom row paints it with teal hatching, whose lines run on across the cells.",
    grid: { kind: "square", columns: 4, rows: 2 },
    before: { ...painted({ pattern: "cross", ink: NAVY }, "f:0,0 f:1,0"), ...painted({ pattern: "dots", ink: RED }, "f:2,0 f:3,0") },
    look: { paint: { pattern: "hatch", ink: TEAL } },
    moves: [{ way: [[0.5, 1.5], [2.5, 1.5], [3.5, 1.5]], button: "left" }],
    frames: ["before", { move: 0, point: 1 }, { move: 0, point: 2 }],
  },
  {
    caption: "R turns two colours to the next split.",
    says: "The paint is teal and sand, split from corner to corner. A click paints a cell and R turns the split a quarter round, four times along the row.",
    grid: { kind: "square", columns: 4, rows: 1 },
    look: { paint: { split: [TEAL, SAND] } },
    moves: [0.5, 1.5, 2.5, 3.5].map((x, i) => ({ way: [[x, 0.5]], button: "left", ...(i < 3 ? { typed: ["R"] } : {}) })),
    frames: [{ move: 0, key: 0 }, { move: 1, key: 0 }, { move: 2, key: 0 }, { move: 3, point: 0 }],
  },
  {
    caption: "On triangles two colours split to a side.",
    says: "A drag along a row of triangles paints teal and sand. Each triangle is split from a corner to the middle of the side across, and all face the same way.",
    grid: { kind: "triangle", side: 2 },
    look: { paint: { split: [TEAL, SAND] } },
    moves: [{ way: [[1.6, 1.3], [3, 1.3], [4.4, 1.3]], button: "left" }],
    frames: [{ move: 0, point: 1 }, { move: 0, point: 2 }],
  },
  {
    caption: "The pipette takes a colour from the sheet.",
    says: "With the pipette picked up on the colour line, a click on the teal half of the tile takes teal and paints nothing. A drag along the bottom row then paints it teal.",
    grid: { kind: "square", columns: 3, rows: 2 },
    before: { ...painted({ split: [TEAL, SAND] }, "f:0,0"), ...painted(NAVY, "f:2,0") },
    look: { paint: NAVY },
    moves: [{ way: [[0.72, 0.28]], button: "left", pipette: true }, { way: [[0.5, 1.5], [1.5, 1.5], [2.5, 1.5]], button: "left" }],
    frames: ["before", { move: 0, point: 0 }, { move: 1, point: 2 }],
  },
  {
    caption: "Own colour changes a colour everywhere, clues too.",
    says: "A picture has teal and navy cells, and clues in the same colours above it. Own colour is open for teal and Change it everywhere is on. When teal becomes red there, all teal cells and clues are red. A click then paints the last cell red as well.",
    grid: { kind: "square", columns: 3, rows: 2 },
    clues: { sides: [{ axis: "y", end: "start" }], slots: 2 },
    before: {
      ...painted(TEAL, "f:0,0 f:0,1 f:1,1"), ...painted(NAVY, "f:2,0"),
      "text|.top/f:0;0": clue("2", TEAL), "text|.top/f:1;0": clue("1", TEAL), "text|.top/f:2;0": clue("1", TEAL), "text|.top/f:2;1": clue("1", NAVY),
    },
    look: { paint: TEAL },
    moves: [{ way: [[2.5, 1.5]], button: "none", everywhere: RED }, { way: [[2.5, 1.5]], button: "left" }],
    frames: ["before", { move: 0, point: 0 }, { move: 1, point: 0 }],
  },
  {
    caption: "Shift paints the part at one side.",
    says: "With Shift held, a click in a whole cell paints only the triangle between the centre and the side that is nearest.",
    grid: { kind: "triangle", side: 1 },
    look: { paint: TEAL },
    moves: [{ way: [[1.5, 1.6]], button: "left", keys: ["Shift"] }, { way: [[1.25, 0.25]], button: "left", keys: ["Shift"] }],
    frames: [{ move: 0, point: 0 }, { move: 1, point: 0 }],
  },
];

const tracing: Row[] = [
  {
    caption: "Trace along sides, from corner to corner.",
    says: "The left button is held from one corner along two sides to the next corners and then down. Every side on the way gets a border.",
    grid: wide,
    look: border(NAVY),
    moves: [{ way: [[1, 0.84], [3.16, 0.84], [3.16, 2]], button: "left" }],
    frames: [{ move: 0, point: 1 }, { move: 0, point: 2 }],
  },
  {
    caption: "Backing up takes sides back.",
    says: "A trace runs over three sides, and the last of them was teal before. Going back with the button still held takes its side away again and the teal one is back.",
    grid: wide,
    before: marks("border", "e:3,1,N", border(TEAL)),
    look: border(NAVY),
    moves: [{ way: [[1, 0.84], [4, 0.84], [4, 1.16], [2.9, 1.16]], button: "left" }],
    frames: ["before", { move: 0, point: 1 }, { move: 0, point: 3 }],
  },
  {
    caption: "Same look erases. Another look replaces.",
    says: "The tool draws navy. Over the navy line above, the trace erases. Over the teal line below it replaces teal with navy.",
    grid: { kind: "square", columns: 4, rows: 3 },
    before: { ...marks("border", "e:0,1,N e:1,1,N e:2,1,N e:3,1,N", border(NAVY)), ...marks("border", "e:0,2,N e:1,2,N e:2,2,N e:3,2,N", border(TEAL)) },
    look: border(NAVY),
    moves: [{ way: [[0, 0.84], [3, 0.84]], button: "left" }, { way: [[0, 1.84], [3, 1.84]], button: "left" }],
    frames: ["before", { move: 0, point: 1 }, { move: 1, point: 1 }],
  },
  {
    caption: "Right button erases a border of any look.",
    says: "The right button is held along a navy, a teal and a thin red border. All three are gone afterwards.",
    grid: { kind: "square", columns: 3, rows: 2 },
    before: { ...marks("border", "e:0,1,N e:1,0,W", border(NAVY)), ...marks("border", "e:1,1,N", border(TEAL)), ...marks("border", "e:2,1,N", border(RED, 0.05)) },
    look: border(NAVY),
    moves: [{ way: [[0, 1.16], [3, 1.16]], button: "right" }],
    frames: ["before", { move: 0, point: 1 }],
  },
  {
    caption: "Shift cuts through the centre of a cell.",
    says: "With Shift held, the trace goes from a corner to the centre of the cell and on to the corner across. The cell is cut in two.",
    grid: { kind: "square", columns: 3, rows: 3 },
    look: border(NAVY, 0.06),
    moves: [{ way: [[1.07, 0.93], [1.57, 1.43], [2.07, 1.93]], button: "left", keys: ["Shift"] }],
    frames: [{ move: 0, point: 1 }, { move: 0, point: 2 }],
  },
  {
    caption: "Cuts stop at corners, centres and middles.",
    says: "On triangles a trace with Shift goes from a corner to the centre and on to the middle of the side across. A second one goes from that centre to another corner, so the cell has three pieces.",
    grid: { kind: "triangle", side: 1 },
    look: border(NAVY, 0.06),
    moves: [{ way: [[1.01, 0.098], [1.46, 0.358], [1.71, 0.502]], button: "left", keys: ["Shift"] }, { way: [[1.42, 0.289], [1.42, 0.866]], button: "left", keys: ["Shift"] }],
    frames: [{ move: 0, point: 2 }, { move: 1, point: 1 }],
  },
  {
    caption: "Shift stops at the middle of a side.",
    says: "A cell is cut from the middle of its top side to the middle of its bottom side. With Shift held, a trace goes from the bottom middle round the left half to the top middle. The top and bottom sides get a border on that half only.",
    grid: { kind: "square", columns: 3, rows: 3 },
    before: marks("border", "r:1,1,1 r:1,1,5", border(INK, 0.04)),
    look: border(NAVY, 0.06),
    moves: [{ way: [[1.5, 2], [1, 2], [1, 1], [1.5, 1]], button: "left", keys: ["Shift"] }],
    frames: ["before", { move: 0, point: 2 }, { move: 0, point: 3 }],
  },
];

/** Grips sit 11 pixels outside a side, which at the size of help is about a fifth of a cell. */
const GRIP_OFF = 0.2;
/** The middle of a grip between two lines, 24 pixels out along them, which at the size of help is three sevenths of a cell. */
const TICK_OFF = 3 / 7;
/** How far above the side of a grid the middle of a tab for clues is, beyond the ticks. */
const TAB_OFF = 47 / 56;
/** How far apart the rows of a grid of triangles are. */
const HEIGHT = Math.sqrt(3) / 2;

const shaping: Row[] = [
  {
    caption: "A click cuts a cell or restores it.",
    says: "A click on the middle cell of the grid cuts it out, and the grid has a hole with its own rim. A second click there brings the cell back.",
    grid: { kind: "square", columns: 3, rows: 3 },
    moves: [{ way: [[1.5, 1.5]], button: "left" }, { way: [[1.5, 1.5]], button: "left" }],
    frames: ["before", { move: 0, point: 0 }, { move: 1, point: 0 }],
  },
  {
    caption: "Drag over cells to cut them out.",
    says: "The left button is held from the first cell of the middle row to the fourth. Each cell it passes is cut out of the grid.",
    grid: wide,
    moves: [{ way: [[0.5, 1.5], [2.5, 1.5], [3.5, 1.5]], button: "left" }],
    frames: [{ move: 0, point: 1 }, { move: 0, point: 2 }],
  },
  {
    caption: "Dragging from a cut cell brings cells back.",
    says: "Four cells of the middle row are cut out. A drag that starts on the first of them brings back the cells it passes, the first three.",
    grid: wide,
    moves: [{ way: [[0.5, 1.5], [3.5, 1.5]], button: "left" }, { way: [[0.5, 1.5], [1.5, 1.5], [2.5, 1.5]], button: "left" }],
    frames: [{ move: 0, point: 1 }, { move: 1, point: 1 }, { move: 1, point: 2 }],
  },
  {
    caption: "Pull a grip out to add lines.",
    says: "A grip sits outside each side of the grid. The one on the right is pulled out by two cells, and the grid gets two more columns.",
    grid: { kind: "square", columns: 3, rows: 2 },
    moves: [{ way: [[3 + GRIP_OFF, 1], [4.2, 1], [5.2, 1]], button: "left" }],
    frames: ["before", { move: 0, point: 1 }, { move: 0, point: 2 }],
  },
  {
    caption: "Push a grip in to take lines away.",
    says: "The grip below the grid is pushed up by one cell, and the bottom row goes. Painted cells there stay painted on the sheet.",
    grid: { kind: "square", columns: 4, rows: 3 },
    before: painted(NAVY, "f:1,2 f:2,2"),
    moves: [{ way: [[2, 3 + GRIP_OFF], [2, 2.2]], button: "left" }],
    frames: ["before", { move: 0, point: 1 }],
  },
  {
    caption: "On triangles each of six sides has one.",
    says: "A grid of triangles has a grip on each of its six sides. The one below it is pulled down by one row, and the sides beside it grow longer.",
    grid: { kind: "triangle", side: 2 },
    moves: [{ way: [[3, 4 * HEIGHT + GRIP_OFF], [3, 5 * HEIGHT + GRIP_OFF]], button: "left" }],
    frames: ["before", { move: 0, point: 1 }],
  },
  {
    caption: "A grip between two lines opens a gap.",
    says: "Above the grid a small grip stands where every two columns meet. The one between the second and third column is dragged right by half a cell, and a gap opens there. The teal border on that line shows on both edges.",
    grid: { kind: "square", columns: 4, rows: 2 },
    before: marks("border", "e:2,0,W e:2,1,W", border(TEAL)),
    moves: [{ way: [[2, -TICK_OFF], [2.25, -TICK_OFF], [2.5, -TICK_OFF]], button: "left" }],
    frames: ["before", { move: 0, point: 1 }, { move: 0, point: 2 }],
  },
  {
    caption: "Gaps open between lines in every direction.",
    says: "A grid of triangles has grips between its lines in all three directions. The one below it, between a teal and a navy / strip, is dragged across them by half a cell, and the strips part.",
    grid: { kind: "triangle", side: 2 },
    before: {
      ...painted(TEAL, "f:2,0,R f:3,0,L f:1,1,R f:2,1,L f:0,2,R f:1,2,L f:0,3,L"),
      ...painted(NAVY, "f:3,0,R f:2,1,R f:3,1,L f:1,2,R f:2,2,L f:0,3,R f:1,3,L"),
    },
    moves: [{ way: [[2 - TICK_OFF / 2, (4 + TICK_OFF) * HEIGHT], [2 - TICK_OFF / 2 + HEIGHT / 2, (4 + TICK_OFF) * HEIGHT + 0.25]], button: "left" }],
    frames: ["before", { move: 0, point: 1 }],
  },
  {
    caption: "Pull a + clues tab out for clues.",
    says: "Each side of the grid has a tab that says + clues. Pressing the one above the grid gives every column a clue slot there, with an arrow into the column. Pulling it out by one more cell gives every column a second slot.",
    grid: { kind: "square", columns: 4, rows: 2 },
    tabs: true,
    moves: [{ way: [[2, -TAB_OFF], [2, -TAB_OFF - 1]], button: "left" }],
    frames: ["before", { move: 0, point: 0 }, { move: 0, point: 1 }],
  },
  {
    caption: "Their own grip makes clues deeper or shallower.",
    says: "The rows have two clue slots each on the left, with a grip on their outer edge. Pulled out by one cell it gives each row a third slot. Pushed all the way in it takes the clues away, as nothing is written in them.",
    grid: { kind: "square", columns: 3, rows: 3 },
    tabs: true,
    clues: { sides: [{ axis: "x", end: "start" }], slots: 2 },
    moves: [
      { way: [[-2.12 - GRIP_OFF, 1.5], [-3.12 - GRIP_OFF, 1.5]], button: "left" },
      { way: [[-3.12 - GRIP_OFF, 1.5], [-0.12 - GRIP_OFF, 1.5]], button: "left" },
    ],
    frames: ["before", { move: 0, point: 1 }, { move: 1, point: 1 }],
  },
  {
    caption: "Triangles take clues in three directions.",
    says: "A click on the tab at the left gives each row of triangles a clue slot. Two more clicks give one to the strips that end at the upper right, and to those that end at the lower right. The slots slant along their lines.",
    grid: { kind: "triangle", side: 2 },
    tabs: true,
    moves: [{ way: [[-0.2, 1.73]], button: "left" }, { way: [[4.42, -0.73]], button: "left" }, { way: [[4.42, 4.19]], button: "left" }],
    frames: ["before", { move: 0, point: 0 }, { move: 1, point: 0 }, { move: 2, point: 0 }],
  },
  {
    caption: "Drag its name to move a grid.",
    says: "Two grids lie on the sheet, each with its name at its upper left corner. The name of the main grid is filled, as Grid shapes that one. Pressing the name of Grid 2 chooses it, and the drag takes it one and a half cells to the right, in steps of half a cell.",
    grid: { kind: "square", columns: 3, rows: 2 },
    second: { grid: { kind: "square", columns: 2, rows: 2 }, unit: 1.25, at: [0, 3] },
    moves: [{ way: [[-1.05, 2.8], [0.5, 2.84]], button: "left" }],
    frames: ["before", { move: 0, point: 1 }],
  },
];

const hand: Row[] = [
  {
    caption: "Drag to move the sheet.",
    says: "The left button is held and the sheet moves along with the hand.",
    grid: wide,
    moves: [{ way: [[1.5, 1.5], [2.7, 2.1]], button: "left" }],
    frames: ["before", { move: 0, point: 1 }],
  },
  {
    caption: "Space or the middle button, with any tool.",
    says: "With Space held, the left button moves the sheet while another tool is chosen. The middle button does it without a key.",
    grid: wide,
    moves: [{ way: [[1.5, 1.5], [2.7, 2.1]], button: "left", keys: ["Space"] }, { way: [[2.7, 2.1], [1.5, 1.5]], button: "middle" }],
    frames: [{ move: 0, point: 1 }, { move: 1, point: 1 }],
  },
  {
    caption: "The wheel scrolls. With Ctrl it zooms.",
    says: "Turning the wheel moves the sheet up and down, and with Shift to the sides. With Ctrl it zooms where the pointer is.",
    grid: { kind: "square", columns: 3, rows: 3 },
    moves: [{ way: [[1.4, 1.9], [1.4, 1.1]], button: "wheel" }, { way: [[1.4, 1.9]], button: "wheel", keys: ["Ctrl"] }],
    frames: ["before", { move: 0, point: 1 }, { move: 1, point: 0 }],
  },
];

/** Text as it starts: digits that go one to a place, and a caret that stays where a click puts it. */
const TEXT: TextSettings = { ink: "auto", size: 0.6, weight: 400, face: "sans", lands: "auto", turn: 0, single: true, continues: false };
/** Text that continues in the next place, for runs of digits. */
const CONTINUE: TextSettings = { ...TEXT, continues: true };
/** Text with one character per place switched off, for longer text. */
const LONGER: TextSettings = { ...TEXT, single: false };
const written = (text: string, places: string): Record<Key, TextMark> =>
  Object.fromEntries(places.split(" ").map((place) => [`text|${place}`, { look: { ink: "auto", size: 0.6, weight: 400, face: "sans" }, text }]));

const text: Row[] = [
  {
    caption: "Click and type. The place keeps it.",
    says: "A click on the middle cell puts the caret there. Typing 5 writes it, and the cell keeps it, so a 6 typed next is ignored. Backspace clears the cell, and then 6 is written.",
    grid: { kind: "square", columns: 3, rows: 3 },
    look: TEXT,
    moves: [{ way: [[1.5, 1.5]], button: "left", typed: ["5", "6", "Backspace", "6"] }],
    frames: [{ move: 0, point: 0 }, { move: 0, key: 1 }, { move: 0, key: 3 }],
  },
  {
    caption: "A click elsewhere moves the caret there.",
    says: "The caret is on the first cell, where 1 was typed. A click on the last cell puts the caret there at once, and 2 is typed.",
    grid: { kind: "square", columns: 3, rows: 2 },
    look: TEXT,
    // The hand moves aside before 2 is typed, so that it shows.
    moves: [
      { way: [[0.5, 0.5]], button: "left", typed: ["1"] },
      { way: [[2.5, 0.5]], button: "left" },
      { way: [[2.45, 1.6]], button: "none", typed: ["2"] },
    ],
    frames: [{ move: 0, key: 0 }, { move: 1, point: 0 }, { move: 2, key: 0 }],
  },
  {
    caption: "Near a corner or side, it lands there.",
    says: "A click near a corner where four cells meet puts the caret there, 3 is typed and Enter ends it. A click near the middle of a side puts 2 on the side.",
    grid: { kind: "square", columns: 3, rows: 2 },
    look: TEXT,
    moves: [{ way: [[1.08, 1.06]], button: "left", typed: ["3", "Enter"] }, { way: [[1.93, 0.5]], button: "left", typed: ["2"] }],
    frames: [{ move: 0, point: 0 }, { move: 0, key: 1 }, { move: 1, key: 0 }],
  },
  {
    caption: "Shift writes in a corner of the cell.",
    says: "With Shift held, a click near the upper left of a cell puts the caret on the spot there. Typing a writes a small a in that corner of the cell.",
    grid: { kind: "square", columns: 3, rows: 2 },
    look: TEXT,
    moves: [{ way: [[1.25, 0.25]], button: "left", keys: ["Shift"], typed: ["a"] }],
    frames: [{ move: 0, point: 0 }, { move: 0, key: 0 }],
  },
  {
    caption: "With Continue the caret moves on.",
    says: "With Continue in the next place switched on, a click on the first cell of the middle row and 1, 2 and 3 write one digit in each cell. The caret moves on to the right.",
    grid: wide,
    look: CONTINUE,
    moves: [{ way: [[0.5, 1.5]], button: "left", typed: ["1", "2", "3"] }],
    frames: [{ move: 0, point: 0 }, { move: 0, key: 2 }],
  },
  {
    caption: "Dragging out of the place sets the way.",
    says: "With Continue, a drag from the middle cell of the top row down into the cell below puts the caret on the first and points it down. Typing 4 and 5 writes them down the column.",
    grid: { kind: "square", columns: 3, rows: 3 },
    look: CONTINUE,
    moves: [{ way: [[1.5, 0.5], [1.5, 0.9], [1.5, 1.3]], button: "left", typed: ["4", "5"] }],
    frames: [{ move: 0, point: 1 }, { move: 0, key: 0 }, { move: 0, key: 1 }],
  },
  {
    caption: "On squares a drag can go slantwise.",
    says: "With Continue, a drag from the top left cell down to the right puts the caret there and points it across the corners. Typing 1, 2 and 3 writes them down the diagonal.",
    grid: { kind: "square", columns: 3, rows: 3 },
    look: CONTINUE,
    // The hand moves aside before typing, so that the digits show.
    moves: [{ way: [[0.5, 0.5], [0.75, 0.75], [1.05, 1.05]], button: "left" }, { way: [[2.55, 0.45]], button: "none", typed: ["1", "2", "3"] }],
    frames: [{ move: 0, point: 2 }, { move: 1, key: 0 }, { move: 1, key: 2 }],
  },
  {
    caption: "Space skips a place. Enter starts a line.",
    says: "With Continue, typing 1, Space and 2 fills the first and the third cell of the top row. Enter goes to the start of the next row, where 3 is written.",
    grid: { kind: "square", columns: 3, rows: 2 },
    look: CONTINUE,
    moves: [{ way: [[0.5, 0.5]], button: "left", typed: ["1", "Space", "2", "Enter", "3"] }],
    frames: [{ move: 0, point: 0 }, { move: 0, key: 2 }, { move: 0, key: 4 }],
  },
  {
    caption: "Start three slots out for three clues.",
    says: "Above the grid each column has three clue slots. With Continue, a click on the topmost slot of the first column puts the caret there and 3 is typed. Space goes to the slot below it, where 1 is typed, and again to the one at the grid, where 2 is typed.",
    grid: { kind: "square", columns: 3, rows: 2 },
    clues: { sides: [{ axis: "y", end: "start" }], slots: 3 },
    look: { ...CONTINUE, single: false },
    moves: [{ way: [[0.5, -2.62]], button: "left", typed: ["3", "Space", "1", "Space", "2"] }],
    frames: [{ move: 0, point: 0 }, { move: 0, key: 1 }, { move: 0, key: 4 }],
  },
  {
    caption: "Begun at the grid, clues move out.",
    says: "Above the grid each column has two clue slots. With Continue, 3 is typed in the slot of the first column that touches the grid. Space moves it out by one slot and opens an empty one under it, where 1 is typed. Enter goes to the clues of the next column, where 2 is typed.",
    grid: { kind: "square", columns: 3, rows: 2 },
    clues: { sides: [{ axis: "y", end: "start" }], slots: 2 },
    look: { ...CONTINUE, single: false },
    moves: [{ way: [[0.5, -0.62]], button: "left", typed: ["3", "Space", "1", "Enter", "2"] }],
    frames: [{ move: 0, key: 0 }, { move: 0, key: 1 }, { move: 0, key: 4 }],
  },
  {
    caption: "Space leaves a clue without its number.",
    says: "The rows of a triangular grid have clue slots at the left, and each clue fills its slot with its colour. Space in the empty slot of the first row leaves a teal clue without a number there and moves it out. 3 is typed in the slot that opens, and Enter goes to the next row, where 2 is typed.",
    grid: { kind: "triangle", side: 2 },
    clues: { sides: [{ axis: "r", end: "start" }], slots: 2 },
    look: { ...CONTINUE, single: false, backing: "place", backingPaint: TEAL },
    // The hand moves aside before typing, so that the clues show.
    moves: [{ way: [[1.13, 0.43]], button: "left" }, { way: [[2.6, 1.9]], button: "none", typed: ["Space", "3", "Enter", "2"] }],
    frames: [{ move: 0, point: 0 }, { move: 1, key: 0 }, { move: 1, key: 3 }],
  },
  {
    caption: "A number can stand on two colours.",
    says: "The backing is the whole place in teal and sand, split as a tile beside it is. A click on the empty cell and 3 write the number on such a tile.",
    grid: { kind: "square", columns: 2, rows: 1 },
    before: painted({ split: [TEAL, SAND] }, "f:0,0"),
    look: { ...TEXT, backing: "place", backingPaint: { split: [TEAL, SAND] } },
    moves: [{ way: [[1.5, 0.5]], button: "left", typed: ["3"] }],
    frames: ["before", { move: 0, point: 0 }, { move: 0, key: 0 }],
  },
  {
    caption: "Shift and the arrows reach every place.",
    says: "The caret is on the first cell of the top row. Shift and → go to the spot at its right, and again to the side between the first two cells, where > is typed.",
    grid: { kind: "square", columns: 3, rows: 2 },
    look: TEXT,
    moves: [{ way: [[0.5, 0.5]], button: "left", typed: ["Shift+ArrowRight", "Shift+ArrowRight", ">"] }],
    frames: [{ move: 0, point: 0 }, { move: 0, key: 1 }, { move: 0, key: 2 }],
  },
  {
    caption: "Typing replaces. The right button erases.",
    says: "The top row holds 7, 7 and 7. A click on the first and 8 replace it. A drag with the right button over the other two takes them away.",
    grid: { kind: "square", columns: 3, rows: 2 },
    before: written("7", "f:0,0 f:1,0 f:2,0"),
    look: TEXT,
    moves: [{ way: [[0.5, 0.5]], button: "left", typed: ["8"] }, { way: [[1.5, 0.5], [2.5, 0.5]], button: "right" }],
    frames: ["before", { move: 0, key: 0 }, { move: 1, point: 1 }],
  },
  {
    caption: "Ctrl and a click add a second text.",
    says: "A side holds 1. With Ctrl held, a click on the side starts a second text there, and 2 stands below the 1.",
    grid: { kind: "square", columns: 3, rows: 2 },
    before: written("1", "e:1,0,W"),
    look: TEXT,
    moves: [{ way: [[1.04, 0.5]], button: "left", keys: ["Ctrl"], typed: ["2"] }],
    frames: ["before", { move: 0, point: 0 }, { move: 0, key: 0 }],
  },
  {
    caption: "A double click edits a text.",
    says: "A cell holds 12. A double click on it edits that text. Typing 3 adds to it, and Enter writes 123.",
    grid: { kind: "square", columns: 3, rows: 2 },
    before: written("12", "f:1,0"),
    look: TEXT,
    moves: [{ way: [[1.5, 0.5]], button: "double", typed: ["3", "Enter"] }],
    frames: ["before", { move: 0, point: 0 }, { move: 0, key: 0 }, { move: 0, key: 1 }],
  },
  {
    caption: "Longer text waits until Enter.",
    says: "With one character per place switched off, 1 and 2 wait together at the caret as 12. Enter writes them and ends the typing.",
    grid: { kind: "square", columns: 3, rows: 2 },
    look: LONGER,
    moves: [{ way: [[0.5, 0.5]], button: "left", typed: ["1", "2", "Enter"] }],
    frames: [{ move: 0, point: 0 }, { move: 0, key: 1 }, { move: 0, key: 2 }],
  },
  {
    caption: "A cut cell takes two totals.",
    says: "A cell is cut from corner to corner. With longer text and Continue, 16 typed in the lower piece and Enter go on to the upper piece, which lies ahead to the right, where 7 is written.",
    grid: { kind: "square", columns: 3, rows: 3 },
    before: marks("border", "r:1,1,0 r:1,1,4", border(INK, 0.04)),
    look: { ...LONGER, continues: true },
    moves: [{ way: [[1.25, 1.75]], button: "left", typed: ["1", "6", "Enter", "7", "Enter"] }],
    frames: [{ move: 0, point: 0 }, { move: 0, key: 2 }, { move: 0, key: 4 }],
  },
  {
    caption: "Run on goes on over the next cells.",
    says: "Long texts is set to Run on. A click on the first cell puts the caret at its left edge. The name Samson is typed there, keeps its size and one line, and ends in the third cell.",
    grid: { kind: "square", columns: 4, rows: 2 },
    look: { ...LONGER, size: 0.55, lands: "cell", runsOn: true },
    moves: [{ way: [[0.5, 0.5]], button: "left" }, { way: [[1.6, 1.6]], button: "none", typed: ["S", "a", "m", "s", "o", "n", "Enter"] }],
    frames: [{ move: 0, point: 0 }, { move: 1, key: 2 }, { move: 1, key: 6 }],
  },
  {
    caption: "Alt and a click place a free text.",
    says: "With Alt held, a click below the grid puts the caret there. Typing H and i writes Hi, and Enter ends it.",
    grid: { kind: "square", columns: 3, rows: 2 },
    look: TEXT,
    // The hand moves aside, so that the text shows. The caret stays where the click put it.
    moves: [{ way: [[1.1, 2.45]], button: "left", keys: ["Alt"] }, { way: [[2.4, 2.3]], button: "none", typed: ["H", "i", "Enter"] }],
    frames: [{ move: 0, point: 0 }, { move: 1, key: 1 }, { move: 1, key: 2 }],
  },
  {
    caption: "On triangles a drag sets six ways.",
    says: "On triangles a drag can set the way along each of the three lines, either way. A drag down to the left points the caret along that line, and 1, 2 and 3 follow it.",
    grid: { kind: "triangle", side: 2 },
    look: CONTINUE,
    moves: [{ way: [[3, 0.58], [2.85, 0.85], [2.7, 1.1]], button: "left", typed: ["1", "2", "3"] }],
    frames: [{ move: 0, point: 1 }, { move: 0, key: 0 }, { move: 0, key: 2 }],
  },
];

/** A line through cells, and the same as a look of a line already drawn. */
const LINE: LineSettings = { ink: NAVY, width: 0.15, dash: "solid", ends: ["none", "none"], through: "auto" };
const ARROWED: LineSettings = { ...LINE, ends: ["none", "arrow"] };
const THERMOMETER: LineSettings = { ...LINE, ink: SAND, width: 0.3, ends: ["bulb", "none"] };
const DASHED: LineSettings = { ...LINE, ink: RED, width: 0.1, dash: "dashed" };
const looked = ({ through: _, ...look }: LineSettings): LineLook => look;
/** Lines drawn before, one for each group of stops, numbered in order. Stops within a group are joined by spaces. */
let drawnLines = 0;
const drawn = (look: LineSettings, ...runs: string[]): Record<Key, LineMark> =>
  Object.fromEntries(runs.map((run) => [`line|#${++drawnLines}`, { look: looked(look), runs: [run.split(" ")] }]));

const lines: Row[] = [
  {
    caption: "Drag through cells to draw a line.",
    says: "The left button is held from a cell along the middle row, and then slantwise up to the right. One line runs through the centre of every cell on the way.",
    grid: wide,
    look: LINE,
    moves: [{ way: [[0.5, 1.72], [2.5, 1.72], [3.5, 0.72]], button: "left" }],
    frames: [{ move: 0, point: 1 }, { move: 0, point: 2 }],
  },
  {
    caption: "Backing up takes the line back.",
    says: "A line is drawn along the top row to the fourth cell. Going back one cell with the button still held takes the last piece away again.",
    grid: wide,
    look: LINE,
    moves: [{ way: [[0.5, 0.72], [3.5, 0.72], [2.6, 0.72]], button: "left" }],
    frames: [{ move: 0, point: 1 }, { move: 0, point: 2 }],
  },
  {
    caption: "From an end it goes on, else branches.",
    says: "A navy line runs through three cells of the middle row. A drag from its last cell goes on to the right and makes it longer. A drag from its middle cell down makes a branch of the same line.",
    grid: wide,
    before: drawn(LINE, "f:0,1 f:1,1 f:2,1"),
    look: LINE,
    moves: [{ way: [[2.5, 1.72], [4.5, 1.72]], button: "left" }, { way: [[1.72, 1.5], [1.72, 2.5]], button: "left" }],
    frames: ["before", { move: 0, point: 1 }, { move: 1, point: 1 }],
  },
  {
    caption: "Back where it began, the line closes.",
    says: "A drag goes round four cells and comes back to the cell it began in. The line closes into a loop, which has no ends.",
    grid: { kind: "square", columns: 4, rows: 3 },
    look: LINE,
    moves: [{ way: [[1.72, 0.72], [2.28, 0.72], [2.28, 1.28], [1.72, 1.28], [1.72, 0.72]], button: "left" }],
    frames: [{ move: 0, point: 3 }, { move: 0, point: 4 }],
  },
  {
    caption: "Same look erases a line, another replaces it.",
    says: "The tool draws navy. Along the navy line above, a drag erases two pieces of it. Along the teal line below, it replaces those two pieces with navy.",
    grid: { kind: "square", columns: 4, rows: 2 },
    before: { ...drawn(LINE, "f:0,0 f:1,0 f:2,0 f:3,0"), ...drawn({ ...LINE, ink: TEAL }, "f:0,1 f:1,1 f:2,1 f:3,1") },
    look: LINE,
    moves: [{ way: [[0.5, 0.72], [2.5, 0.72]], button: "left" }, { way: [[0.5, 1.72], [2.5, 1.72]], button: "left" }],
    frames: ["before", { move: 0, point: 1 }, { move: 1, point: 1 }],
  },
  {
    caption: "Right button erases a line of any look.",
    says: "The top row holds a navy line and a thermometer, end to end. The right button held along the row erases both.",
    grid: { kind: "square", columns: 4, rows: 2 },
    before: { ...drawn(LINE, "f:0,0 f:1,0"), ...drawn(THERMOMETER, "f:1,0 f:2,0 f:3,0") },
    look: LINE,
    moves: [{ way: [[0.5, 0.72], [3.5, 0.72]], button: "right" }],
    frames: ["before", { move: 0, point: 1 }],
  },
  {
    caption: "Ctrl draws a second line over the first.",
    says: "A thermometer runs along the top row. With Ctrl held, a thin navy line drawn along it keeps the thermometer, and the two run through the same cells.",
    grid: { kind: "square", columns: 4, rows: 2 },
    before: drawn(THERMOMETER, "f:0,0 f:1,0 f:2,0 f:3,0"),
    look: { ...LINE, width: 0.08 },
    moves: [{ way: [[0.5, 0.75], [3.72, 0.75], [3.72, 1.5]], button: "left", keys: ["Ctrl"] }],
    frames: ["before", { move: 0, point: 1 }, { move: 0, point: 2 }],
  },
  {
    caption: "A ring can cover two or three cells.",
    says: "The line starts with a ring over two cells and ends with an arrow. A drag along the top row first draws a pill over the first two cells, and then the arrow from its rim. A bulb can cover several cells as well.",
    grid: { kind: "square", columns: 5, rows: 2 },
    look: { ...LINE, width: 0.06, ends: ["ring", "arrow"], over: 2 },
    moves: [{ way: [[0.5, 0.6], [1.6, 0.6], [4.5, 0.6]], button: "left" }],
    frames: [{ move: 0, point: 1 }, { move: 0, point: 2 }],
  },
  {
    caption: "Near a corner, it runs along corners.",
    says: "A press close to a corner starts a line through corners. It runs along the side of a cell, and then slantwise across the next cell to its far corner.",
    grid: { kind: "square", columns: 4, rows: 3 },
    look: LINE,
    moves: [{ way: [[1.06, 0.94], [2, 0.82], [2.9, 1.86]], button: "left" }],
    frames: [{ move: 0, point: 1 }, { move: 0, point: 2 }],
  },
  {
    caption: "Shift mixes centres, corners and middles.",
    says: "With Shift held, a line goes from the centre of a cell to the middle of its side, along the side to the corner, and slantwise on to the centre of the next cell.",
    grid: { kind: "square", columns: 3, rows: 3 },
    look: LINE,
    moves: [{ way: [[0.5, 0.6], [1.08, 0.6], [1.08, 1], [1.5, 1.5]], button: "left", keys: ["Shift"] }],
    frames: [{ move: 0, point: 1 }, { move: 0, point: 3 }],
  },
  {
    caption: "Alt draws one straight piece.",
    says: "With Alt held, a drag from the first cell, round by the top, to the last cell draws one straight line between them, through the middle cell. A second one goes from the cell at the top right to a free point beside the grid.",
    grid: { kind: "square", columns: 3, rows: 3 },
    look: LINE,
    moves: [
      { way: [[0.55, 0.45], [1.75, 0.75], [2.55, 2.45]], button: "left", keys: ["Alt"] },
      { way: [[2.45, 0.55], [3.3, 0.15], [3.6, 0.8]], button: "left", keys: ["Alt"] },
    ],
    frames: [{ move: 0, point: 1 }, { move: 0, point: 2 }, { move: 1, point: 2 }],
  },
  {
    caption: "Alt draws a line from grid to grid.",
    says: "With Alt held, a drag from a cell of the main grid to a cell of a smaller grid beside it draws one straight line between them. Its end stays on that cell when one of the grids is moved.",
    grid: { kind: "square", columns: 3, rows: 2 },
    second: { grid: { kind: "square", columns: 2, rows: 2 }, unit: 0.6, at: [4, 1] },
    look: { ...LINE, ends: ["none", "arrow"] },
    moves: [{ way: [[2.5, 0.5], [3.4, 1.2], [4.95, 1.35]], button: "left", keys: ["Alt"] }],
    frames: [{ move: 0, point: 1 }, { move: 0, point: 2 }],
  },
  {
    caption: "Alt part way goes straight from there.",
    says: "A drag traces from the first cell to the second. Alt is pressed there, and the line goes on straight to the last cell of the bottom row, through the cell between. Alt is let go, and the trace goes on up into the cell above.",
    grid: { kind: "square", columns: 4, rows: 3 },
    look: LINE,
    moves: [{ way: [[0.5, 0.72], [1.5, 0.72], [1.62, 0.8], [3.5, 2.5], [3.72, 1.4]], button: "left", keys: ["Alt"], holds: { from: 2, until: 4 } }],
    frames: [{ move: 0, point: 1 }, { move: 0, point: 3 }, { move: 0, point: 4 }],
  },
  {
    caption: "Each drag is its own line.",
    says: "With Each drag is its own line switched on, a drag from the arrow of a line does not go on with it. A second line starts there, with an arrow of its own.",
    grid: { kind: "square", columns: 4, rows: 2 },
    before: drawn({ ...ARROWED, apart: true }, "f:0,0 f:1,0 f:2,0"),
    look: { ...ARROWED, apart: true },
    moves: [{ way: [[2.72, 0.5], [2.72, 1.72], [3.5, 1.72]], button: "left" }],
    frames: ["before", { move: 0, point: 2 }],
  },
  {
    caption: "Hold I and click to draw more alike.",
    says: "The tool draws navy. With I held, a click on a thin red line of dashes draws nothing, and the tool takes on that look. A drag along the bottom row then draws a second line like it. Every tool that draws can do this.",
    grid: { kind: "square", columns: 4, rows: 2 },
    before: drawn(DASHED, "f:0,0 f:1,0 f:2,0"),
    look: LINE,
    moves: [{ way: [[1.6, 0.5]], button: "left", keys: ["I"] }, { way: [[1.5, 1.5], [3.5, 1.5]], button: "left" }],
    frames: ["before", { move: 0, point: 0 }, { move: 1, point: 1 }],
  },
];

const SYMBOL: SymbolSettings = { shape: "dot", ink: INK, size: 0.3, line: "cut", lands: "auto", turn: 0, aims: true };
const symbol = (look: Partial<SymbolLook>, places: string): Record<Key, Look> =>
  Object.fromEntries(places.split(" ").map((place) => [`symbol|${place}`, symbolLook({ ...SYMBOL, ...look })]));

const symbols: Row[] = [
  {
    caption: "A click places a symbol. Another erases it.",
    says: "A click in a cell places a black dot there. A second click on the same dot erases it again.",
    grid: { kind: "square", columns: 3, rows: 2 },
    look: { ...SYMBOL, lands: "cell" },
    moves: [{ way: [[1.5, 0.5]], button: "left" }, { way: [[1.5, 0.5]], button: "left" }],
    frames: ["before", { move: 0, point: 0 }, { move: 1, point: 0 }],
  },
  {
    caption: "Drag to stamp every place you pass.",
    says: "A drag along the top row places a star in every cell it passes, and in none of the sides between them.",
    grid: { kind: "square", columns: 4, rows: 2 },
    look: { ...SYMBOL, shape: "star", size: 0.5 },
    moves: [{ way: [[0.5, 0.5], [2.5, 0.5], [3.5, 0.5]], button: "left" }],
    frames: [{ move: 0, point: 1 }, { move: 0, point: 2 }],
  },
  {
    caption: "The pointer aims arrows and chevrons.",
    says: "A chevron placed on a side points toward the cell that the pointer is in: right on the first side, left on the second.",
    grid: { kind: "square", columns: 3, rows: 2 },
    look: { ...SYMBOL, shape: "chevron" },
    moves: [{ way: [[1.1, 0.5]], button: "left" }, { way: [[1.9, 0.5]], button: "left" }],
    frames: ["before", { move: 0, point: 0 }, { move: 1, point: 0 }],
  },
  {
    caption: "R turns the next symbol one step.",
    says: "An arrow in a cell points up. After R the next arrow is turned one step, to the next corner, and points up to the right.",
    grid: { kind: "square", columns: 3, rows: 2 },
    look: { ...SYMBOL, shape: "arrow", size: 0.6, lands: "cell", aims: false },
    moves: [{ way: [[0.5, 0.5]], button: "left" }, { way: [[1.5, 0.5]], button: "none", typed: ["R"] }, { way: [[1.5, 0.5]], button: "left" }],
    frames: [{ move: 0, point: 0 }, { move: 1, key: 0 }, { move: 2, point: 0 }],
  },
  {
    caption: "A black dot replaces a white one.",
    says: "A side holds a white dot. A click there with a black dot replaces it, as two dots cannot share a side.",
    grid: { kind: "square", columns: 3, rows: 2 },
    before: symbol({ open: true }, "e:1,0,W"),
    look: SYMBOL,
    moves: [{ way: [[1.06, 0.5]], button: "left" }],
    frames: ["before", { move: 0, point: 0 }],
  },
  {
    caption: "Thermometer, wall, dot and sign share a side.",
    says: "A thermometer crosses a side that holds a wall and a black dot. A chevron placed there stands beside the dot, and both interrupt the wall.",
    grid: { kind: "square", columns: 3, rows: 2 },
    before: { ...drawn(THERMOMETER, "f:0,0 f:1,0 f:2,0"), ...marks("border", "e:1,0,W", border(INK)), ...symbol({}, "e:1,0,W") },
    look: { ...SYMBOL, shape: "chevron", size: 0.26 },
    moves: [{ way: [[1.08, 0.5]], button: "left" }],
    frames: ["before", { move: 0, point: 0 }],
  },
  {
    caption: "Ctrl keeps a second dot beside the first.",
    says: "A side holds a black dot. With Ctrl held, a click there with a white dot keeps both, side by side.",
    grid: { kind: "square", columns: 3, rows: 2 },
    before: symbol({}, "e:1,0,W"),
    look: { ...SYMBOL, open: true },
    moves: [{ way: [[1.06, 0.5]], button: "left", keys: ["Ctrl"] }],
    frames: ["before", { move: 0, point: 0 }],
  },
  {
    caption: "The right button erases any symbol.",
    says: "The top row holds a star and a red dot. The right button held across them erases both.",
    grid: { kind: "square", columns: 3, rows: 2 },
    before: { ...symbol({ shape: "star", size: 0.5 }, "f:0,0"), ...symbol({ ink: RED, size: 0.5 }, "f:1,0") },
    look: { ...SYMBOL, lands: "cell" },
    moves: [{ way: [[0.5, 0.5], [1.5, 0.5]], button: "right" }],
    frames: ["before", { move: 0, point: 1 }],
  },
  {
    caption: "Shift puts it in a cell's corner.",
    says: "With Shift held, a click near the upper left corner of a cell places a small dot on the spot there.",
    grid: { kind: "square", columns: 3, rows: 2 },
    look: { ...SYMBOL, size: 0.2 },
    moves: [{ way: [[1.2, 0.2]], button: "left", keys: ["Shift"] }],
    frames: ["before", { move: 0, point: 0 }],
  },
  {
    caption: "Alt places a symbol off the grid.",
    says: "With Alt held, a click below the grid places a star there, which belongs to no cell.",
    grid: { kind: "square", columns: 3, rows: 2 },
    look: { ...SYMBOL, shape: "star", size: 0.5 },
    moves: [{ way: [[1.1, 2.45]], button: "left", keys: ["Alt"] }],
    frames: ["before", { move: 0, point: 0 }],
  },
];

const CAGE: AreaSettings = { outline: "dashes", ink: INK, width: 0.04, label: false };
const caged = (look: AreaSettings, cells: string): AreaMark => {
  const { label: _, ...own } = look;
  return { look: own, cells: cells.split(" ") };
};

const areas: Row[] = [
  {
    caption: "Drag over cells, then type the total.",
    says: "A drag over three cells draws a dashed cage, and the caret waits in the corner of its first cell. 12 is typed there. A drag down the last column draws the next cage, which writes the 12, and 7 is typed in its corner.",
    grid: { kind: "square", columns: 4, rows: 3 },
    look: { ...CAGE, label: true },
    moves: [
      { way: [[0.5, 0.5], [1.5, 0.5], [1.5, 1.5]], button: "left", typed: ["1", "2"] },
      { way: [[3.5, 0.5], [3.5, 1.5], [3.5, 2.5]], button: "left", typed: ["7", "Enter"] },
    ],
    frames: [{ move: 0, point: 2 }, { move: 0, key: 1 }, { move: 1, point: 2 }, { move: 1, key: 1 }],
  },
  {
    caption: "Tab takes the total to another corner.",
    says: "A ringed 3 stands on the corner of a dashed cage over three cells, and its total, 14, waits clear of it. Tab takes the total to the next corner where the outer wall of the cage turns, going clockwise, and Enter writes it there. Shift and Tab goes back.",
    grid: { kind: "square", columns: 4, rows: 3 },
    before: { "text|v:1,1": { look: { ink: INK, size: 0.4, weight: 400, face: "sans", backing: "ring" }, text: "3" } },
    look: { ...CAGE, label: true },
    moves: [{ way: [[1.5, 1.5], [2.5, 1.5], [2.5, 2.5]], button: "left", typed: ["1", "4", "Tab", "Enter"] }],
    frames: [{ move: 0, key: 1 }, { move: 0, key: 2 }, { move: 0, key: 3 }],
  },
  {
    caption: "A drag out of a cage grows it.",
    says: "A dashed cage covers two cells of the top row. A drag with the same look from its second cell, out to the right and down, adds the cells it passes to that cage.",
    grid: { kind: "square", columns: 4, rows: 3 },
    before: { "area|#1": caged(CAGE, "f:0,0 f:1,0") },
    look: CAGE,
    moves: [{ way: [[1.5, 0.5], [2.5, 0.5], [2.5, 1.5]], button: "left" }],
    frames: ["before", { move: 0, point: 1 }, { move: 0, point: 2 }],
  },
  {
    caption: "A first step inside takes cells away.",
    says: "A dashed cage covers four cells. A drag from its last cell up into the cell above, still inside the cage, takes both out, and going on to the left takes that cell too.",
    grid: { kind: "square", columns: 4, rows: 3 },
    before: { "area|#1": caged(CAGE, "f:0,0 f:1,0 f:2,0 f:2,1") },
    look: CAGE,
    moves: [{ way: [[2.5, 1.5], [2.5, 0.5], [1.5, 0.5]], button: "left" }],
    frames: ["before", { move: 0, point: 1 }, { move: 0, point: 2 }],
  },
  {
    caption: "Another look takes the cells it covers.",
    says: "A red cage covers three cells of the top row. A black cage drawn from below into its middle cell takes that cell from the red one, which stays one cage in two pieces.",
    grid: { kind: "square", columns: 4, rows: 3 },
    before: { "area|#1": caged({ ...CAGE, ink: RED }, "f:0,0 f:1,0 f:2,0") },
    look: CAGE,
    moves: [{ way: [[1.5, 1.5], [1.5, 0.5]], button: "left" }],
    frames: ["before", { move: 0, point: 1 }],
  },
  {
    caption: "A region and a cage share cells.",
    says: "A dashed cage covers two cells of the second column. A navy region along the sides of the top row is drawn across it, and both stay, because their outlines are of different kinds.",
    grid: { kind: "square", columns: 4, rows: 3 },
    before: { "area|#1": caged(CAGE, "f:1,0 f:1,1") },
    look: { outline: "sides", ink: NAVY, width: 0.08, label: false },
    moves: [{ way: [[0.5, 0.5], [1.5, 0.5], [2.5, 0.5]], button: "left" }],
    frames: ["before", { move: 0, point: 2 }],
  },
  {
    caption: "Round corners over two cells make a pill.",
    says: "With round corners, a click draws a ring in one cell. Dragging on into the next cell makes it a pill over both.",
    grid: { kind: "square", columns: 4, rows: 2 },
    look: { outline: "line", ink: NAVY, width: 0.06, round: true, label: false },
    moves: [{ way: [[0.5, 0.5], [1.5, 0.5]], button: "left" }],
    frames: [{ move: 0, point: 0 }, { move: 0, point: 1 }],
  },
  {
    caption: "The right button takes cells from any area.",
    says: "A dashed cage covers the top row and a navy region the middle row. A drag with the right button down the second column takes its cell out of each of them.",
    grid: { kind: "square", columns: 3, rows: 3 },
    before: {
      "area|#1": caged(CAGE, "f:0,0 f:1,0 f:2,0"),
      "area|#2": caged({ outline: "sides", ink: NAVY, width: 0.08, label: false }, "f:0,1 f:1,1 f:2,1"),
    },
    look: CAGE,
    moves: [{ way: [[1.5, 0.5], [1.5, 1.5]], button: "right" }],
    frames: ["before", { move: 0, point: 1 }],
  },
];

const dot: SymbolLook = { shape: "dot", ink: "auto", size: 0.3 };

const select: Row[] = [
  {
    caption: "Click takes the top mark, Alt the next.",
    says: "A digit stands on a thermometer. A click takes the digit, which is on top, and an orange line goes round it. A click there with Alt held takes the thermometer below it instead.",
    grid: { kind: "square", columns: 4, rows: 3 },
    before: { ...drawn(THERMOMETER, "f:0,1 f:1,1 f:2,1 f:3,1"), ...written("5", "f:1,1") },
    moves: [{ way: [[1.6, 1.6]], button: "left" }, { way: [[1.6, 1.6]], button: "left", keys: ["Alt"] }],
    frames: ["before", { move: 0, point: 0 }, { move: 1, point: 0 }],
  },
  {
    caption: "Dragging a mark moves it by whole cells.",
    says: "A thermometer lies over three cells. It is dragged by its middle, and goes along cell by cell until it lies one cell further to the right and one further down. The digit under its way stays.",
    grid: { kind: "square", columns: 4, rows: 3 },
    before: { ...drawn(THERMOMETER, "f:0,0 f:1,0 f:1,1"), ...written("3", "f:3,0") },
    moves: [{ way: [[1.5, 0.5], [2.4, 0.7], [2.5, 1.6]], button: "left" }],
    frames: ["before", { move: 0, point: 1 }, { move: 0, point: 2 }],
  },
  {
    caption: "A drag from empty paper draws a box.",
    says: "The drag starts where nothing is, and a box follows the hand. Letting go takes the two digits whose middles lie in it, and not the third. Dragging one of them then moves both.",
    grid: { kind: "square", columns: 4, rows: 3 },
    before: { ...written("1", "f:1,0"), ...written("2", "f:1,1"), ...written("3", "f:3,1") },
    moves: [{ way: [[0.4, 0.2], [1.9, 1.8], [1.9, 1.8]], button: "left" }, { way: [[1.5, 1.5], [2.5, 2.5]], button: "left" }],
    frames: [{ move: 0, point: 1 }, { move: 0, point: 2 }, { move: 1, point: 1 }],
  },
  {
    caption: "Shift and a click add or take out.",
    says: "A click takes the first dot. With Shift held a click takes the second dot as well, and another click on the first takes it out again.",
    grid: { kind: "square", columns: 3, rows: 2 },
    before: { "symbol|e:1,0,W": dot, "symbol|e:2,1,W": dot },
    moves: [{ way: [[1, 0.5]], button: "left" }, { way: [[2, 1.5]], button: "left", keys: ["Shift"] }, { way: [[1, 0.5]], button: "left", keys: ["Shift"] }],
    frames: [{ move: 0, point: 0 }, { move: 1, point: 0 }, { move: 2, point: 0 }],
  },
  {
    caption: "Double-click edits a text, words and look.",
    says: "A double click on a black 1 puts the caret behind it. The panel shows the settings of this text, and red is chosen as its ink there. Then 2 is typed, and the text is a red 12. The other 1 stays as it was.",
    grid: { kind: "square", columns: 3, rows: 2 },
    before: written("1", "f:0,0 f:1,1"),
    moves: [{ way: [[1.5, 1.5]], button: "double" }, { way: [[1.9, 1.9]], button: "none", sets: { ink: RED }, typed: ["2"] }],
    frames: ["before", { move: 0, point: 0 }, { move: 1, key: 0 }],
  },
  {
    caption: "Double-click takes a whole border.",
    says: "A navy border turns a corner, and a red one goes on from its end. A double click on one side of the navy border takes all four of its sides, and none of the red one.",
    grid: { kind: "square", columns: 4, rows: 3 },
    before: { ...marks("border", "e:1,1,N e:2,1,N e:3,1,W e:3,2,W", border(NAVY)), ...marks("border", "e:3,2,N", border(RED)) },
    moves: [{ way: [[1.5, 1.04]], button: "double" }],
    frames: ["before", { move: 0, point: 0 }],
  },
  {
    caption: "Hold I and click to copy a look.",
    says: "A click takes a sand thermometer. With I held, a click on a thin red line of dashes gives the thermometer that look. It stays where it is, and the red line does not change.",
    grid: { kind: "square", columns: 4, rows: 3 },
    before: { ...drawn(THERMOMETER, "f:0,0 f:0,1 f:0,2"), ...drawn(DASHED, "f:2,0 f:3,0 f:3,1") },
    moves: [{ way: [[0.5, 1.5]], button: "left" }, { way: [[2.6, 0.5]], button: "left", keys: ["I"] }],
    frames: [{ move: 0, point: 0 }, { move: 1, point: 0 }],
  },
  {
    caption: "Arrows move what is selected, Delete removes it.",
    says: "A click takes a teal cell. The right arrow moves it by one cell, the down arrow moves it down, and Delete takes it away. The navy cell stays.",
    grid: { kind: "square", columns: 3, rows: 2 },
    before: { ...painted(TEAL, "f:0,0"), ...painted(NAVY, "f:2,0") },
    moves: [{ way: [[0.6, 0.6]], button: "left", typed: ["ArrowRight", "ArrowDown", "Delete"] }],
    frames: [{ move: 0, point: 0 }, { move: 0, key: 1 }, { move: 0, key: 2 }],
  },
  {
    caption: "Ctrl and a drag make a copy.",
    says: "A thermometer lies along the left column. Dragged with Ctrl held it stays where it is, and a copy goes along with the hand and lands two cells further to the right.",
    grid: { kind: "square", columns: 4, rows: 3 },
    before: drawn(THERMOMETER, "f:0,2 f:0,1 f:0,0"),
    moves: [{ way: [[0.5, 1.5], [1.4, 1.6], [2.5, 1.5]], button: "left", keys: ["Ctrl"] }],
    frames: ["before", { move: 0, point: 1 }, { move: 0, point: 2 }],
  },
  {
    caption: "Ctrl+C copies, Ctrl+V pastes at the pointer.",
    says: "A click takes a thermometer of three cells, and Ctrl+C copies it. The pointer then goes to another cell, and Ctrl+V puts the copy there: its first cell from the top left comes under the pointer.",
    grid: { kind: "square", columns: 4, rows: 3 },
    before: drawn(THERMOMETER, "f:0,0 f:1,0 f:1,1"),
    moves: [{ way: [[0.5, 0.5]], button: "left", typed: ["Ctrl+C"] }, { way: [[2.5, 1.5]], button: "none", typed: ["Ctrl+V"] }],
    frames: [{ move: 0, key: 0 }, { move: 1, key: 0 }],
  },
  {
    caption: "Page Up brings forward, Page Down sends back.",
    says: "A red line crosses a thermometer and lies over it, and a digit lies over both. A click takes the thermometer. Page Up brings it over the red line, the next thing above it. The digit still lies on top.",
    grid: { kind: "square", columns: 4, rows: 3 },
    before: { ...drawn(THERMOMETER, "f:0,1 f:1,1 f:2,1 f:3,1"), ...drawn({ ...LINE, ink: RED }, "f:2,0 f:2,1 f:2,2"), ...written("5", "f:1,1") },
    moves: [{ way: [[3.5, 1.5]], button: "left", typed: ["PageUp"] }],
    frames: ["before", { move: 0, point: 0 }, { move: 0, key: 0 }],
  },
  {
    caption: "Side by side makes room for each mark.",
    says: "A digit and an arrow lie over each other in one cell. A click takes the one on top, and Side by side is chosen in the panel. Now the arrow stands to the left of the digit.",
    grid: { kind: "square", columns: 3, rows: 2 },
    before: { "symbol|f:1,1": { shape: "arrow", ink: "auto", size: 0.5 }, ...written("3", "f:1,1") },
    moves: [{ way: [[1.5, 1.5]], button: "left" }, { way: [[1.9, 1.9]], button: "none", shares: "beside" }],
    frames: [{ move: 0, point: 0 }, { move: 1, point: 0 }],
  },
  {
    caption: "Alt moves a mark off the grid.",
    says: "A dot lies on a side. Dragged with Alt held it goes wherever the hand goes, and stays there between the places of the grid.",
    grid: { kind: "square", columns: 3, rows: 2 },
    before: { "symbol|e:1,0,W": dot },
    moves: [{ way: [[1, 0.5], [1.75, 1.2]], button: "left", keys: ["Alt"] }],
    frames: ["before", { move: 0, point: 1 }],
  },
  {
    caption: "R turns symbols and two colours.",
    says: "A click takes an arrow that points up. R turns it to the next corner of its cell, and one more R to the next side.",
    grid: { kind: "square", columns: 3, rows: 2 },
    before: { "symbol|f:1,1": { shape: "arrow", ink: "auto", size: 0.7 } },
    moves: [{ way: [[1.5, 1.5]], button: "left", typed: ["R", "R"] }],
    frames: [{ move: 0, point: 0 }, { move: 0, key: 0 }, { move: 0, key: 1 }],
  },
];

const erasing: Row[] = [
  {
    caption: "A click erases the top mark.",
    says: "A digit stands on a thermometer, over a teal cell. A click there takes the digit, which is on top. A second click takes the thermometer, the whole of it, and the cell stays teal.",
    grid: { kind: "square", columns: 4, rows: 3 },
    before: { ...painted(TEAL, "f:1,1"), ...drawn(THERMOMETER, "f:0,1 f:1,1 f:2,1 f:3,1"), ...written("5", "f:1,1") },
    moves: [{ way: [[1.6, 1.6]], button: "left" }, { way: [[1.6, 1.6]], button: "left" }],
    frames: ["before", { move: 0, point: 0 }, { move: 1, point: 0 }],
  },
  {
    caption: "A drag erases all that it passes.",
    says: "The drag goes over a teal cell with a digit, then over one side of a red border, and then over the lower half of a navy line. Those go, and the rest of the border and of the line stays.",
    grid: { kind: "square", columns: 4, rows: 3 },
    before: {
      ...painted(TEAL, "f:0,1 f:0,2"), ...written("5", "f:0,1"), ...marks("border", "e:1,0,W e:1,1,W e:1,2,W", border(RED)),
      ...drawn({ ...THERMOMETER, ink: NAVY, ends: ["none", "none"] }, "f:2,0 f:2,1 f:2,2"),
    },
    moves: [{ way: [[0.4, 1.7], [1.5, 1.8], [2.6, 1.9]], button: "left" }],
    frames: ["before", { move: 0, point: 1 }, { move: 0, point: 2 }],
  },
  {
    caption: "Backing up brings marks back.",
    says: "A drag over the top row empties the second and the third cell. Going back with the button still held brings the third cell back.",
    grid: { kind: "square", columns: 4, rows: 2 },
    before: { ...painted(TEAL, "f:1,0 f:2,0"), ...written("3", "f:1,0"), ...written("7", "f:2,0") },
    moves: [{ way: [[0.4, 0.4], [2.6, 0.4], [1.4, 0.7]], button: "left" }],
    frames: ["before", { move: 0, point: 1 }, { move: 0, point: 2 }],
  },
  {
    caption: "Kinds that are switched off stay.",
    says: "Only Fills is on in the panel. The same drag over two teal cells with digits empties the cells, and the digits stay.",
    grid: { kind: "square", columns: 4, rows: 2 },
    before: { ...painted(TEAL, "f:1,0 f:2,0"), ...written("3", "f:1,0"), ...written("7", "f:2,0") },
    look: { text: false, symbol: false, fill: true, border: false, line: false, area: false },
    moves: [{ way: [[0.4, 0.4], [3.4, 0.4]], button: "left" }],
    frames: ["before", { move: 0, point: 1 }],
  },
];

const ORANGE = "#e07a1f";

const toolsets: Row[] = [
  {
    caption: "A number takes up a ready-made tool.",
    says: "In Number grids the key 5 takes up Cage: Area with a dashed outline in Auto and a label. The navy line that Area had is gone. A drag over three cells draws the cage, and 9 is its total.",
    tool: "area",
    toolset: "Number grids",
    grid: { kind: "square", columns: 3, rows: 2 },
    look: { outline: "line", ink: NAVY, width: 0.06, label: false },
    moves: [{ way: [[0.5, 0.5], [1.5, 0.5], [1.5, 1.5]], button: "left", picks: 5, typed: ["9"] }],
    frames: ["before", { move: 0, point: 2 }, { move: 0, key: 0 }],
  },
  {
    caption: "Picture clues follows the colours of the cells.",
    says: "Two cells were painted in an own orange and nothing in navy, so in Picture clues the first cell tool paints orange instead. The key 1 takes it up, and a drag paints the bottom row.",
    tool: "fill",
    toolset: "Picture clues",
    grid: { kind: "square", columns: 3, rows: 2 },
    before: painted(ORANGE, "f:0,0 f:2,0"),
    look: { paint: TEAL },
    moves: [{ way: [[0.5, 1.5], [1.5, 1.5], [2.5, 1.5]], button: "left", picks: 1 }],
    frames: ["before", { move: 0, point: 2 }],
  },
];

const drawings: Row[] = [
  {
    caption: "X goes to End. Draw the solution there.",
    says: "Start holds the clues 2 and 3. X goes to End, which shows them as well. A drag there paints three cells navy, and the paint lies under the clue that it passes.",
    tool: "fill",
    grid: { kind: "square", columns: 4, rows: 2 },
    drawing: "start",
    before: { ...written("2", "f:1,0"), ...written("3", "f:3,1") },
    look: { paint: NAVY },
    moves: [{ way: [[0.5, 0.5], [2.5, 0.5]], button: "left", switches: "end" }],
    frames: ["before", { move: 0, point: 1 }],
  },
  {
    caption: "Correct a clue in Start. End follows.",
    says: "In End the cells around a 2 are navy. X goes back to Start, which shows the clue alone, and typing makes it 3. X goes to End again, and the clue is 3 there too.",
    tool: "text",
    grid: { kind: "square", columns: 4, rows: 2 },
    drawing: "end",
    before: written("2", "f:1,0"),
    solution: painted(NAVY, "f:0,0 f:1,0 f:2,0"),
    look: TEXT,
    moves: [{ way: [[1.7, 0.7]], button: "left", typed: ["3"], switches: "start" }, { way: [[1.7, 0.7]], button: "none", switches: "end" }],
    frames: ["before", { move: 0, key: 0 }, { move: 1, point: 0 }],
  },
  {
    caption: "Drawn in Start? Move to End takes it.",
    says: "In Start a click with Select takes a navy line of the solution. Move to End in the panel takes it to End, which shows then, with the line still selected. The clue stays in Start.",
    tool: "select",
    grid: { kind: "square", columns: 4, rows: 2 },
    drawing: "start",
    before: { ...written("3", "f:3,1"), ...drawn(LINE, "f:0,0 f:1,0 f:2,0") },
    moves: [{ way: [[1.5, 0.5]], button: "left" }, { way: [[1.5, 0.5]], button: "none", carries: true }],
    frames: [{ move: 0, point: 0 }, { move: 1, point: 0 }],
  },
  {
    caption: "Erasing in End leaves Start as it is.",
    says: "In End three cells are navy, and the middle one lies over a sand cell of Start. The right button is held across all three. The navy is gone and the sand cell is still there.",
    tool: "fill",
    grid: { kind: "square", columns: 3, rows: 2 },
    drawing: "end",
    before: painted(SAND, "f:1,0"),
    solution: painted(NAVY, "f:0,0 f:1,0 f:2,0"),
    look: { paint: NAVY },
    moves: [{ way: [[0.5, 0.5], [2.5, 0.5]], button: "right" }],
    frames: ["before", { move: 0, point: 1 }],
  },
  {
    caption: "Typing in End passes the given numbers.",
    says: "Start gives 4 in the third cell. In End, with Continue in the next place switched on, a click on the first cell and 3, 1 and 2 fill the other cells in teal. The caret passes the 4.",
    tool: "text",
    grid: { kind: "square", columns: 4, rows: 2 },
    drawing: "end",
    before: written("4", "f:2,0"),
    look: { ...CONTINUE, ink: TEAL },
    moves: [{ way: [[0.7, 0.7]], button: "left", typed: ["3", "1", "2"] }],
    frames: ["before", { move: 0, key: 1 }, { move: 0, key: 2 }],
  },
  {
    caption: "Select the star. Tick Leave out of answer.",
    says: "End holds three digits and a star. Select the star and tick Leave out of answer. The star stays in End. Play asks for just the digits.",
    tool: "select",
    grid: { kind: "square", columns: 4, rows: 1 },
    drawing: "end",
    solution: { ...written("3", "f:0,0"), ...written("1", "f:1,0"), ...written("2", "f:2,0"), ...written("★", "f:3,0") },
    moves: [{ way: [[3.5, 0.5]], button: "left" }, { way: [[3.8, 0.8]], button: "none", omit: true }],
    frames: [{ move: 0, point: 0 }, { move: 1, point: 0 }],
  },
];

/** What help is about: a tool, or the toolsets or Start and End, whose rows say which tool draws. */
export type Subject = ToolId | "toolsets" | "drawings";
export const HELP: Record<Subject, readonly Row[]> = { select, text, symbol: symbols, fill, border: tracing, line: lines, area: areas, eraser: erasing, grid: shaping, hand, toolsets, drawings };
