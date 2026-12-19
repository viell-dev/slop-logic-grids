/** The caret of Text as the sheet and help draw it. */
import type { TextMark } from "../document/design";
import type { DesignDocument, Drawing } from "../document/document";
import type { Target } from "../document/texts";
import { toSheet, type Field } from "../geometry/fields";
import { readPlace, type Point } from "../geometry/names";
import { pointOf } from "../geometry/shape";
import { caretShapes, type Standing } from "./overlay";
import { crowdAt, sceneOf } from "./scene";
import type { Shape } from "./shapes";
import { aroundText, endOf, layFree, layText, LINE, type Laid } from "./textShapes";

export interface Bar { at: Point; height: number }

/** How far the outline of the caret keeps from a text it goes round, in cells. */
const ROUND_TEXT = 0.07;

/** The text that the caret stands at, laid out where it is drawn, in the units of its place. */
function textAt(document: DesignDocument, drawing: Drawing, field: Field, target: Target): { laid: Laid; mark: TextMark } | null {
  const marks = document.marks(drawing);
  const key = target.key ?? document.at(drawing, "text", target.place)[0];
  const mark = key === undefined ? undefined : (marks.get(key) as TextMark | undefined);
  if (!mark) return null;
  const read = readPlace(target.place);
  if (read?.kind === "free") return { laid: layFree(mark, read.at), mark };
  const row = document.at(drawing, "text", target.place).map((other) => marks.get(other) as TextMark);
  const crowd = crowdAt(sceneOf(document, [drawing]), drawing, field, target.place);
  return { laid: layText(field, target.place, mark, row, undefined, crowd), mark };
}

/**
 * Where the next character appears, on the sheet: after the text that waits to be written, or in the middle of the place
 * with the height of a line of the next text.
 */
export function caretBar(document: DesignDocument, drawing: Drawing, field: Field, target: Target, waits: boolean, size: number): Bar {
  const read = readPlace(target.place);
  const text = waits ? textAt(document, drawing, field, target) : null;
  if (text) {
    const end = endOf(text.laid, text.mark.look);
    return read?.kind === "free" ? end : { at: toSheet(field, end.at), height: end.height * field.unit };
  }
  if (read?.kind === "free") return { at: read.at, height: size * field.unit };
  // Beside marks on the corner of a spot the first character stands clear of them, and so does the bar before it.
  const crowd = crowdAt(sceneOf(document, [drawing]), drawing, field, target.place);
  const first: TextMark = { look: { ink: "auto", size, weight: 400, face: "sans" }, text: "0" };
  const at = crowd.length ? layText(field, target.place, first, [first], undefined, crowd).at : pointOf(field.lattice, target.place);
  return { at: toSheet(field, at), height: LINE * size * field.unit };
}

/** The text at the caret as its outline goes round it. */
function standingAt(document: DesignDocument, drawing: Drawing, field: Field, target: Target): Standing | null {
  const text = textAt(document, drawing, field, target);
  if (!text) return null;
  const { laid, mark } = text;
  const turn = mark.turn ?? 0;
  if (readPlace(target.place)?.kind === "free") return { box: aroundText(laid, mark.look, ROUND_TEXT * field.unit), at: laid.at, turn };
  return { box: aroundText(laid, mark.look, ROUND_TEXT).map((p) => toSheet(field, p)), at: toSheet(field, laid.at), turn };
}

/** An empty box for two digits where a label goes, which shows better than the ring of a spot that something can be typed. */
function boxFor(document: DesignDocument, drawing: Drawing, field: Field, target: Target, size: number): Standing {
  const mark: TextMark = { look: { ink: "auto", size, weight: 400, face: "sans" }, text: "00" };
  const laid = layText(field, target.place, mark, [mark], undefined, crowdAt(sceneOf(document, [drawing]), drawing, field, target.place));
  return { box: aroundText(laid, mark.look, ROUND_TEXT).map((p) => toSheet(field, p)), at: toSheet(field, laid.at), turn: 0, empty: true };
}

/**
 * The caret on its place, pointing the way typing goes, with its bar. Once its text waits there or is written, the caret
 * goes round it, so that it can be read. A place that keeps the character written there shows no bar, since nothing more
 * is typed into it. A label goes nowhere from its place: without a heading the caret goes round the text that stands there
 * already, or shows an empty box.
 */
export function caretPicture(
  document: DesignDocument,
  drawing: Drawing,
  caret: { field: Field; target: Target; heading: Point | null; held?: boolean },
  waits: boolean,
  size: number,
): { shapes: Shape[]; bar: Bar } {
  const { field, target, heading, held } = caret;
  const bar = caretBar(document, drawing, field, target, waits, size);
  const written = waits || held || !heading ? standingAt(document, drawing, field, target) : null;
  const text = written ?? (heading ? null : boxFor(document, drawing, field, target, size));
  return { shapes: caretShapes(field, target.place, heading, held ? null : bar, text), bar };
}
