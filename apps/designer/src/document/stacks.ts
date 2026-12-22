/**
 * Stacks of clues that make room. A clue is written in the slot where the caret is. Where typing finds no slot left, the
 * clues beyond move out by one, up to the next empty slot, and when one goes they close up. Slots trade places with all
 * that is in them, so nothing is written over, and slots that are painted alike look as they did before.
 */
import type { Field } from "../geometry/fields";
import { gridOf, onCell, readPlace, type Cell, type Place } from "../geometry/names";
import { CLUES } from "./clueBlocks";
import { keyOf, placeOf, type ClueBlock, type Key, type Mark } from "./design";
import type { DesignDocument, Draft } from "./document";
import { followMarks } from "./omissions";
import { cutsIn, piecesOf } from "./pieces";
import { reshape } from "./reshape";

/** A slot of a clue block: the line of the grid that it belongs to, and how many slots lie between it and the grid. */
export interface Slot { line: number; at: number }

/** The slot that a place is, or is a piece of. Null for any other place. */
export function slotAt(field: Field, place: Place): Slot | null {
  const read = field.clues && gridOf(place) === field.id ? readPlace(place) : null;
  if (read?.kind !== "cell" && read?.kind !== "part") return null;
  return field.lattice.position(read.cell);
}

/** Whether the clues of a clue block make room for one that is typed. */
export const shifts = (field: Field): boolean => field.block?.shifts === true;

/** Whether there is a clue in a slot: a text or a symbol, in Start or in End, on the slot or on a piece of it. */
export function hasClue(document: DesignDocument, { lattice }: Field, { line, at }: Slot): boolean {
  if (at < 0) return false;
  const cell = lattice.cell(line, at);
  const drawings = ["start", "end"] as const;
  const places = lattice.corners(cell).length ? piecesOf(lattice, cutsIn(drawings.map((drawing) => document.marks(drawing))), cell) : [cell];
  return places.some((place) => drawings.some((drawing) => (["text", "symbol"] as const).some((kind) => document.at(drawing, kind, place).length > 0)));
}

/** How many slots the clues of a line reach out, up to the first slot beyond the block. */
export function reachOf(document: DesignDocument, field: Field, line: number): number {
  let reach = field.block!.depth + 1;
  while (reach > 0 && !hasClue(document, field, { line, at: reach - 1 })) reach--;
  return reach;
}

/** A place as the clue block has it now that it may be less deep than when the place was pointed at: no further out than one slot beyond it. */
export function within(field: Field, place: Place): Place {
  const slot = slotAt(field, place);
  return slot && slot.at > field.block!.depth ? field.lattice.cell(slot.line, field.block!.depth) : place;
}

/**
 * Makes a clue block deeper, so that the slots of every line reach out that far. Null where the line would have no room
 * for them, as it would be left out then, or where a block cannot be as deep.
 */
export function deepen(document: DesignDocument, draft: Draft, field: Field, line: number, depth: number): Field | null {
  if (depth > CLUES.slots) return null;
  const { length } = draft;
  reshape(document, draft, [[field.id, { ...(document.grids.get(field.id) as ClueBlock), depth }]]);
  const deeper = document.fields.get(field.id)!;
  if (deeper.clues!.lines.includes(line)) return deeper;
  draft.rewind(length);
  return null;
}

/** The way along a line: 1 out from the grid, -1 toward it. */
export type Outward = 1 | -1;

/** A slot that was opened between clues, and the name that a place of the stack has once it is closed again. */
export interface Opened { slot: Slot; closed(place: Place): Place }

/**
 * Opens a slot for a new clue. The clues from there on move out by one, up to the first slot that has none, and where they
 * all have one the block gets deeper. Null without room for that.
 */
export function openSlot(document: DesignDocument, draft: Draft, field: Field, { line, at }: Slot): { field: Field; opened: Opened } | null {
  let last = at;
  while (hasClue(document, field, { line, at: last })) last++;
  const now = last < field.block!.depth ? field : deepen(document, draft, field, line, last + 1);
  if (!now) return null;
  moveSlot(document, draft, now, line, last, at);
  const closed = (place: Place): Place => {
    const slot = slotAt(now, place);
    return slot?.line === line && slot.at > at && slot.at <= last ? onCell(place, now.lattice.cell(line, slot.at - 1)) : place;
  };
  return { field: now, opened: { slot: { line, at }, closed } };
}

/** The slot after another one, the way that clues are read. Where the stack or the block ends, one is opened there. */
export function nextSlot(
  document: DesignDocument,
  draft: Draft,
  field: Field,
  { line, at }: Slot,
  way: Outward,
): { field: Field; slot: Slot; opened?: Opened } | null {
  const slot = { line, at: Math.max(0, at + way) };
  if (slot.at !== at && slot.at < field.block!.depth) return { field, slot };
  const made = openSlot(document, draft, field, slot);
  return made && { ...made, slot };
}

/** The first clue of a line as they are read, or null where it has none. */
export function firstClue(document: DesignDocument, field: Field, line: number, way: Outward): Slot | null {
  const reach = reachOf(document, field, line);
  for (let at = way > 0 ? 0 : reach - 1; at >= 0 && at < reach; at += way) if (hasClue(document, field, { line, at })) return { line, at };
  return null;
}

/** Closes a slot whose clue has gone: the clues beyond it move in by one, up to the next empty slot. */
export function closeSlot(document: DesignDocument, draft: Draft, field: Field, { line, at }: Slot): void {
  if (hasClue(document, field, { line, at })) return;
  let last = at;
  while (hasClue(document, field, { line, at: last + 1 })) last++;
  moveSlot(document, draft, field, line, at, last);
}

/** Closes every gap in a block: the clues of each line move up against the grid and against each other. */
export function closeGaps(document: DesignDocument, draft: Draft, field: Field): void {
  for (const line of field.clues!.lines) {
    let next = 0;
    for (let at = 0; at < field.block!.depth; at++) {
      if (hasClue(document, field, { line, at })) moveSlot(document, draft, field, line, at, next++);
    }
  }
}

/**
 * Puts a slot of a line in another place among the slots there, so that those between move by one the other way. What is
 * in a slot goes with it: its paint, its texts and symbols, also those on its spots, and the cuts through it.
 */
function moveSlot(document: DesignDocument, draft: Draft, { id, lattice }: Field, line: number, from: number, to: number): void {
  if (from === to) return;
  const step = from < to ? -1 : 1;
  const target = new Map<Cell, Cell>([[lattice.cell(line, from), lattice.cell(line, to)]]);
  for (let at = from; at !== to; at -= step) target.set(lattice.cell(line, at - step), lattice.cell(line, at));
  for (const drawing of ["start", "end"] as const) {
    const moving: [Key, Key, Mark][] = [];
    for (const [key, mark] of document.marks(drawing)) {
      const place = placeOf(key);
      if (!place.startsWith(`${id}/`)) continue;
      const read = readPlace(place);
      const cell = read && "cell" in read ? target.get(read.cell) : undefined;
      if (cell) moving.push([key, key.replace(place, () => onCell(place, cell)), mark]);
    }
    for (const [key] of moving) draft.set(drawing, key, undefined);
    for (const [, key, mark] of moving) draft.set(drawing, key, mark);
    followMarks(draft, drawing, moving.map(([from, to]) => [from, to]));
  }
}
