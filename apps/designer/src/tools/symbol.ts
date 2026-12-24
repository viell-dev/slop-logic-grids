/**
 * The tool that places symbols: drawn shapes, characters and small blocks. It lands where Text lands, and on a side or
 * a corner a symbol stands beside the texts and other symbols there. Arrows and chevrons can aim with the pointer.
 */
import type { SymbolLook, SymbolMark } from "../document/design";
import { cutsSeen } from "../document/cuts";
import { eraseLast, putOn, puttingOn } from "../document/together";
import { toSheet, type Field } from "../geometry/fields";
import type { Lattice } from "../geometry/lattice";
import { freeName, readPlace, type Place, type Point } from "../geometry/names";
import { add, dot, outlineOf, pointOf, scale, sidesOf, subtract } from "../geometry/shape";
import { shapeKind, storedTurn } from "../document/symbols";
import { bearing } from "../sheet/symbolShapes";
import type { Decide, Rewindable } from "../strokes/steps";
import { Stroke, type Walks } from "../strokes/stroke";
import { Walk } from "../strokes/walk";
import { arrowPlace, landingPlaces, landsFree, shiftedPlace, type Lands } from "./places";
import type { DrawingTool, Ground, Keys } from "./tool";

/**
 * What Symbol draws with: the look of the next symbol, where it lands, its turn in degrees clockwise, and whether the
 * pointer aims an arrow or a chevron. While it aims, the turn is added to the way it aims.
 */
export interface SymbolSettings extends SymbolLook {
  lands: Lands;
  turn: number;
  aims: boolean;
}

/** The look of the next symbol. Interrupting the line beneath is what a symbol does unless it says otherwise. */
export const symbolLook = ({ shape, ink, size, open, line }: SymbolSettings): SymbolLook =>
  ({ shape, ink, size, ...(open ? { open: true as const } : {}), ...(line && line !== "cut" ? { line } : {}) });

/** The next symbol, turned as the settings say. */
export function symbolMark(settings: SymbolSettings, turn = settings.turn): SymbolMark {
  const stored = storedTurn(settings.shape, turn);
  return { look: symbolLook(settings), ...(stored ? { turn: stored } : {}) };
}

/** How far R turns a symbol: to the next corner or middle of a side of its cell, and round on a side. */
export function turnStep({ lattice, cells }: Field, place: Place | null): number {
  const read = place === null ? null : readPlace(place);
  if (read?.kind === "side") return 180;
  const cell = read && "cell" in read ? read.cell
    : read?.kind === "corner" ? lattice.cells(place!).find((one) => lattice.corners(one).length)
    : [...cells][0];
  return 360 / (2 * ((cell && lattice.corners(cell).length) || 4));
}

export interface SymbolTool extends DrawingTool {
  /** How far R turns the next symbol on a place, or where none is known. */
  step(ground: Ground, place: Place | null): number;
}

/** Cells and their pieces are one sort of place. Sides, corners and spots are each another. */
const sortOf = (place: Place): string | undefined => {
  const kind = readPlace(place)?.kind;
  return kind === "part" ? "cell" : kind;
};

const unit = (p: Point): Point => scale(p, 1 / Math.hypot(...p));

/** A symbol stroke keeps the sort of place it started on, in Play as in the designer. */
export function symbolStroke(
  draft: Rewindable, walks: Walks, press: Point, shift: boolean, draw: (place: Place, decide: Decide) => void,
): Stroke {
  let sort: string | undefined;
  return new Stroke(draft, walks, press, shift, (steps, place) => {
    sort ??= sortOf(place);
    if (sortOf(place) === sort) steps.arrive(place, () => draw(place, steps.decide));
  });
}

/** The ways a symbol on a place can aim: across a side, or to the corners and the middles of the sides around. */
function waysFrom(lattice: Lattice, place: Place): Point[] {
  const read = readPlace(place);
  if (!read || read.kind === "free" || read.kind === "half" || read.kind === "spoke") return [];
  if (read.kind === "side") {
    const [a, b] = lattice.ends(place).map((corner) => pointOf(lattice, corner)) as [Point, Point];
    const [x, y] = unit(subtract(b, a));
    return [[-y, x], [y, -x]];
  }
  const from = pointOf(lattice, place);
  if (read.kind === "corner") {
    // The cells around the corner, and the other ends of the sides that meet there.
    const cells = lattice.cells(place).filter((cell) => lattice.corners(cell).length);
    const ends = cells.flatMap((cell) => sidesOf(lattice, cell).map((side) => lattice.ends(side)))
      .filter((pair) => pair.includes(place)).map(([a, b]) => (a === place ? b : a));
    return [...cells, ...new Set(ends)].map((other) => unit(subtract(pointOf(lattice, other), from)));
  }
  // In a cell, a piece or a spot, the corners and the middles of the sides seen from the centre of the cell.
  const outline = outlineOf(lattice, read.cell);
  const centre = pointOf(lattice, read.cell);
  return outline.flatMap((corner, i) => [corner, scale(add(corner, outline[(i + 1) % outline.length]!), 0.5)])
    .map((p) => unit(subtract(p, centre)));
}

