/** The next mark on a small bit of grid, drawn as the sheet will draw it. */
import { keyOf, type Key, type Mark } from "../document/design";
import { DesignDocument } from "../document/document";
import { newDesign } from "../document/newDesign";
import type { Lattice } from "../geometry/lattice";
import type { DrawingToolId } from "../tools/toolbox";
import { pictureOf } from "../sheet/picture";
import type { Shape } from "../sheet/shapes";
import { UNIT } from "../sheet/units";

const COLUMNS = 5;
/** Half of each of two rows shows, with the line between them in the middle. */
export const SAMPLE_BOX = `0 ${0.5 * UNIT} ${COLUMNS * UNIT} ${UNIT}`;

const KEYS: Record<DrawingToolId, (lattice: Lattice) => Key[]> = {
  // A text stands on the side in the middle, where both rows show.
  text(lattice) {
    const [a, b] = lattice.corners(lattice.cell(1, 2));
    return [keyOf("text", lattice.side(a!, b!)!)];
  },
  fill: (lattice) => [0, 1].map((row) => keyOf("fill", lattice.cell(row, 2))),
  border(lattice) {
    const corner = (column: number, row: number) => lattice.corners(lattice.cell(row, column))[0]!;
    const way = [corner(1, 1), corner(2, 1), corner(3, 1), corner(4, 1), corner(4, 2)];
    return way.slice(1).map((to, i) => keyOf("border", lattice.side(way[i]!, to)!));
  },
};

export function sampleShapes(tool: DrawingToolId, mark: Mark): Shape[] {
  const document = new DesignDocument(newDesign(
    { kind: "square", columns: COLUMNS, rows: 2 },
    { dots: false, lines: "dotted", frame: "none", paper: "#f4efe3" },
  ));
  document.edit((draft) => { for (const key of KEYS[tool](document.fields.list[0]!.lattice)) draft.set("start", key, mark); });
  return pictureOf(document);
}
