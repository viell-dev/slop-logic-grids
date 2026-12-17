import type { Draft } from "../document/document";
import { cutsOf, pieceAt, wedgeAt, type Divides } from "../document/pieces";
import type { Lattice } from "../geometry/lattice";
import { readPlace, type Place, type Point } from "../geometry/names";
import { depths, spokeEnd } from "../geometry/shape";
import type { Decide } from "./steps";
import { Stroke } from "./stroke";
import { cellular, remember, sideOfLine, Walk, type Boundary, type Positions } from "./walk";

/**
 * The places that Fill covers: cells, the pieces of a cut cell, and with Shift the wedge of a whole cell between its
 * centre and a side. Each counts as soon as the path is in it, so the cells of one drag share sides: a path gets from one
 * cell to another that only touches it at a corner through a cell between them, unless it goes exactly through the
 * corner, as a keyboard slant does.
 */
export function paintPlaces(lattice: Lattice, divides: Divides, fine: boolean): Positions {
  const shape = cellular(lattice);
  const cuts = remember((cell) => cutsOf(lattice, divides, cell));
  const boundaries = remember((cell): Boundary[] => {
    const { outline, centre } = shape(cell);
    const across = (spoke: number) => sideOfLine(centre, spokeEnd(outline, spoke));
    if (cuts(cell).length) return cuts(cell).map(across);
    if (fine) return outline.map((_, i) => across(2 * i));
    // The rim of a whole cell is the only boundary in it, and the walk finds that.
    return [];
  });
  return {
    boundaries,
    at(cell, p) {
      const { outline } = shape(cell);
      const depth = Math.min(...depths(outline, p));
      if (depth < 0) return null;
      if (cuts(cell).length) return pieceAt(lattice, divides, cell, p);
      if (fine) return wedgeAt(lattice, cell, p);
      return cell;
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
  const walk = (fine: boolean) => new Walk(lattice, paintPlaces(lattice, divides, fine), cell ?? undefined);
  return new Stroke(draft, { plain: walk(false), fine: walk(true) }, press, shift, (steps, place) => {
    // Shift pressed during the drag turns it to wedges. In a cell that it took whole a wedge is that cell, so the drag
    // stays there and can still back up through it.
    const read = readPlace(place);
    const whole = read?.kind === "part" && (read.cell === steps.last || read.cell === steps.before) ? read.cell : place;
    steps.arrive(whole, () => paint(place, steps.decide));
  }).press();
}
