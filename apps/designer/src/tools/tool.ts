import type { Draft, Drawing, DesignDocument } from "../document/document";
import type { Edit } from "../document/fills";
import type { Mark } from "../document/design";
import type { Field } from "../geometry/fields";
import type { Place, Point } from "../geometry/names";
import type { Stroke } from "../strokes/stroke";

/** What was held when the pointer went down. The right button erases. */
export interface Keys { erase: boolean; shift: boolean; alt: boolean; ctrl: boolean }
export const NO_KEYS: Keys = { erase: false, shift: false, alt: false, ctrl: false };

/**
 * Where a tool works: the design, the drawing that takes the marks, and the grid under the pointer. `pixel` is the size
 * of a pixel of the screen in cells of that grid, for handles that the pointer has to hit.
 */
export interface Ground { document: DesignDocument; drawing: Drawing; field: Field; pixel?: number }

/**
 * A tool that works on a grid with the pointer and the keyboard's cursor. It says which places it lands on, and which
 * stroke a press starts.
 */
export interface PointerTool {
  /** The place under the pointer that the tool would land on. */
  aim(ground: Ground, at: Point, keys: Keys): Place | null;
  /** What a click there would write, with the pointer at a point of the grid. Empty when a click draws nothing. */
  click(ground: Ground, place: Place, keys: Keys, at: Point): Edit[];
  /**
   * Starts a drag that changes the design. The first place is drawn at once when a click draws too. A tool whose left
   * button does something else, as Text's picks places to type into, changes nothing here without the right button.
   */
  start(ground: Ground, draft: Draft, press: Point, keys: Keys): Stroke;
  /** Where the keyboard's cursor can stand. */
  cursor: {
    near(ground: Ground, at: Point): Place | null;
    point(ground: Ground, place: Place): Point;
    /** The next place that way, with the finer ones too while Shift is held. */
    next(ground: Ground, place: Place, way: Point, shift: boolean): Place | null;
    /** Where the cursor stands once the design has changed under it, as undo can. Without it the place stays. */
    kept?(ground: Ground, place: Place): Place;
  };
  /**
   * Whether it goes from stop to stop, as a trace does, and not from cell to cell. Its places are then corners, sides for
   * their middles, and cells for their centres.
   */
  traces: boolean;
  /** The stops around the pointer, shown while Shift adds some. */
  stops?(ground: Ground, at: Point): { at: Point; added: boolean }[];
}

/** A tool that draws marks, which the panel shows a sample of. */
export interface DrawingTool extends PointerTool {
  /** What the next mark looks like, for the sample in the panel. */
  sample(): Mark;
}
