import { cutsOf, pieceAt, wedgeAt, type Divides } from "../document/pieces";
import type { Lattice } from "../geometry/lattice";
import { readPlace, type Cell, type Place, type Point } from "../geometry/names";
import { depths, sidesOf, spokeEnd } from "../geometry/shape";
import type { Decide, Rewindable } from "./steps";
import { Stroke } from "./stroke";
import { cellular, remember, sideOfLine, Walk, type Boundary, type Positions } from "./walk";

/**
 * The places that Fill covers: cells, the pieces of a cut cell, and with Shift the wedge of a whole cell between its
 * centre and a side. Each counts as soon as the path is in it, so a path gets from one cell to another that only touches
 * it at a corner through a cell between them. Only a path exactly through the corner does not, and for that the stroke
 * passes the cells between itself.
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

/**
 * The cells that a path passes going exactly through a corner, from a cell to another that touches it only there: those
 * round the corner the shorter way, and of two equal ways the one with the cell whose name sorts first. The way depends
 * on the two cells alone, so the way back is the same way in reverse and takes it all back.
 */
export function cellsBetween(lattice: Lattice, from: Cell, to: Cell): Cell[] {
  const shared = lattice.corners(from).filter((corner) => lattice.corners(to).includes(corner));
  if (shared.length !== 1) return [];
  const ring = lattice.cells(shared[0]!).filter((cell) => lattice.corners(cell).length);
  const touching = (a: Cell, b: Cell) => sidesOf(lattice, a).some((side) => sidesOf(lattice, b).includes(side));
  const ways: Cell[][] = [];
  for (const first of ring.filter((cell) => touching(from, cell))) {
    // Round the corner from cell to cell, each touching the one before, until the far cell or the rim of the grid.
    const passed: Cell[] = [];
    let [before, at]: [Cell, Cell | undefined] = [from, first];
    while (at !== undefined && at !== to && passed.length < ring.length) {
      const here: Cell = at;
      passed.push(here);
      [before, at] = [here, ring.find((cell) => cell !== before && cell !== here && touching(here, cell))];
    }
    if (at === to) ways.push(passed);
  }
  const least = (cells: Cell[]) => cells.toSorted()[0]!;
  return ways.sort((a, b) => a.length - b.length || (least(a) < least(b) ? -1 : 1))[0] ?? [];
}

/**
 * Paints every cell or piece that the pointer passes, one step for each. Without `wedges` Shift makes it no finer, for a
 * tool that takes whole cells only.
 */
export function paintStroke(
  draft: Rewindable,
  lattice: Lattice,
  press: Point,
  shift: boolean,
  divides: Divides,
  paint: (place: Place, decide: Decide) => void,
  wedges = true,
  retrace: "rewind" | "keep" = "rewind",
): Stroke {
  const cell = lattice.cellAt(press);
  const walk = (fine: boolean) => new Walk(lattice, paintPlaces(lattice, divides, fine), cell ?? undefined);
  const plain = walk(false);
  return new Stroke(draft, { plain, fine: wedges ? walk(true) : plain }, press, shift, (steps, place) => {
    // Shift pressed during the drag turns it to wedges. In a cell that it took whole a wedge is that cell, so the drag
    // stays there and can still back up through it.
    const read = readPlace(place);
    const whole = read?.kind === "part" && (read.cell === steps.last || read.cell === steps.before) ? read.cell : place;
    const { last } = steps;
    // A path exactly through a corner, as a keyboard slant goes, passes the cells round it, so that one drag paints cells
    // that share sides. When rewinding, a step back takes back the last cell without filling any gaps.
    const visit = (position: Place, target: Place) => {
      if (retrace === "keep") {
        if (position !== steps.last) steps.add(position, () => paint(target, steps.decide));
      } else steps.arrive(position, () => paint(target, steps.decide));
    };
    if (last !== undefined && (retrace === "keep" || whole !== steps.before) && isCell(whole) && isCell(last)) {
      for (const cell of cellsBetween(lattice, last, whole)) visit(cell, cell);
    }
    visit(whole, place);
  }).press();
}

const isCell = (place: Place): boolean => readPlace(place)?.kind === "cell";
