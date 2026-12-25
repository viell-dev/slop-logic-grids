/** The caret of Text as the sheet and help draw it. */
import type { TextLook, TextMark } from "../document/design";
import type { DesignDocument, Drawing } from "../document/document";
import type { Target } from "../document/texts";
import { toSheet, type Field } from "../geometry/fields";
import { readPlace, type Point } from "../geometry/names";
import { turnedAround } from "../geometry/shape";
import { textOnSheet } from "./markShapes";
import { caretShapes, type Bar, type Standing } from "./overlay";
import { crowdAt, sceneOf } from "./scene";
import type { Shape } from "./shapes";
import { aroundText, endOf, layText, LINE, type Laid } from "./textShapes";

/** What the next text looks like, as far as the caret goes by it. */
export interface NextText { size: number; runsOn?: true; turn?: number }

/** How far the outline of the caret keeps from a text it goes round, in cells. */
const ROUND_TEXT = 0.07;

/** The text that the caret stands at, laid out where it is drawn, in the units of its place. */
function textAt(document: DesignDocument, drawing: Drawing, target: Target): { laid: Laid; mark: TextMark } | null {
  const marks = document.marks(drawing);
  const key = target.key ?? document.at(drawing, "text", target.place)[0];
  const mark = key === undefined ? undefined : (marks.get(key) as TextMark | undefined);
  if (!mark) return null;
  const written = textOnSheet(sceneOf(document, [drawing]), key!, mark, drawing);
  return written && { laid: written.laid, mark };
}

/** A text without a colour or a face that matters. */
const plain = (text: string, { size, runsOn, turn }: NextText): TextMark =>
  ({ look: { ink: "auto", size, weight: 400, face: "sans", ...(runsOn && { runsOn }) } satisfies TextLook, text, ...(turn && { turn }) });

/**
 * Where the next character appears, on the sheet: after the text that waits to be written, or where the next text stands
 * or begins on its place, with the height of a line of it.
 */
export function caretBar(document: DesignDocument, drawing: Drawing, field: Field, target: Target, waits: boolean, next: NextText): Bar {
  const read = readPlace(target.place);
  const text = waits ? textAt(document, drawing, target) : null;
  if (text) {
    const { laid, mark: { look, turn = 0 } } = text;
    const { at, height } = endOf(laid, look);
    const end = turnedAround(laid.at, turn)(at);
    return read?.kind === "free" ? { at: end, height, turn } : { at: toSheet(field, end), height: height * field.unit, turn };
  }
  const { size, turn = 0 } = next;
  if (read?.kind === "free") return { at: read.at, height: size * field.unit, turn };
  // A text that runs on begins where one without words lies. Beside marks on the corner of a spot the first character of
  // any other stands clear of them, and so does the bar before it.
  const first = plain(next.runsOn ? "" : "0", next);
  const { at } = layText(field, target.place, first, [first], undefined, crowdAt(sceneOf(document, [drawing]), drawing, field, target.place));
  return { at: toSheet(field, at), height: LINE * size * field.unit, turn };
}

/** The text at the caret as its outline goes round it. */
function standingAt(document: DesignDocument, drawing: Drawing, field: Field, target: Target): Standing | null {
  const text = textAt(document, drawing, target);
  if (!text) return null;
  const { laid, mark } = text;
  const turn = mark.turn ?? 0;
  if (readPlace(target.place)?.kind === "free") return { box: aroundText(laid, mark.look, ROUND_TEXT * field.unit), at: laid.at, turn };
  return { box: aroundText(laid, mark.look, ROUND_TEXT).map((p) => toSheet(field, p)), at: toSheet(field, laid.at), turn };
}

/** An empty box for two digits where a label goes, which shows better than the ring of a spot that something can be typed. */
function boxFor(document: DesignDocument, drawing: Drawing, field: Field, target: Target, size: number): Standing {
  const mark = plain("00", { size });
  const laid = layText(field, target.place, mark, [mark], undefined, crowdAt(sceneOf(document, [drawing]), drawing, field, target.place));
  return { box: aroundText(laid, mark.look, ROUND_TEXT).map((p) => toSheet(field, p)), at: toSheet(field, laid.at), turn: 0, empty: true };
}

/**
 * The caret on its place, pointing the way typing goes, with its bar. Once its text waits there or is written, the caret
 * goes round it, so that it can be read. A place that keeps the character written there shows no bar, since nothing more
 * is typed into it. A label goes nowhere from its place: without a heading the caret goes round the text that stands there
 * already, or shows an empty box. A text that is `taken` as a whole is replaced by the next key, so there is no bar either.
 */
export function caretPicture(
  document: DesignDocument,
  drawing: Drawing,
  caret: { field: Field; target: Target; heading: Point | null; held?: boolean; taken?: boolean },
  waits: boolean,
  next: NextText,
): { shapes: Shape[]; bar: Bar } {
  const { field, target, heading, held, taken } = caret;
  const bar = caretBar(document, drawing, field, target, waits, next);
  const written = waits || held || !heading ? standingAt(document, drawing, field, target) : null;
  const text = written ?? (heading ? null : boxFor(document, drawing, field, target, next.size));
  return { shapes: caretShapes(field, target.place, heading, held || taken ? null : bar, text && taken ? { ...text, taken } : text), bar };
}
