/**
 * What a change to a grid or a clue block leaves as it was. A step of pulling one of its sides touches a line of cells
 * out of thousands, and only the marks there are drawn again.
 */
import type { AreaMark, Key, LineMark, Mark, SymbolMark } from "../document/design";
import { kindOf, placeOf } from "../document/design";
import { same } from "../document/same";
import type { Field } from "../geometry/fields";
import { spacingOf } from "../geometry/gaps";
import { KINDS } from "../geometry/kinds";
import { gridOf, readPlace, type Cell, type Place, type Point } from "../geometry/names";
import { sidesAt } from "../geometry/shape";
import { printedLine } from "./gridShapes";

/**
 * The cells that lie elsewhere after a change, came to the sheet or went from it, or show other paper. A grid that was
 * not there or is gone has none of them where they were. Null when a change of a grid touches all its cells at once, also
 * those that are not printed, as another gap does.
 */
export function cellsChanged(before: Field | undefined, after: Field | undefined): Cell[] | null {
  if (before === after) return [];
  if (!before || !after) return allCells((before ?? after)!);
  if (before.clues && after.clues) return slotsChanged(before, after);
  const [old, now] = [before.grid, after.grid];
  if (old.kind !== now.kind || !same(old.look, now.look) || !same(openGaps(before), openGaps(after))) return null;
  return old.cells === now.cells ? [] : [...before.cells].filter((cell) => !after.cells.has(cell)).concat([...after.cells].filter((cell) => !before.cells.has(cell)));
}

/** The gaps that push the cells of a grid apart at the moment. */
const openGaps = ({ id, grid, cells }: Field) => (grid.gaps.length ? spacingOf(KINDS[grid.kind].lattice(`${id}/`), cells, grid.gaps) : []);

/** The printed cells of a grid, or the slots of a clue block and those one beyond them, where marks can be too. */
const allCells = (field: Field): Cell[] => (field.clues ? field.clues.lines.flatMap((line) => slotsOn(field, line, 0)) : [...field.cells]);

const slotsOn = ({ lattice, block }: Field, line: number, from: number, to = block!.depth): Cell[] =>
  Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => lattice.cell(line, from + i));

/** A stack that stands where it stood keeps its slots, up to the depth that the block had or has. */
function slotsChanged(before: Field, after: Field): Cell[] {
  const [old, now] = [before.block!, after.block!];
  const still = old.axis === now.axis && old.end === now.end && old.slot === now.slot && old.gap === now.gap && same(old.look, now.look);
  if (!still) return [...new Set([...allCells(before), ...allCells(after)])];
  const rims = new Map(before.clues!.lines.map((line, i) => [line, before.clues!.rims[i]!]));
  const [shallow, deep] = [Math.min(old.depth, now.depth), Math.max(old.depth, now.depth)];
  const kept = after.clues!.lines.flatMap((line, i) => {
    const rim = rims.get(line);
    rims.delete(line);
    if (!rim || !sameRim(rim, after.clues!.rims[i]!)) return slotsOn(after, line, 0, deep);
    return shallow === deep ? [] : slotsOn(after, line, shallow, deep);
  });
  return [...kept, ...[...rims.keys()].flatMap((line) => slotsOn(before, line, 0))];
}
const sameRim = (a: readonly [Point, Point], b: readonly [Point, Point]): boolean => a.every((p, i) => p[0] === b[i]![0] && p[1] === b[i]![1]);

/**
 * Some slots of clue blocks with their corners and the sides that meet there, as the blocks were before or are after a
 * change. A corner lies in the middle of the slots that share it, so a side moves with the slots beyond its ends as well.
 * Sides and corners can have the name of the grid or of another block.
 */
export function placesAt(slots: Iterable<Cell>, fields: readonly Field[]): ReadonlySet<Place> {
  const places = new Set<Place>(slots);
  for (const { lattice } of fields) {
    const corners = new Set([...slots].flatMap((cell) => lattice.corners(cell)));
    for (const corner of corners) for (const place of [corner, ...sidesAt(lattice, corner)]) places.add(place);
  }
  return places;
}

/** Whether a line or an area touches one of some grids and clue blocks. What lies on a single place goes along with its grid. */
export function reaches(key: Key, mark: Mark, grids: ReadonlySet<string>): boolean {
  const places = kindOf(key) === "line" ? (mark as LineMark).runs.flat() : kindOf(key) === "area" ? (mark as AreaMark).cells : [];
  return places.some((place) => grids.has(gridOf(place) ?? ""));
}

/** Whether a mark lies on some places of clue blocks. A line reaches over many, so that one anywhere on a block counts. */
export function liesOn(key: Key, mark: Mark, places: ReadonlySet<Place>, blocks: ReadonlySet<string>): boolean {
  if (kindOf(key) === "line") return (mark as LineMark).runs.some((run) => run.some((stop) => blocks.has(gridOf(stop) ?? "")));
  if (kindOf(key) === "area") return (mark as AreaMark).cells.some((cell) => places.has(cell));
  const place = placeOf(key);
  if (places.has(place)) return true;
  const read = readPlace(place);
  return read !== null && (read.kind === "half" ? places.has(read.side) : "cell" in read && places.has(read.cell));
}

/**
 * Whether the printed line under a symbol that bends it into its shape has changed. Heavy lines are counted from the first
 * printed cells, so a push of one side can move them all.
 */
export function bendsAnother(key: Key, mark: Mark, before: Field | undefined, after: Field | undefined): boolean {
  if (kindOf(key) !== "symbol" || (mark as SymbolMark).look.line !== "join" || !before || !after) return false;
  const read = readPlace(placeOf(key));
  return read?.kind === "side" && gridOf(read.name) === after.id && !same(printedLine(before, read.name), printedLine(after, read.name));
}
