import type { Draft } from "../document/document";
import { cutsOf, pieceAt, wedgeAt, type Divides } from "../document/pieces";
import type { Lattice } from "../geometry/lattice";
import { readPlace, type Cell, type Place, type Point } from "../geometry/names";
import { depths, outlineOf, spokeEnd } from "../geometry/shape";
import type { Decide } from "./steps";
import { Stroke } from "./stroke";
import { cellular, remember, sideOfLine, Walk, zeroOf, type Boundary, type Positions } from "./walk";

/** How far into a whole cell the path has to get, as a part of the cell's width. */
const INSIDE = 0.1;

/**
 * The places that Fill covers: cells, the pieces of a cut cell, and with Shift the wedge of a whole cell between its
 * centre and a side. The path has to get a little way into a whole cell, so that a diagonal drag does not catch the
 * corners beside it. A piece counts as soon as the path is in it.
 */
export function paintPlaces(lattice: Lattice, divides: Divides, fine: boolean, start: { cell: Cell; depth: number } | null): Positions {
  const shape = cellular(lattice);
  const needed = (cell: Cell) => (cell === start?.cell ? start.depth : INSIDE) * shape(cell).width;
  const cuts = remember((cell) => cutsOf(lattice, divides, cell));
  const boundaries = remember((cell): Boundary[] => {
    const { outline, centre } = shape(cell);
    const across = (spoke: number) => sideOfLine(centre, spokeEnd(outline, spoke));
    if (cuts(cell).length) return cuts(cell).map(across);
    if (fine) return outline.map((_, i) => across(2 * i));
    return outline.map((_, i) => zeroOf((p) => depths(outline, p)[i]! - needed(cell)));
  });
  return {
    boundaries,
    at(cell, p) {
      const { outline } = shape(cell);
      const depth = Math.min(...depths(outline, p));
      if (depth < 0) return null;
      if (cuts(cell).length) return pieceAt(lattice, divides, cell, p);
      if (fine) return wedgeAt(lattice, cell, p);
      return depth >= needed(cell) ? cell : null;
    },
  };
}

/** Paints every cell or piece that the pointer passes, one step for each. */
export function paintStroke(
  draft: Draft,
  lattice: Lattice,
  press: Point,
  shift: boolean,
  divides: Divides,
  paint: (place: Place, decide: Decide) => void,
): Stroke {
  const cell = lattice.cellAt(press);
  // The pressed cell counts even when it was pressed near its side, then and when the path comes back to that point.
  const depth = cell ? Math.min(...depths(outlineOf(lattice, cell), press)) / cellular(lattice)(cell).width : INSIDE;
  const start = cell ? { cell, depth: Math.min(INSIDE, depth - 0.02) } : null;
  const walk = (fine: boolean) => new Walk(lattice, paintPlaces(lattice, divides, fine, start), cell ?? undefined);
  return new Stroke(draft, { plain: walk(false), fine: walk(true) }, press, shift, (steps, place) => {
    // Shift pressed during the drag turns it to wedges. In a cell that it took whole a wedge is that cell, so the drag
    // stays there and can still back up through it.
    const read = readPlace(place);
    const whole = read?.kind === "part" && (read.cell === steps.last || read.cell === steps.before) ? read.cell : place;
    steps.arrive(whole, () => paint(place, steps.decide));
  }).press();
}
