/**
 * Marks taken from where they are and put down, as moving a selection and giving it another look do. What they land on
 * follows the same table as drawing. They are put down together, so that what stood side by side still does, and two areas
 * that share cells still do.
 */
import { readPlace, type Place } from "../geometry/names";
import { cutsSeen, writeBorder } from "./cuts";
import { keyOf, kindOf, placeOf, withLeftOut, type AreaMark, type BorderMark, type FillMark, type Key, type LineMark, type Mark, type MarkKind } from "./design";
import type { DesignDocument, Draft, Drawing } from "./document";
import { fillKeyAt, setFill, slicesAt } from "./fills";
import { lineKeys, runsThrough, writeWithout } from "./lines";
import { piecesOf } from "./pieces";
import { sameSort } from "./rules";
import { joining, keyBeside, sameSortAt } from "./together";

/** A mark with the key that says where it goes. */
export interface Placed { key: Key; mark: Mark }

/** The marks that some keys stand for, without those that are gone. */
export const placedOf = (document: DesignDocument, drawing: Drawing, keys: readonly Key[]): Placed[] =>
  keys.flatMap((key) => {
    const mark = document.get(drawing, key);
    return mark ? [{ key, mark }] : [];
  });

/** The order in which marks go, and the other way round come: a cut carries what stands on its pieces along. */
const GOES: readonly MarkKind[] = ["text", "symbol", "line", "area", "fill", "border"];
const inOrder = (a: Key, b: Key): number => GOES.indexOf(kindOf(a)) - GOES.indexOf(kindOf(b));

/** Takes marks away. Where that changes how a cell is cut, what stays on its parts follows. */
export function takeAway(document: DesignDocument, draft: Draft, drawing: Drawing, keys: readonly Key[]): void {
  for (const key of keys.toSorted(inOrder)) {
    const place = placeOf(key);
    const field = document.fields.of(place);
    if (kindOf(key) === "border" && field) writeBorder(document, draft, drawing, field.lattice, place, undefined);
    else draft.set(drawing, key, undefined);
  }
}

/**
 * Puts marks down, in place of what is the same sort there, and gives the keys they have then, in their order. A text or
 * a symbol on a part of a cell that is not cut there lands on the piece that holds it, or on the cell.
 */
export function putDown(document: DesignDocument, draft: Draft, drawing: Drawing, marks: readonly Placed[], from?: readonly Placed[]): Key[] {
  const keys = new Map<Placed, Key>();
  const coming = marks.toSorted((a, b) => inOrder(b.key, a.key));
  // A cut has to be there before what stands on its pieces.
  const [cuts, others] = [coming.filter(({ key }) => kindOf(key) === "border"), coming.filter(({ key }) => kindOf(key) !== "border")];
  for (const { key, mark } of cuts) setBorder(document, draft, drawing, key, mark as BorderMark);
  const placed = others.map((item) => ({ item, key: onPiece(document, drawing, item.key) }));
  for (const { item, key } of placed) makeRoom(document, draft, drawing, { key, mark: item.mark });
  for (const { item, key } of placed) {
    const kind = kindOf(key);
    const shares = (kind === "text" || kind === "symbol") && !numbered(key);
    const own = shares ? keyBeside(document, drawing, placeOf(key), kind) : key;
    if (kind === "fill") setPaint(document, draft, drawing, key, item.mark as FillMark);
    else draft.set(drawing, own, shares ? joining(document, drawing, placeOf(key), item.mark) : item.mark);
    keys.set(item, own);
  }
  // Fills and halves of sides that look the same become one mark, also with what was there.
  const destinations = marks.map((item) => keyNow(document, drawing, keys.get(item) ?? item.key));
  // Follow moved marks, including stacks whose keys change. Copies begin as part of the answer.
  const play = document.play;
  if (drawing === "end" && play.leftOut) {
    const before = new Set(play.leftOut);
    const after = new Set(before);
    for (const { key } of from ?? []) after.delete(key);
    for (const key of destinations) if (key) after.delete(key);
    from?.forEach(({ key }, i) => {
      const to = destinations[i];
      if (to && before.has(key)) after.add(to);
    });
    if (after.size !== before.size || play.leftOut.some((key) => !after.has(key))) {
      draft.set("play", "settings", withLeftOut(play, [...after]));
    }
  }
  return destinations.filter((key) => key !== undefined);
}

