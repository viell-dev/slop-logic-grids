import type { Draft, Drawing, DesignDocument } from "../document/document";
import type { Edit } from "../document/fills";
import type { Mark } from "../document/design";
import type { Field } from "../geometry/fields";
import type { Place, Point } from "../geometry/names";
import type { Stroke } from "../strokes/stroke";

export type ToolId = "fill" | "hand";

/** What was held when the pointer went down. The right button erases. */
export interface Keys { erase: boolean; shift: boolean; alt: boolean; ctrl: boolean }
export const NO_KEYS: Keys = { erase: false, shift: false, alt: false, ctrl: false };

/** Where a tool works: the design, the drawing that takes the marks, and the grid under the pointer. */
export interface Ground { document: DesignDocument; drawing: Drawing; field: Field }

/** A tool that draws. It says which places it lands on, which stroke visits them and what it writes there. */
export interface DrawingTool {
  /** The place a click would take. */
  aim(ground: Ground, at: Point, keys: Keys): Place | null;
  /** What a click there would write. */
  click(ground: Ground, place: Place, keys: Keys): Edit[];
  /** Starts a drag. The first place is drawn at once when a click draws too. */
  start(ground: Ground, draft: Draft, press: Point, keys: Keys): Stroke;
  /** What the next mark looks like, for the sample in the panel. */
  sample(): Mark;
}