export function symbolTool(settings: SymbolSettings): SymbolTool {
  const divides = ({ document, drawing }: Ground) => cutsSeen(document, drawing);
  const walk = (ground: Ground, press: Point) => (shift: boolean) => new Walk(
    ground.field.lattice, landingPlaces(ground.field.lattice, divides(ground), settings.lands, shift), ground.field.lattice.cellAt(press) ?? undefined,
  );
  const isFree = (keys: Keys) => landsFree(settings.lands, keys);
  const aim = (ground: Ground, at: Point, keys: Keys): Place | null => {
    if (isFree(keys)) return freeName(toSheet(ground.field, at));
    const cell = ground.field.lattice.nearest(at);
    return cell && landingPlaces(ground.field.lattice, divides(ground), settings.lands, keys.shift).at(cell, at);
  };
  /** The next symbol on a place with the pointer at a point. An arrow or a chevron aims at the corner or side it is nearest. */
  const next = (ground: Ground, place: Place, at: Point): SymbolMark => {
    if (!settings.aims || !shapeKind(settings.shape)?.aims) return symbolMark(settings);
    const { lattice } = ground.field;
    const off = subtract(at, pointOf(lattice, place));
    if (Math.hypot(...off) < 1e-9) return symbolMark(settings);
    const ways = waysFrom(lattice, place);
    const best = ways.reduce<Point | null>((most, way) => (most === null || dot(way, off) > dot(most, off) + 1e-9 ? way : most), null);
    return symbolMark(settings, best ? bearing(best) + settings.turn : settings.turn);
  };

  /** A free symbol is measured on the sheet and keeps the size it would have on the grid it was placed over. */
  const free = (ground: Ground, mark: SymbolMark): SymbolMark => ({ ...mark, look: { ...mark.look, size: mark.look.size * ground.field.unit } });

  return {
    aim,
    click(ground, place, keys, at) {
      const mark = isFree(keys) ? free(ground, next(ground, place, at)) : next(ground, place, at);
      const { document, drawing } = ground;
      if (keys.erase) return eraseLast(document, drawing, "symbol", place);
      return putOn(document, drawing, "symbol", place, mark, puttingOn(document, drawing, "symbol", place, mark, keys.ctrl), () => 0);
    },
    // A drag stamps every place of the sort where it starts, all turned as the first one. One that lands free is placed once,
    // where the drag starts. The right button takes the last symbol away from each place.
    start(ground, draft, press, keys) {
      const { document, drawing } = ground;
      const first = aim(ground, press, keys);
      const mark = first === null ? symbolMark(settings) : next(ground, first, press);
      const stroke = symbolStroke(draft, { plain: walk(ground, press)(false), fine: walk(ground, press)(true) }, press, keys.shift, (place, decide) => {
        if (isFree(keys) && !keys.erase) return;
        const edits = keys.erase
          ? eraseLast(document, drawing, "symbol", place)
          : putOn(document, drawing, "symbol", place, mark, decide(() => puttingOn(document, drawing, "symbol", place, mark, keys.ctrl)));
        for (const { key, value } of edits) draft.set(drawing, key, value);
      });
      if (isFree(keys) && first !== null && !keys.erase) {
        for (const { key, value } of putOn(document, drawing, "symbol", first, free(ground, mark), "draw")) draft.set(drawing, key, value);
      }
      return stroke.press();
    },
    sample: () => symbolMark(settings),
    cursor: {
      near(ground, at) {
        const cell = ground.field.lattice.nearest(at);
        return cell && landingPlaces(ground.field.lattice, divides(ground), settings.lands, false).at(cell, at);
      },
      point: ({ field }, place) => pointOf(field.lattice, place),
      next: (ground, place, way, shift) => (shift ? shiftedPlace : arrowPlace)(ground.field, divides(ground), place, way),
    },
    traces: false,
    step: ({ field }, place) => turnStep(field, place),
  };
}
