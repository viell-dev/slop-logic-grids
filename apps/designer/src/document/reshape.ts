/**
 * Changes to grids and clue blocks, and what happens to the marks then. Nothing that is drawn moves with a grid: a place
 * beside the grid already has a name, and the clues of a line keep theirs. Only where a side or a corner goes by another
 * name afterwards do the marks there move along, so that one line on the sheet never has two. When a grid or a clue block
 * goes, every mark that touches it goes with it. All of it is one change, in Start and in End.
 */
import type { Fields } from "../geometry/fields";
import { gridOf, halfName, readPlace, type Place } from "../geometry/names";
import { borderAt, writeBorder } from "./cuts";
import { ANSWERS, keyOf, kindOf, placeOf, type AreaMark, type BorderMark, type GridEntry, type Key, type LineMark, type Mark, type MarkKind } from "./design";
import type { DesignDocument, Draft, Drawing } from "./document";
import { followMarks, type Rename } from "./omissions";
import { keyNow } from "./placed";
import { keyBeside } from "./together";

/** Sets some grids and clue blocks, or takes them away, and lets the marks follow. */
export function reshape(document: DesignDocument, draft: Draft, entries: readonly (readonly [id: string, entry: GridEntry | undefined])[]): void {
  const changed = entries.filter(([id, entry]) => movesPlaces(document.grids.get(id), entry));
  const before = document.fields;
  for (const [id, entry] of entries) draft.set("grids", id, entry);
  if (document.play.answers && entries.some(([, entry]) => !entry)) forgetGrids(document, draft);
  if (!changed.length) return;
  // A clue block shares its names with its grid and with the other blocks of that grid.
  const owner = (id: string) => before.get(id)?.block?.of ?? document.fields.get(id)?.block?.of ?? id;
  const owners = new Set(changed.map(([id]) => owner(id)));
  const fields = [...before.list, ...document.fields.list].filter(({ id, block }) => owners.has(block?.of ?? id));
  const touched = new Set(fields.map(({ id }) => id));
  // Only where clues meet the grid or each other does a place have more than one name.
  if (!fields.some(({ block }) => block) && [...touched].every((id) => document.fields.get(id))) return;
  for (const drawing of ["start", "end"] as const) follow(document, draft, drawing, before, touched);
}

/** Grid names can be used again. Forget removed ids in the same step, returning an empty list to automatic. */
function forgetGrids(document: DesignDocument, draft: Draft) {
  const play = { ...document.play };
  let answers = { ...play.answers };
  for (const kind of ANSWERS) {
    const tool = answers[kind];
    if (!tool?.grids) continue;
    const grids = tool.grids.filter((id) => document.grids.has(id));
    if (grids.length === tool.grids.length) continue;
    const next = { ...tool };
    if (grids.length) next.grids = grids;
    else delete next.grids;
    if (Object.keys(next).length) answers = { ...answers, [kind]: next };
    else delete answers[kind];
  }
  if (Object.keys(answers).length) play.answers = answers;
  else delete play.answers;
  draft.set("play", "settings", Object.keys(play).length ? play : undefined);
}

/** Whether a change to a grid or clue block can give places another name or take them away. A new look or name does not. */
function movesPlaces(before: GridEntry | undefined, after: GridEntry | undefined): boolean {
  if (!before || !after) return before !== after;
  if (before.kind === "clues" || after.kind === "clues") {
    const shape = (entry: GridEntry) => (entry.kind === "clues" ? [entry.of, entry.axis, entry.end, entry.depth, entry.slot, entry.gap].join() : "");
    return shape(before) !== shape(after);
  }
  return before.cells !== after.cells || before.gaps !== after.gaps;
}