/** Gives marks another look where they are, and tells the keys they have then: fills that now look the same are one. */
export function restyled(document: DesignDocument, draft: Draft, drawing: Drawing, marks: readonly Placed[]): Key[] {
  for (const { key, mark } of marks) {
    const kind = kindOf(key);
    if (kind === "fill") setPaint(document, draft, drawing, key, mark as FillMark);
    else if (kind === "border") setBorder(document, draft, drawing, key, mark as BorderMark);
    else draft.set(drawing, key, mark);
  }
  return [...new Set(marks.flatMap(({ key }) => keyNow(document, drawing, key) ?? []))];
}

/** Whether a key has a number instead of a place, as those of lines, areas and free marks do. */
const numbered = (key: Key): boolean => placeOf(key).startsWith("#");

/** The key of the mark that a fill or a border is part of now, or the key itself. Nothing for a mark that is gone. */
export function keyNow(document: DesignDocument, drawing: Drawing, key: Key): Key | undefined {
  const marks = document.marks(drawing);
  if (marks.has(key)) return key;
  const place = placeOf(key);
  const read = readPlace(place);
  const field = document.fields.of(place);
  if (kindOf(key) === "fill") return field && fillKeyAt((one) => marks.get(one), field.lattice, place);
  const whole = read?.kind === "half" ? keyOf("border", read.side) : key;
  return marks.has(whole) ? whole : undefined;
}

function setPaint(document: DesignDocument, draft: Draft, drawing: Drawing, key: Key, mark: FillMark): void {
  const field = document.fields.of(placeOf(key));
  if (!field) return;
  for (const edit of setFill((one) => draft.get(drawing, one), field.lattice, placeOf(key), mark)) draft.set(drawing, edit.key, edit.value);
}

function setBorder(document: DesignDocument, draft: Draft, drawing: Drawing, key: Key, mark: BorderMark): void {
  const field = document.fields.of(placeOf(key));
  if (field) writeBorder(document, draft, drawing, field.lattice, placeOf(key), mark);
}

/** The key with the piece that holds its place now, for a text or a symbol on a part of a cell. */
function onPiece(document: DesignDocument, drawing: Drawing, key: Key): Key {
  const place = placeOf(key);
  const read = readPlace(place);
  const field = document.fields.of(place);
  const kind = kindOf(key);
  if ((kind !== "text" && kind !== "symbol") || !field || (read?.kind !== "part" && read?.kind !== "cell")) return key;
  const pieces: Place[] = piecesOf(field.lattice, cutsSeen(document, drawing), read.cell);
  if (read.kind === "cell" || pieces.includes(place)) return key;
  return keyOf(kind, pieces.find((piece) => slicesAt(field.lattice, piece).slices.includes(read.first)) ?? read.cell);
}

/** Takes away what a mark would replace if it were drawn where it goes. A fill replaces what it covers as it is set. */
function makeRoom(document: DesignDocument, draft: Draft, drawing: Drawing, { key, mark }: Placed): void {
  const kind = kindOf(key);
  if ((kind === "text" || kind === "symbol") && !numbered(key)) {
    for (const other of sameSortAt(document, drawing, kind, placeOf(key), mark)) draft.set(drawing, other, undefined);
  }
  if (kind === "area") {
    const { cells } = mark as AreaMark;
    const covered = new Set(cells);
    for (const [other, there] of [...document.marks(drawing)]) {
      if (kindOf(other) !== "area" || !sameSort("area", there, mark, placeOf(key))) continue;
      const left = (there as AreaMark).cells.filter((cell) => !covered.has(cell));
      if (left.length < (there as AreaMark).cells.length) draft.set(drawing, other, left.length ? { ...(there as AreaMark), cells: left } : undefined);
    }
  }
  if (kind !== "line") return;
  const line = mark as LineMark;
  const same = (other: Key) => sameSort("line", draft.get(drawing, other)!, line, placeOf(key));
  if (line.look.apart) {
    for (const other of lineKeys(document.marks(drawing))) if (same(other)) draft.set(drawing, other, undefined);
    return;
  }
  for (const run of line.runs) {
    for (const [i, stop] of run.slice(1).entries()) {
      const others = lineKeys(document.marks(drawing)).filter((other) => same(other) && runsThrough(draft.get(drawing, other) as LineMark, run[i]!, stop));
      for (const other of others) writeWithout(draft, drawing, other, run[i]!, stop, () => document.nextNumber());
    }
  }
}
