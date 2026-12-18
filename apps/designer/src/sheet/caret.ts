/** The caret of Text as the sheet and help draw it. */
import type { TextMark } from "../document/design";
import type { DesignDocument, Drawing } from "../document/document";
import type { Target } from "../document/texts";
import { toSheet, type Field } from "../geometry/fields";
import { readPlace, type Point } from "../geometry/names";
import { pointOf } from "../geometry/shape";
import { caretShapes } from "./overlay";
import { crowdAt, sceneOf } from "./scene";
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
  const crowd = crowdAt(sceneOf(document, [drawing]), drawing, field, target.place);
  if (!mark) {
    // Beside marks on the corner of a spot the first character stands clear of them, and so does the bar before it.
    const first: TextMark = { look: { ink: "auto", size, weight: 400, face: "sans" }, text: "0" };
    const at = crowd.length ? layText(field, target.place, first, [first], undefined, crowd).at : pointOf(field.lattice, target.place);
    return { at: toSheet(field, at), height: LINE * size * field.unit };
  }
  const row = document.at(drawing, "text", target.place).map((other) => marks.get(other) as TextMark);
  const end = endOf(layText(field, target.place, mark, row, undefined, crowd), mark.look);
  return { at: toSheet(field, end.at), height: end.height * field.unit };
}

/**
 * The caret on its place, pointing the way typing goes, with its bar. A place that keeps the character written there
 * shows no bar, since nothing more is typed into it.
 */
export function caretPicture(
  document: DesignDocument,
  drawing: Drawing,
  caret: { field: Field; target: Target; heading: Point; held?: boolean },
  waits: boolean,
  size: number,
): { shapes: Shape[]; bar: Bar } {
  const { field, target, heading, held } = caret;
  const bar = caretBar(document, drawing, field, target, waits, size);
  return { shapes: caretShapes(field, target.place, heading, held ? null : bar), bar };
}
