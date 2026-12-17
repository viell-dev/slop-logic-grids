/**
 * What help shows, as data: a small grid, the way of the hand, what is held, and a caption. The frames are drawn by
 * running the tool along that way, so a row can never show something the tool no longer does.
 */
import type { Paint } from "../document/design";
import type { Size } from "../document/newDesign";
import type { Point } from "../geometry/names";
import type { ToolId } from "../tools/tool";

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
  /** Cells that are painted before anything happens, by line and position. */
  painted?: readonly [line: number, at: number, paint: Paint][];
  paint?: Paint;
  moves: readonly Move[];
  frames: readonly Moment[];
}

const NAVY = "#22335c";
const TEAL = "#2f9c95";
const RED = "#c8452f";
const wide: Size = { kind: "square", columns: 5, rows: 3 };

const fill: Row[] = [
  {
    caption: "Drag over cells to paint them.",
    says: "The left button is held from the first cell to the fourth. Every cell on the way is navy, also around the corner.",
    grid: wide,
    paint: NAVY,
    moves: [{ way: [[0.5, 1.5], [3.4, 1.5], [3.5, 2.6]], button: "left" }],
    frames: [{ move: 0, point: 1 }, { move: 0, point: 2 }],
  },
  {
    caption: "A click paints one cell or clears it.",
    says: "A click on an empty cell makes it navy. A click on the navy cell empties it again.",
    grid: { kind: "square", columns: 3, rows: 3 },
    paint: NAVY,
    moves: [{ way: [[1.6, 1.6]], button: "left" }, { way: [[1.6, 1.6]], button: "left" }],
    frames: ["before", { move: 0, point: 0 }, { move: 1, point: 0 }],
  },
  {
    caption: "Backing up puts back what was underneath.",
    says: "The third cell is teal. A drag over the row makes it navy. Going back one cell with the button still held makes the third cell teal again.",
    grid: { kind: "square", columns: 3, rows: 2 },
    painted: [[0, 2, TEAL]],
    paint: NAVY,
    moves: [{ way: [[0.4, 0.4], [2.7, 0.4], [1.5, 0.7]], button: "left" }],
    frames: ["before", { move: 0, point: 1 }, { move: 0, point: 2 }],
  },
  {
    caption: "The first cell decides: erase, repaint or paint.",
    says: "The paint is navy. A drag that starts on navy erases the row. One that starts on teal makes the teal row navy. One that starts on an empty cell paints.",
    grid: { kind: "square", columns: 4, rows: 3 },
    painted: [0, 1, 2, 3].flatMap((at) => [[0, at, NAVY], [1, at, TEAL]] as [number, number, Paint][]),
    paint: NAVY,
    moves: [0.5, 1.5, 2.5].map((y) => ({ way: [[0.5, y], [3.5, y]], button: "left" })),
    frames: ["before", { move: 0, point: 1 }, { move: 1, point: 1 }, { move: 2, point: 1 }],
  },
  {
    caption: "The right button erases any colour.",
    says: "The right button is held across a navy, a teal and a red cell. All three are empty afterwards.",
    grid: { kind: "square", columns: 3, rows: 2 },
    painted: [[0, 0, NAVY], [0, 1, TEAL], [0, 2, RED], [1, 1, NAVY]],
    paint: NAVY,
    moves: [{ way: [[0.4, 0.5], [1.5, 0.5], [2.6, 0.5]], button: "right" }],
    frames: ["before", { move: 0, point: 1 }, { move: 0, point: 2 }],
  },
  {
    caption: "Cells outside the grid take paint too.",
    says: "A drag starts in the grid and goes on past its edge. The cells beyond the edge are painted as well.",
    grid: { kind: "triangle", side: 1 },
    paint: NAVY,
    moves: [{ way: [[1.5, 1.2], [2.6, 1.2], [3.3, 1.2]], button: "left" }],
    frames: [{ move: 0, point: 1 }, { move: 0, point: 2 }],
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

export const HELP: Record<ToolId, readonly Row[]> = { fill, hand };
