/** The next mark on a small bit of grid, drawn as the sheet will draw it. */
import { keyOf, type AreaMark, type Key, type LineMark, type Mark, type TextMark } from "../document/design";
import { DesignDocument } from "../document/document";
import { newDesign } from "../document/newDesign";
import { SQUARE } from "../document/splits";
import type { Lattice } from "../geometry/lattice";
import { pictureOf } from "../sheet/picture";
import type { Shape } from "../sheet/shapes";
import { UNIT } from "../sheet/units";
import { areaTool } from "../tools/area";
import { fillMark } from "../tools/fill";
import { lineTool } from "../tools/line";
import { symbolMark } from "../tools/symbol";
import { textMark } from "../tools/text";
import type { DrawingToolId, Using } from "../tools/toolbox";

const COLUMNS = 5;
/** Half of each of two rows shows, with the line between them in the middle. */
const BETWEEN_ROWS = `0 ${0.5 * UNIT} ${COLUMNS * UNIT} ${UNIT}`;
/** The first row shows whole, for a mark that fills a cell, so that a split or a pattern shows as it will in a cell. */
const FIRST_ROW = `0 0 ${COLUMNS * UNIT} ${UNIT}`;

/**
 * Whether the mark needs a whole cell to show in: a paint, a text with a backing of the whole place, or one that begins at
 * the edge of its cell and runs on.
 */
const needsCell = (tool: DrawingToolId, mark: Mark) =>
  tool === "fill" || (tool === "text" && ((mark as TextMark).look.backing === "place" || (mark as TextMark).look.runsOn === true));

/** The side between the two rows in the middle, where both show. */
const middleSide = (lattice: Lattice) => {
  const [a, b] = lattice.corners(lattice.cell(1, 2));
  return lattice.side(a!, b!)!;
};

/** Where the sample puts the next mark: on keys, or for a line, which has a number for a key, along stops. */
const KEYS: Record<DrawingToolId, (lattice: Lattice, mark: Mark) => Key[]> = {
  // A text stands on the side in the middle, where both rows show, or in a cell. One that runs on has more room from the second.
  text(lattice, mark) {
    if (needsCell("text", mark)) return [keyOf("text", lattice.cell(0, (mark as TextMark).look.runsOn ? 1 : 2))];
    return [keyOf("text", middleSide(lattice))];
  },
  // A symbol stands on the side as well, where it shows how it meets the line.
  symbol: (lattice) => [keyOf("symbol", middleSide(lattice))],
  // A paint fills one whole cell in the middle of the first row.
  fill: (lattice) => [keyOf("fill", lattice.cell(0, 2))],
  border(lattice) {
    const corner = (column: number, row: number) => lattice.corners(lattice.cell(row, column))[0]!;
    const way = [corner(1, 1), corner(2, 1), corner(3, 1), corner(4, 1), corner(4, 2)];
    return way.slice(1).map((to, i) => keyOf("border", lattice.side(way[i]!, to)!));
  },
  line: () => ["line|#1"],
  area: () => ["area|#1"],
};

/** The cells of the sample area: an L over both rows, so that its corners show. */
const areaCells = (lattice: Lattice) => [lattice.cell(0, 1), lattice.cell(0, 2), lattice.cell(0, 3), lattice.cell(1, 3)];

/** The stops of the sample line: along the line between the two rows, where both its ends show. */
const lineStops = (lattice: Lattice) => [1, 2, 3, 4].map((column) => lattice.corners(lattice.cell(1, column))[0]!);

/** The next mark drawn on the sample, and the part of the sample that shows. */
export function sampleOf(tool: DrawingToolId, mark: Mark): { shapes: Shape[]; box: string } {
  const document = new DesignDocument(newDesign(
    { kind: "square", columns: COLUMNS, rows: 2 },
    { dots: false, lines: "dotted", frame: "none", paper: "#f4efe3" },
  ));
  const { lattice } = document.fields.list[0]!;
  const placed = tool === "line"
    ? ({ ...mark, runs: [lineStops(lattice)] } as LineMark)
    : tool === "area" ? ({ ...mark, cells: areaCells(lattice) } as AreaMark) : mark;
  document.edit((draft) => { for (const key of KEYS[tool](lattice, placed)) draft.set("start", key, placed); });
  // An area shows whole, over both rows.
  const box = tool === "area" ? `0 0 ${COLUMNS * UNIT} ${2 * UNIT}` : needsCell(tool, mark) ? FIRST_ROW : BETWEEN_ROWS;
  return { shapes: pictureOf(document), box };
}

const runsOn = (using: Using): boolean => using.tool === "text" && using.settings.runsOn === true;

/** The next mark of a tool with these settings. A text says what it is given. */
export function nextMark(using: Using, text = runsOn(using) ? "Long label" : "7"): Mark {
  switch (using.tool) {
    case "fill": return fillMark(using.settings, SQUARE);
    case "text": return textMark(using.settings, text);
    case "symbol": return symbolMark(using.settings);
    case "line": return lineTool(using.settings).sample();
    case "area": return areaTool(using.settings).sample();
    case "border": return { look: { ...using.settings } };
  }
}

function thumbText(using: Using): string {
  if (runsOn(using)) return "Abc";
  if (using.tool !== "text" || !using.settings.single) return "12";
  return using.settings.continues ? "A" : "5";
}

/**
 * A small picture of a ready-made tool: its next mark on one cell, on the side between two halves of cells, or over two
 * by two cells for a mark that runs from cell to cell. A text can say what it is given. A tool that writes one character
 * after the other shows a letter, and one whose texts run on shows several.
 */
export function thumbOf(using: Using, text = thumbText(using)): { shapes: Shape[]; box: string } {
  const document = new DesignDocument(newDesign({ kind: "square", columns: 2, rows: 2 }, { dots: false, lines: "dotted", frame: "none", paper: "#f4efe3" }));
  const { lattice } = document.fields.list[0]!;
  const mark = nextMark(using, text);
  const corner = (row: number, column: number, n = 0) => lattice.corners(lattice.cell(row, column))[n]!;
  const run = [lattice.cell(0, 0), lattice.cell(0, 1), lattice.cell(1, 1)];
  const onSide = using.tool === "symbol" && using.settings.lands === "side";
  const placed: Record<Key, Mark> = using.tool === "line" ? { "line|#1": { ...(mark as LineMark), runs: [run] } }
    : using.tool === "area" ? { "area|#1": { ...(mark as AreaMark), cells: run } }
    : using.tool === "border" ? Object.fromEntries([[corner(1, 0), corner(1, 1)], [corner(1, 1), corner(1, 1, 3)]].map(([a, b]) => [keyOf("border", lattice.side(a!, b!)!), mark]))
    : { [keyOf(using.tool, onSide ? lattice.side(corner(0, 1), corner(0, 1, 3))! : lattice.cell(0, 0))]: mark };
  document.edit((draft) => { for (const [key, value] of Object.entries(placed)) draft.set("start", key, value); });
  const box = ["line", "area", "border"].includes(using.tool) ? `0 0 ${2 * UNIT} ${2 * UNIT}` : onSide ? `${0.5 * UNIT} 0 ${UNIT} ${UNIT}` : `0 0 ${UNIT} ${UNIT}`;
  return { shapes: pictureOf(document), box };
}
