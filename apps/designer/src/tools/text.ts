import type { TextLook, TextMark } from "../document/design";
import { cutsIn, type Divides } from "../document/pieces";
import { FACING, paintOn, SQUARE, turnedFacing } from "../document/splits";
import { landing } from "../document/stacks";
import { eraseText } from "../document/texts";
import { toSheet } from "../geometry/fields";
import type { Lattice } from "../geometry/lattice";
import { freeName, readPlace, type Place, type Point } from "../geometry/names";
import { outlineOf, pointOf } from "../geometry/shape";
import { Stroke } from "../strokes/stroke";
import { Walk } from "../strokes/walk";
import { arrowPlace, landingPlaces, type Lands } from "./places";
import type { DrawingTool, Ground } from "./tool";

/**
 * What Text writes with: the look of the next text, where it lands, how it is turned, one character per place, and
 * whether typing continues in the next place or the caret stays where a click put it. A backing of two colours faces
 * as Fill's do.
 */
export interface TextSettings extends TextLook {
  lands: Lands;
  turn: number;
  single: boolean;
  continues: boolean;
  facing?: number;
}

export const textLook = ({ ink, size, weight, face, backing, backingPaint }: TextSettings): TextLook =>
  ({ ink, size, weight, face, ...(backing ? { backing, ...(backingPaint !== undefined && backing !== "halo" && backing !== "ring" ? { backingPaint } : {}) } : {}) });

/**
 * The next text with these settings. A backing of two colours is split on the outline of the text's cell, or of a
 * square where it stands in none, and `from` says where.
 */
export function textMark(settings: TextSettings, text: string, outline: readonly Point[] = SQUARE): TextMark {
  const look = textLook(settings);
  const { paint, from } = look.backingPaint === undefined ? { paint: undefined } : paintOn(look.backingPaint, outline, settings.facing ?? FACING);
  return { look: paint === undefined ? look : { ...look, backingPaint: paint }, text, ...(settings.turn ? { turn: settings.turn } : {}), ...(from ? { from } : {}) };
}

/** What a backing of two colours is split on at a place: the cell the place is in, or a square. */
export function backingOutline(lattice: Lattice, place: Place): readonly Point[] {
  const read = readPlace(place);
  return read && "cell" in read ? outlineOf(lattice, read.cell) : SQUARE;
}

/** The way a backing of two colours faces after R at a place. */
export const turnedBacking = (settings: TextSettings, lattice: Lattice, place: Place | null, back: boolean): number =>
  turnedFacing(place === null ? SQUARE : backingOutline(lattice, place), settings.facing ?? FACING, back);

/** The tool that writes. A click does not draw: it puts the caret there, and the keys write. */
export interface TextTool extends DrawingTool {
  /** The cuts that make pieces, also those of Start while End is drawn. */
  divides(ground: Ground): Divides;
}

/** Cells and their pieces are one sort of place. Sides, corners and spots are each another. */
const sortOf = (place: Place): string | undefined => {
  const kind = readPlace(place)?.kind;
  return kind === "part" ? "cell" : kind;
};

export function textTool(settings: TextSettings): TextTool {
  const divides = ({ document, drawing }: Ground): Divides =>
    cutsIn(drawing === "end" ? [document.marks("start"), document.marks("end")] : [document.marks("start")]);
  const walk = (ground: Ground, press: Point) => (shift: boolean) =>
    new Walk(ground.field.lattice, landingPlaces(ground.field.lattice, divides(ground), settings.lands, shift), ground.field.lattice.cellAt(press) ?? undefined);

  return {
    divides,
    aim(ground, at, keys) {
      if (keys.alt) return freeName(toSheet(ground.field, at));
      const cell = ground.field.lattice.nearest(at);
      const place = cell && landingPlaces(ground.field.lattice, divides(ground), settings.lands, keys.shift).at(cell, at);
      return place && landing(ground.document, ground.field, place);
    },
    // A click puts the caret there, and the caret shows where typing goes.
    click: () => [],
    // Only the right button changes the design with a drag: it takes away one text at each place it passes, of the sort
    // where it starts, so one over cells passes the sides between them by. The left button puts the caret down instead.
    start(ground, draft, press, keys) {
      const walks = walk(ground, press);
      let sort: string | undefined;
      return new Stroke(draft, { plain: walks(false), fine: walks(true) }, press, keys.shift, (steps, place) => {
        sort ??= sortOf(place);
        if (keys.erase && sortOf(place) === sort) steps.arrive(place, () => eraseText(ground.document, draft, ground.drawing, place));
      }).press();
    },
    sample: () => textMark(settings, "7"),
    cursor: {
      near(ground, at) {
        const cell = ground.field.lattice.nearest(at);
        return cell && landingPlaces(ground.field.lattice, divides(ground), settings.lands, false).at(cell, at);
      },
      point: ({ field }, place) => pointOf(field.lattice, place),
      next: (ground, place, way) => arrowPlace(ground.field, divides(ground), place, way),
    },
    traces: false,
  };
}
