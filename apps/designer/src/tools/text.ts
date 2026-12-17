import type { TextLook, TextMark } from "../document/design";
import { cutsIn, type Divides } from "../document/pieces";
import { eraseText } from "../document/texts";
import { toSheet } from "../geometry/fields";
import { freeName, readPlace, type Place, type Point } from "../geometry/names";
import { pointOf } from "../geometry/shape";
import { Stroke } from "../strokes/stroke";
import type { Rewindable } from "../strokes/steps";
import { Walk } from "../strokes/walk";
import { arrowPlace, textPlaces, type Lands } from "./places";
import type { DrawingTool, Ground, Keys } from "./tool";

/** What Text writes with: the look of the next text, where it lands, how it is turned, and one character per place. */
export interface TextSettings extends TextLook {
  lands: Lands;
  turn: number;
  single: boolean;
}

export const textLook = ({ ink, size, weight, face, backing, backingPaint }: TextSettings): TextLook =>
  ({ ink, size, weight, face, ...(backing ? { backing, ...(backingPaint !== undefined && backing !== "halo" && backing !== "ring" ? { backingPaint } : {}) } : {}) });

/** The next text with these settings. */
export const textMark = (settings: TextSettings, text: string): TextMark =>
  ({ look: textLook(settings), text, ...(settings.turn ? { turn: settings.turn } : {}) });

/** The tool that writes. A press does not draw: it puts the caret there, and the keys write. */
export interface TextTool extends DrawingTool {
  /** The cuts that make pieces, also those of Start while End is drawn. */
  divides(ground: Ground): Divides;
  /** A drag that picks the places it passes, for typing into all of them. Backing up drops them again. */
  pick(ground: Ground, press: Point, keys: Keys): { stroke: Stroke; picked: Place[] };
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
    new Walk(ground.field.lattice, textPlaces(ground.field.lattice, divides(ground), settings.lands, shift), ground.field.lattice.cellAt(press) ?? undefined);
  const stroke = (ground: Ground, changes: Rewindable, press: Point, keys: Keys, visit: (place: Place) => void) => {
    const walks = walk(ground, press);
    let sort: string | undefined;
    return new Stroke(changes, { plain: walks(false), fine: walks(true) }, press, keys.shift, (steps, place) => {
      // A drag works on places of the sort where it starts, so one over cells passes the sides between them by.
      sort ??= sortOf(place);
      if (sortOf(place) === sort) steps.arrive(place, () => visit(place));
    }).press();
  };

  return {
    divides,
    aim(ground, at, keys) {
      if (keys.alt) return freeName(toSheet(ground.field, at));
      const cell = ground.field.lattice.nearest(at);
      return cell && textPlaces(ground.field.lattice, divides(ground), settings.lands, keys.shift).at(cell, at);
    },
    // A click puts the caret there, and the caret shows where typing goes.
    click: () => [],
    // Only the right button changes the design with a drag: it takes away one text at each place it passes. The left
    // button picks places to type into instead, which `pick` does, and changes nothing here.
    start(ground, draft, press, keys) {
      return stroke(ground, draft, press, keys, (place) => {
        if (keys.erase) eraseText(ground.document, draft, ground.drawing, place);
      });
    },
    pick(ground, press, keys) {
      const picked: Place[] = [];
      const list: Rewindable = {
        get length() { return picked.length; },
        rewind: (length) => { picked.length = length; },
      };
      return { stroke: stroke(ground, list, press, keys, (place) => picked.push(place)), picked };
    },
    sample: () => textMark(settings, "7"),
    cursor: {
      near(ground, at) {
        const cell = ground.field.lattice.nearest(at);
        return cell && textPlaces(ground.field.lattice, divides(ground), settings.lands, false).at(cell, at);
      },
      point: ({ field }, place) => pointOf(field.lattice, place),
      next: (ground, place, way) => arrowPlace(ground.field, divides(ground), place, way),
    },
    traces: false,
  };
}