/** The marks of a drawing on the grids that changed take the names that their places have now. */
function follow(document: DesignDocument, draft: Draft, drawing: Drawing, before: Fields, touched: ReadonlySet<string>): void {
  const { fields } = document;
  const now = (place: Place): Place | null => (touched.has(gridOf(place) ?? "") ? fields.nameNow(place, before) : place);
  const moving: { key: Key; kind: MarkKind; place: Place; mark: Mark }[] = [];
  for (const [key, mark] of [...document.marks(drawing)]) {
    const kind = kindOf(key);
    if (kind === "line" || kind === "area") {
      const next = kind === "line" ? movedLine(mark as LineMark, now) : movedArea(mark as AreaMark, now);
      if (next !== mark) draft.set(drawing, key, next);
      continue;
    }
    const place = placeOf(key);
    const to = now(place);
    if (to === place) continue;
    draft.set(drawing, key, undefined);
    if (to !== null) moving.push({ key, kind, place: to, mark });
  }
  const moves: Rename[] = [];
  for (const { key, kind, place, mark } of moving) {
    if (kind !== "border") {
      const to = keyBeside(document, drawing, place, kind);
      draft.set(drawing, to, mark);
      moves.push([key, to]);
    }
    // Where two lines have become one, the border that has its name already stays, unless it was hidden until now.
    else if (!bordered(draft, drawing, place, before)) {
      writeBorder(document, draft, drawing, fields.of(place)!.lattice, place, mark as BorderMark);
      moves.push([key, keyOf("border", place)]);
    }
  }
  // Two halves may be one side by the time the last border lands.
  followMarks(draft, drawing, moves.map(([from, to]) => [from, to && keyNow(document, drawing, to)]));
}

/** Whether a side, or any part of it that another border would cover, has a border that could be seen before. */
function bordered(draft: Draft, drawing: Drawing, place: Place, before: Fields): boolean {
  const read = readPlace(place);
  const side = read?.kind === "half" ? read.side : place;
  if (!before.of(side)?.lattice.beside(side).length) return false;
  const places = read?.kind === "side" ? ([0, 1] as const).map((end) => halfName(place, end)) : [place];
  return places.some((one) => borderAt(draft, drawing, one));
}

/** The line with the stops that have another name now, or nothing when one of its stops is gone. */
function movedLine(line: LineMark, now: (place: Place) => Place | null): LineMark | undefined {
  const runs = line.runs.map((run) => run.map(now));
  if (runs.every((run, r) => run.every((stop, i) => stop === line.runs[r]![i]))) return line;
  return runs.some((run) => run.includes(null)) ? undefined : { ...line, runs: runs as Place[][] };
}

/** Cells never change their names, so an area stays as it is unless one of its cells is gone. */
const movedArea = (area: AreaMark, now: (place: Place) => Place | null): AreaMark | undefined =>
  (area.cells.some((cell) => now(cell) === null) ? undefined : area);

/** Every place that a mark lies on. */
function placesOf(key: Key, mark: Mark): readonly Place[] {
  return "runs" in mark ? mark.runs.flat() : "cells" in mark ? mark.cells : [placeOf(key)];
}

/**
 * How many slots a clue block needs for the marks in it, also for those on lines that the grid does not have now. Marks
 * one slot beyond the block count as beside it and need no more than it has.
 */
export function slotsInUse(document: DesignDocument, id: string): number {
  const field = document.fields.get(id);
  if (!field?.clues || !field.block) return 0;
  let most = 0;
  for (const drawing of ["start", "end"] as const) {
    for (const [key, mark] of document.marks(drawing)) {
      for (const place of placesOf(key, mark)) if (gridOf(place) === id) most = Math.max(most, field.clues.slotOf(place) + 1);
    }
  }
  return Math.min(most, field.block.depth);
}

/** How many marks lie on some grids and clue blocks, or touch them, as a line to another grid does. */
export const touching = (document: DesignDocument, ids: readonly string[]): number =>
  (["start", "end"] as const).reduce((sum, drawing) =>
    sum + [...document.marks(drawing)].filter(([key, mark]) => placesOf(key, mark).some((place) => ids.includes(gridOf(place) ?? ""))).length, 0);

/** How many clues do not show at the moment, because their line is gone from the grid or has no room for a stack. */
export function hiddenClues(document: DesignDocument): number {
  const hidden = new Set<Place>();
  for (const drawing of ["start", "end"] as const) {
    for (const key of document.marks(drawing).keys()) {
      const read = readPlace(placeOf(key));
      const field = read && "cell" in read ? document.fields.of(read.cell) : undefined;
      if (read && "cell" in read && field?.clues && !field.lattice.corners(read.cell).length) hidden.add(read.cell);
    }
  }
  return hidden.size;
}
