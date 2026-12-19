import type { FillMark, Key, Paint, TextMark } from "../document/design";
import { fillAt, setFill, slicesAt, type Edit } from "../document/fills";
import { cutsIn, pieceAt, piecesOf, wedgeAt } from "../document/pieces";
import { startsErasing } from "../document/rules";
import { FACING, paintOn, SQUARE, turnedFacing } from "../document/splits";
import { fillsPlace, paintOf, repaint } from "../document/texts";
import { cellTowards, nearestTowards, towards } from "../geometry/arrows";
import type { Cell, Place, Point } from "../geometry/names";
import { around, middleOfSlices, outlineOf } from "../geometry/shape";
import { paintStroke } from "../strokes/paint";
import { remember } from "../strokes/walk";
import type { DrawingTool, Ground, Keys } from "./tool";

/** What Fill paints with: a paint, and for two colours the way the first one faces, in degrees clockwise from up. */
export interface FillSettings {
  paint: Paint;
  facing?: number;
}

/** The fill that a cell takes. Two colours are split as near the way they face as the cell allows. */
export function fillMark({ paint, facing = FACING }: FillSettings, outline: readonly Point[]): FillMark {
  const { paint: stored, from } = paintOn(paint, outline, facing);
  return { look: { paint: stored }, ...(from ? { from } : {}) };
}

const textAt = ({ document, drawing }: Ground, key: Key) => document.get(drawing, key) as TextMark | undefined;

/** The way two colours face after R on a cell: its next split clockwise, or back. */
export const turnedOn = ({ facing = FACING }: FillSettings, outline: readonly Point[], back: boolean): number =>
  turnedFacing(outline, facing, back);

export interface FillTool extends DrawingTool {
  /** The outline of the cell of a place, which R turns the split on. */
  outline(ground: Ground, place: Place): Point[];
}

/** A text whose backing fills its cell or piece, and which of them. */
interface Clue { key: Key; on: Place }

/**
 * Puts a paint on cells, and on the pieces that cuts make of them. Where the backing of a text fills a place, as that of a
 * clue in colour does, that is the paint of the place, so Fill changes it or takes it off and leaves the number.
 */
export function fillTool(settings: FillSettings): FillTool {
  const outline = ({ field: { lattice } }: Ground, place: Place) => outlineOf(lattice, slicesAt(lattice, place).cell);
  const next = (ground: Ground, place: Place): FillMark => fillMark(settings, outline(ground, place));
  const read = ({ document, drawing }: Ground) => {
    const marks = document.marks(drawing);
    return (key: string) => marks.get(key);
  };
  /** In End the cuts of Start count as well. */
  const cuts = ({ document, drawing }: Ground) =>
    cutsIn(drawing === "end" ? [document.marks("start"), document.marks("end")] : [document.marks("start")]);
  const pieces = (ground: Ground, cell: Cell) => piecesOf(ground.field.lattice, cuts(ground), cell);
  const cluesIn = (ground: Ground, cell: Cell): Clue[] =>
    [...new Set([cell, ...pieces(ground, cell)])].flatMap((on) =>
      ground.document.at(ground.drawing, "text", on).filter((key) => fillsPlace(key, textAt(ground, key)!)).map((key) => ({ key, on })));
  /** The clues whose paint is that of a place. A clue that fills the whole cell is that of each part of it. */
  const cluesAt = (clues: readonly Clue[], cell: Cell, place: Place) => clues.filter(({ on }) => on === place || on === cell);

  const erases = (ground: Ground, place: Place, keys: Keys) => {
    const { cell } = slicesAt(ground.field.lattice, place);
    const clue = cluesAt(cluesIn(ground, cell), cell, place).at(-1);
    const there = clue ? paintOf(textAt(ground, clue.key)!) : fillAt(read(ground), ground.field.lattice, place);
    return keys.erase || startsErasing(there, next(ground, place));
  };
  /** A drag hands over the clues that a cell had before it came, so that it does not paint under one that it has just bared. */
  const write = (ground: Ground, place: Place, erase: boolean, before?: (cell: Cell) => Clue[]): Edit[] => {
    const { cell } = slicesAt(ground.field.lattice, place);
    const fill = erase ? undefined : next(ground, place);
    const clues = cluesAt(before?.(cell) ?? cluesIn(ground, cell), cell, place);
    if (!clues.length) return setFill(read(ground), ground.field.lattice, place, fill);
    return clues.flatMap(({ key }) => {
      const text = textAt(ground, key);
      return text && fillsPlace(key, text) ? [{ key, value: repaint(text, fill) }] : [];
    });
  };

  const point = ({ field: { lattice } }: Ground, place: Place): Point => {
    const { cell, slices } = slicesAt(lattice, place);
    return middleOfSlices(outlineOf(lattice, cell), slices);
  };

  return {
    aim(ground, at, keys) {
      const { lattice } = ground.field;
      const cell = lattice.cellAt(at);
      if (!cell) return null;
      const piece = pieceAt(lattice, cuts(ground), cell, at);
      return keys.shift && piece === cell && !cluesIn(ground, cell).length ? wedgeAt(lattice, cell, at) : piece;
    },
    click: (ground, place, keys) => write(ground, place, erases(ground, place, keys)),
    start(ground, draft, press, keys) {
      const before = remember((cell: Cell) => cluesIn(ground, cell));
      return paintStroke(draft, ground.field.lattice, press, keys.shift, cuts(ground), (place, decide) => {
        const erase = decide(() => erases(ground, place, keys));
        for (const { key, value } of write(ground, place, erase, before)) draft.set(ground.drawing, key, value);
      });
    },
    sample: () => fillMark(settings, SQUARE),
    cursor: {
      near(ground, at) {
        const cell = ground.field.lattice.nearest(at);
        return cell && pieceAt(ground.field.lattice, cuts(ground), cell, at);
      },
      point,
      next(ground, place, way) {
        const { lattice } = ground.field;
        const { cell } = slicesAt(lattice, place);
        const straight = cellTowards(lattice, cell, way);
        if (place === cell && straight && pieces(ground, straight).length === 1) return straight;
        const others = [cell, ...around(lattice, cell).filter((other) => other !== cell).sort()].flatMap((other) => pieces(ground, other));
        const ahead = others.filter((other) => other !== place).map((other) => [other, point(ground, other)] as const);
        // Two arrows go to what lies most nearly their slanted way, one arrow to the nearest place more that way than not.
        return way[0] && way[1] ? towards(point(ground, place), way, ahead) : nearestTowards(point(ground, place), way, ahead);
      },
      // A piece that the cuts no longer make gives way to the one that now covers its middle.
      kept: (ground, place) => {
        const { lattice } = ground.field;
        const { cell } = slicesAt(lattice, place);
        return pieces(ground, cell).includes(place) ? place : pieceAt(lattice, cuts(ground), cell, point(ground, place));
      },
    },
    traces: false,
    outline,
  };
}
