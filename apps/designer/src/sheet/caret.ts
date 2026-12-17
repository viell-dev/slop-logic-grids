/** The caret of Text as the sheet and help draw it. */
import type { TextMark } from "../document/design";
import type { DesignDocument, Drawing } from "../document/document";
import type { Target } from "../document/texts";
import { toSheet, type Field } from "../geometry/fields";
import { readPlace, type Place, type Point } from "../geometry/names";
import { pointOf } from "../geometry/shape";
import { caretShapes } from "./overlay";
import type { Shape } from "./shapes";
import { endOf, layFree, layText, LINE } from "./textShapes";

export interface Bar { at: Point; height: number }

/**
 * Where the next character appears, on the sheet: after the text that waits to be written, or in the middle of the place
 * with the height of a line of the next text.
 */
export function caretBar(document: DesignDocument, drawing: Drawing, field: Field, target: Target, waits: boolean, size: number): Bar {
  const marks = document.marks(drawing);
  const read = readPlace(target.place);
  const key = target.key ?? document.at(drawing, "text", target.place)[0];
  const mark = waits && key !== undefined ? (marks.get(key) as TextMark | undefined) : undefined;
  if (read?.kind === "free") return mark ? endOf(layFree(mark, read.at), mark.look) : { at: read.at, height: size * field.unit };
  if (!mark) return { at: toSheet(field, pointOf(field.lattice, target.place)), height: LINE * size * field.unit };
  const row = document.at(drawing, "text", target.place).map((other) => marks.get(other) as TextMark);
  const end = endOf(layText(field, target.place, mark, row), mark.look);
  return { at: toSheet(field, end.at), height: end.height * field.unit };
}

/** The caret on its places, pointing the way typing goes, with its bar at the first place. */
export function caretPicture(
  document: DesignDocument,
  drawing: Drawing,
  caret: { field: Field; targets: readonly Target[]; heading: Point },
  waits: boolean,
  size: number,
): { shapes: Shape[]; bar: Bar } {
  const { field, targets, heading } = caret;
  const bar = caretBar(document, drawing, field, targets[0]!, waits, size);
  const places: Place[] = targets.map(({ place }) => place);
  return { shapes: caretShapes(field, places, heading, bar), bar };
}
