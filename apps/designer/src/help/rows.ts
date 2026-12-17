/**
 * What help shows, as data: a small grid, the way of the hand, what is held, and a caption. The frames are drawn by
 * running the tool along that way, so a row can never show something the tool no longer does.
 */
import type { BorderLook, FillLook, Key, Look, Paint } from "../document/design";
import type { Size } from "../document/newDesign";
import type { Point } from "../geometry/names";
import type { ToolId } from "../tools/toolbox";

export type Button = "left" | "right" | "middle" | "wheel";

export interface Move {
  /** Where the hand goes while a button is held. One point is a click. */
  way: readonly Point[];
  button: Button;
  keys?: readonly string[];
}

/** One picture: before anything happens, or after a move has gone as far as one of its points. */
export type Moment = "before" | { move: number; point: number };

export interface Row {
  caption: string;
  /** For people who cannot see the frames: what happens from one to the next. */
  says: string;
  grid: Size;
  /** What is drawn before anything happens. The names leave out the grid, as in `fill|f:1,0`. */
  before?: Readonly<Record<Key, Look>>;
  /** The look that the tool draws with. */
  look?: FillLook | BorderLook;
  moves: readonly Move[];
  frames: readonly Moment[];
}

const NAVY = "#22335c";
const TEAL = "#2f9c95";
const RED = "#c8452f";
const INK = "#1a2030";
const wide: Size = { kind: "square", columns: 5, rows: 3 };

/** The same look in several places. */
const marks = (kind: "fill" | "border", places: string, look: Look): Record<Key, Look> =>
  Object.fromEntries(places.split(" ").map((place) => [`${kind}|${place}`, look]));
const painted = (paint: Paint, places: string) => marks("fill", places, { paint });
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
    caption: "Cells outside the grid take paint too.",
    says: "A drag starts in the grid and goes on past its edge. The cells beyond the edge are painted as well.",
    grid: { kind: "triangle", side: 1 },
    look: { paint: NAVY },
    moves: [{ way: [[1.5, 1.2], [2.6, 1.2], [3.3, 1.2]], button: "left" }],
    frames: [{ move: 0, point: 1 }, { move: 0, point: 2 }],
  },
  {
    caption: "A cut cell is painted piece by piece.",
    says: "A cell is cut from corner to corner. A click paints the half under the pointer. A drag into the other half paints that too.",
    grid: { kind: "square", columns: 3, rows: 3 },
    before: marks("border", "r:1,1,0 r:1,1,4", border(INK, 0.04)),
    look: { paint: TEAL },
    moves: [{ way: [[1.7, 1.3]], button: "left" }, { way: [[1.7, 1.3]], button: "left" }, { way: [[1.7, 1.3], [1.3, 1.75]], button: "left" }],
    frames: ["before", { move: 0, point: 0 }, { move: 2, point: 1 }],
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

export const HELP: Record<ToolId, readonly Row[]> = { fill, border: tracing, hand };
