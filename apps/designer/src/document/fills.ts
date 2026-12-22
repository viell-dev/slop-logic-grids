/**
 * A cell has one paint at each of its slices. A fill covers a run of them, so a new one takes the slices it covers and
 * what is left of an older one stays.
 */
import type { Lattice } from "../geometry/lattice";
import { partName, readPlace, type Cell, type Place } from "../geometry/names";
import { runName, slicesFrom, slicesOf } from "../geometry/shape";
import { keyOf, placeOf, type FillMark, type Key, type Mark } from "./design";
import type { Draft, Drawing } from "./document";
import { followMarks, type Rename } from "./omissions";
import { same } from "./same";

export interface Edit { key: Key; value: Mark | undefined }
export type Look = (key: Key) => Mark | undefined;

/** A surviving run keeps the old paint on at least one of its slices. The newly painted part is a new mark. */
export function writePaint(draft: Draft, drawing: Drawing, lattice: Lattice, edits: readonly Edit[]): void {
  if (drawing === "end" && edits.length > 1 && draft.get("play", "settings")?.leftOut) {
    const moves: Rename[] = [];
    for (const { key, value } of edits) {
      if (value || !key.startsWith("fill|")) continue;
      const old = draft.get(drawing, key);
      const { slices } = slicesAt(lattice, placeOf(key));
      for (const part of edits) {
        if (part.value && same(old, part.value) && slicesAt(lattice, placeOf(part.key)).slices.some((s) => slices.includes(s))) {
          moves.push([key, part.key]);
        }
      }
    }
    followMarks(draft, drawing, moves);
  }
  for (const { key, value } of edits) draft.set(drawing, key, value);
}

/** The slices that a place of a cell covers. */
export function slicesAt(lattice: Lattice, place: Place): { cell: Cell; slices: number[]; count: number } {
  const read = readPlace(place);
  if (read?.kind !== "cell" && read?.kind !== "part") throw new Error(`A fill cannot lie on ${place}.`);
  const count = slicesOf(lattice, read.cell);
  const slices = read.kind === "cell" ? slicesFrom(0, count - 1, count) : slicesFrom(read.first, read.last, count);
  return { cell: read.cell, slices, count };
}

/** The fill on each slice of a cell, and the keys they are stored under. */
function fillsOf(read: Look, cell: Cell, count: number): { keys: Key[]; fills: (FillMark | undefined)[] } {
  const keys: Key[] = [];
  const fills = Array<FillMark | undefined>(count).fill(undefined);
  const take = (place: Place, first: number, last: number) => {
    const key = keyOf("fill", place);
    const mark = read(key) as FillMark | undefined;
    if (!mark) return;
    keys.push(key);
    for (const slice of slicesFrom(first, last, count)) fills[slice] = mark;
  };
  take(cell, 0, count - 1);
  for (let first = 0; first < count; first++) {
    for (let length = 1; length < count; length++) {
      const last = (first + length - 1) % count;
      take(partName(cell, first, last), first, last);
    }
  }
  return { keys, fills };
}

/** The fill on each slice of a cell. */
export function fillsOn(read: Look, cell: Cell, count: number): (FillMark | undefined)[] {
  // Nearly every cell that has a fill has one fill.
  const whole = read(keyOf("fill", cell)) as FillMark | undefined;
  return whole ? Array<FillMark>(count).fill(whole) : fillsOf(read, cell, count).fills;
}

/** The one fill that covers all of a place, if there is one. */
export function fillAt(read: Look, lattice: Lattice, place: Place): FillMark | undefined {
  const { cell, slices, count } = slicesAt(lattice, place);
  // Runs of equal fills are one mark, so one that covers a whole cell goes by the name of the cell.
  const whole = read(keyOf("fill", cell)) as FillMark | undefined;
  if (whole || slices.length === count) return whole;
  const { fills } = fillsOf(read, cell, count);
  const first = fills[slices[0]!];
  return first && slices.every((slice) => same(fills[slice], first)) ? first : undefined;
}

/** The key of the one fill that covers all of a place, if there is one. */
export function fillKeyAt(read: Look, lattice: Lattice, place: Place): Key | undefined {
  const { cell, slices, count } = slicesAt(lattice, place);
  return fillsOf(read, cell, count).keys.find((key) => {
    const covered = new Set(slicesAt(lattice, placeOf(key)).slices);
    return slices.every((slice) => covered.has(slice));
  });
}

/** What has to be written so that a place has this fill, or none. Runs of equal fills are always one mark. */
export function setFill(read: Look, lattice: Lattice, place: Place, fill: FillMark | undefined): Edit[] {
  const { cell, slices, count } = slicesAt(lattice, place);
  // Nearly always it is one fill on a whole cell that gets another look.
  const before = slices.length === count && fill ? read(keyOf("fill", cell)) : undefined;
  if (before) return same(before, fill) ? [] : [{ key: keyOf("fill", cell), value: fill }];
  const { keys, fills } = fillsOf(read, cell, count);
  for (const slice of slices) fills[slice] = fill;

  const edits = new Map<Key, Mark | undefined>(keys.map((key) => [key, undefined]));
  const starts = fills.flatMap((mark, i) => (mark && !same(mark, fills[(i + count - 1) % count]) ? [i] : []));
  if (!starts.length && fills[0]) starts.push(0);
  for (const first of starts) {
    let length = 1;
    while (length < count && same(fills[(first + length) % count], fills[first])) length++;
    edits.set(keyOf("fill", runName(cell, first, length, count)), fills[first]);
  }
  return [...edits].filter(([key, value]) => !same(read(key), value)).map(([key, value]) => ({ key, value }));
}
