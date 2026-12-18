/** The next mark on a small bit of grid, drawn as the sheet will draw it. */
import { keyOf, type AreaMark, type Key, type LineMark, type Mark, type TextMark } from "../document/design";
import { DesignDocument } from "../document/document";
import { newDesign } from "../document/newDesign";
import type { Lattice } from "../geometry/lattice";
import type { DrawingToolId } from "../tools/toolbox";
import { pictureOf } from "../sheet/picture";
import type { Shape } from "../sheet/shapes";
import { UNIT } from "../sheet/units";

const COLUMNS = 5;
/** Half of each of two rows shows, with the line between them in the middle. */
const BETWEEN_ROWS = `0 ${0.5 * UNIT} ${COLUMNS * UNIT} ${UNIT}`;
/** The first row shows whole, for a mark that fills a cell, so that a split or a pattern shows as it will in a cell. */
const FIRST_ROW = `0 0 ${COLUMNS * UNIT} ${UNIT}`;

/** Whether the mark fills its cell, a paint or a text with a backing of the whole place, so that the sample shows a whole one. */
const fillsCell = (tool: DrawingToolId, mark: Mark) => tool === "fill" || (tool === "text" && (mark as TextMark).look.backing === "place");

/** The side between the two rows in the middle, where both show. */
const middleSide = (lattice: Lattice) => {
  const [a, b] = lattice.corners(lattice.cell(1, 2));
  return lattice.side(a!, b!)!;
};

/** Where the sample puts the next mark: on keys, or for a line, which has a number for a key, along stops. */
const KEYS: Record<DrawingToolId, (lattice: Lattice, mark: Mark) => Key[]> = {
  // A text stands on the side in the middle, where both rows show. A backing of the whole place needs a cell.
  text(lattice, mark) {
    if (fillsCell("text", mark)) return [keyOf("text", lattice.cell(0, 2))];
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
  const box = tool === "area" ? `0 0 ${COLUMNS * UNIT} ${2 * UNIT}` : fillsCell(tool, mark) ? FIRST_ROW : BETWEEN_ROWS;
  return { shapes: pictureOf(document), box };
}
