/** A division has a single answer, whether entered as areas or as borders. Only the author sees the count and open cells. */
import { kindOf, placeOf, type BorderLook, type FillMark, type Key, type Mark, type Play } from "../document/design";
import type { DesignDocument } from "../document/document";
import { slicesAt } from "../document/fills";
import { piecesOf } from "../document/pieces";
import type { Field, Fields } from "../geometry/fields";
import { halfName, readPlace, spokeName, type Cell, type Place } from "../geometry/names";
import { across, sidesOf } from "../geometry/shape";
import { asChoice, choiceKey } from "./brushes";
import { lookKey, onGrid, parts } from "./paths";
import { gridsFor } from "./where";
import type { StartRules } from "./locks";

export interface Division {
  grids: string[];
  sidesOnly?: true;
  given: Set<Place>;
  expected: Set<Place>;
  count: number;
  open: Set<Cell>;
  gaps: Set<Place>;
  remaining: Map<string, Cell[]>;
}

export function inside(field: Field, place: Place): boolean {
  const read = readPlace(place);
  if (read?.kind === "spoke") return field.cells.has(read.cell);
  const cells = field.lattice.beside(read?.kind === "half" ? read.side : place);
  return cells.length === 2 && cells.every((cell) => field.cells.has(cell));
}

export function painted(marks: ReadonlyMap<Key, Mark>): Map<Cell, Key> {
  const areas = new Map<Cell, Key>();
  for (const [key, mark] of marks) if ("cells" in mark) for (const cell of mark.cells) areas.set(cell, key);
  return areas;
}

/** Never draw a seam against an undecided cell. Only End needs to know where those cells are. */
function seams(field: Field, areas: Map<Cell, Key>, borders: Set<Place>, open?: Set<Cell>, gaps?: Set<Place>) {
  for (const [cell, label] of areas) {
    if (!field.cells.has(cell)) continue;
    for (const side of sidesOf(field.lattice, cell)) {
      const other = across(field.lattice, cell, side);
      if (!other || !field.cells.has(other)) continue;
      const next = areas.get(other);
      if (next === undefined) {
        if (open && !parts(side).every((part) => borders.has(part))) {
          open.add(cell);
          open.add(other);
          gaps?.add(side);
        }
      } else if (next !== label && cell < other) {
        for (const part of parts(side)) borders.add(part);
      }
    }
  }
}

export function divisionList(
  fields: Fields, division: Division, marks: ReadonlyMap<Key, Mark>, walls: ReadonlyMap<Key, Mark>, areas = painted(marks),
) {
  const list = new Set(division.given);
  for (const id of division.grids) seams(fields.get(id)!, areas, list);
  for (const key of walls.keys()) for (const part of parts(placeOf(key))) list.add(part);
  return list;
}

/** Look only under paint. An open half-side with just one painted neighbour is still undecided. */
export function extraDivision(
  fields: Fields, division: Division, marks: ReadonlyMap<Key, Mark>, walls: ReadonlyMap<Key, Mark>,
) {
  const paint = painted(marks);
  const drawn = divisionList(fields, division, marks, walls, paint);
  const borders = [...drawn].filter((part) => !division.expected.has(part));
  const areas: Place[][] = [];
  if (!paint.size) return { borders, areas };
  const crossed = new Map<Field, Set<Place>>();
  for (const part of division.expected) {
    if (drawn.has(part)) continue;
    const read = readPlace(part);
    const field = fields.of(part)!;
    const covered = read?.kind === "spoke" ? paint.has(read.cell)
      : read?.kind === "half" && field.lattice.beside(read.side).every((cell) => paint.has(cell));
    if (!covered) continue;
    if (!crossed.has(field)) crossed.set(field, new Set());
    crossed.get(field)!.add(part);
  }
  for (const [field, hidden] of crossed) {
    // Split the paint at the solver's borders first. Return whole connected areas, never the hidden sides.
    const pieces = new Set<Place>();
    const wrong = new Set<Place>();
    const cells = [...paint.keys()].filter((cell) => field.cells.has(cell));
    const { root } = joinPieces(field.lattice, cells, drawn, (piece, side, spoke) => {
      pieces.add(piece);
      if (hidden.has(side) || hidden.has(spoke)) wrong.add(piece);
    });
    const groups = new Map<Place, Place[]>();
    for (const piece of wrong) groups.set(root(piece), []);
    for (const piece of pieces) groups.get(root(piece))?.push(piece);
    for (const group of groups.values()) areas.push(group);
  }
  return { borders, areas };
}

/** Count connected pieces. Match the two halves of each shared side by corner, even across a fold or gap. */
function countAreas({ cells, lattice }: Field, borders: Set<Place>): number {
  // The common case needs only a walk on whole cells. A single blocked half still leaves the other half open.
  if (![...borders].some((part) => readPlace(part)?.kind === "spoke")) {
    const seen = new Set<Cell>();
    let count = 0;
    for (const cell of cells) {
      if (seen.has(cell)) continue;
      count++;
      const todo = [cell];
      seen.add(cell);
      while (todo.length) {
        const from = todo.pop()!;
        for (const side of sidesOf(lattice, from)) {
          const other = across(lattice, from, side);
          if (!other || !cells.has(other) || seen.has(other)) continue;
          if (borders.size && parts(side).every((part) => borders.has(part))) continue;
          seen.add(other);
          todo.push(other);
        }
      }
    }
    return count;
  }
  return joinPieces(lattice, cells, borders).count;
}

function joinPieces(
  lattice: Field["lattice"], cells: Iterable<Cell>, borders: Set<Place>,
  visit?: (piece: Place, side: Place, spoke: Place) => void,
) {
  const parent = new Map<Place, Place>();
  const root = (piece: Place): Place => {
    while (parent.has(piece)) {
      const next = parent.get(piece)!;
      if (parent.has(next)) parent.set(piece, parent.get(next)!);
      piece = next;
    }
    return piece;
  };
  const at = new Map<Place, Place>();
  let count = 0;
  const cuts = (cell: Cell, spoke: number) => borders.has(spokeName(cell, spoke));
  for (const cell of cells) {
    const corners = lattice.corners(cell);
    const sides = sidesOf(lattice, cell);
    for (const piece of piecesOf(lattice, cuts, cell)) {
      count++;
      for (const slice of slicesAt(lattice, piece).slices) {
        const side = sides[slice >> 1]!;
        const corner = corners[Math.ceil(slice / 2) % corners.length]!;
        const part = halfName(side, lattice.ends(side)[0] === corner ? 0 : 1);
        visit?.(piece, part, spokeName(cell, slice));
        if (borders.has(part)) continue;
        const other = at.get(part);
        if (!other) at.set(part, piece);
        else {
          const a = root(piece), b = root(other);
          if (a !== b) {
            parent.set(a, b);
            count--;
          }
          at.delete(part);
        }
      }
    }
  }
  return { count, root };
}

/** Take only the marks claimed by Divide out of Shade and Trace. A border look belongs to one tool throughout a grid. */
export function divisionsFor(
  document: DesignDocument, areas: Map<Key, Mark>, drawings: Map<Key, Mark>, paths: Map<Key, Mark>,
  miss: (why: string, key: Key) => void, start: StartRules,
) {
  const questions = new Set<keyof Pick<Play, "fills" | "borders">>();
  const reading = document.play;
  const division: Division = { grids: [], given: new Set(), expected: new Set(), open: new Set(), gaps: new Set(), remaining: new Map(), count: 0 };
  const settings = reading.answers?.Divide;
  if (settings?.on && !settings.on.includes("cut")) division.sidesOnly = true;
  const excluded = (field: Field) => settings?.grids && !settings.grids.includes(field.id);
  const off = "Divide is off on this grid";
  const labels = new Map<Cell, Key>();
  const used = new Set<string>();
  for (const [key, mark] of areas) {
    if (!("cells" in mark)) continue;
    const field = document.fields.of(mark.cells[0]!);
    if (!field || !mark.cells.every((cell) => field.cells.has(cell))) {
      miss("Divide needs whole cells on one grid", key);
      continue;
    }
    if (mark.cells.some((cell) => labels.has(cell))) {
      miss("Two areas cover the same cell", key);
      continue;
    }
    used.add(field.id);
    if (excluded(field)) miss(off, key);
    for (const cell of mark.cells) labels.set(cell, key);
  }
  const fills = new Map<Field, Map<Cell, Key>>();
  for (const [key, mark] of drawings) {
    if (!("paint" in mark.look)) continue;
    const cell = placeOf(key);
    const field = document.fields.of(cell);
    if (!field?.cells.has(cell) || used.has(field.id)) continue;
    if (!fills.has(field)) fills.set(field, new Map());
    fills.get(field)!.set(cell, key);
  }
  for (const [field, cells] of fills) {
    if (cells.size !== field.cells.size) continue;
    questions.add("fills");
    if (reading.fills !== "divide") continue;
    used.add(field.id);
    for (const [cell, key] of cells) {
      labels.set(cell, choiceKey(asChoice(field, cell, drawings.get(key)! as FillMark)));
      if (excluded(field)) miss(off, key);
      drawings.delete(key);
    }
  }

  const byGrid = new Map<Field, Map<string, Key[]>>();
  for (const [key, mark] of paths) {
    if (kindOf(key) !== "border") continue;
    const place = placeOf(key);
    const field = document.fields.of(place);
    if (!field || !onGrid(field, place)) continue;
    if (!byGrid.has(field)) byGrid.set(field, new Map());
    const looks = byGrid.get(field)!;
    const look = lookKey(mark.look as BorderLook);
    if (!looks.has(look)) looks.set(look, []);
    looks.get(look)!.push(key);
  }

  const trace = new Set<string>();
  const fixed = new Map<string, Place[]>();
  const forced = new Set(settings?.locks?.filter(({ role }) => role === "given").map(({ look }) => lookKey(look as BorderLook)));
  if (forced.size) for (const [key, mark] of document.marks("start")) {
    if (kindOf(key) !== "border" || !forced.has(lookKey(mark.look as BorderLook))) continue;
    const place = placeOf(key);
    const field = document.fields.of(place);
    if (!field || excluded(field) || !inside(field, place) || (division.sidesOnly && readPlace(place)?.kind === "spoke")) continue;
    if (!fixed.has(field.id)) fixed.set(field.id, []);
    fixed.get(field.id)!.push(...parts(place));
  }
  // Walls that are printed already look like those that End adds, and only together they may divide the grid.
  const alike = new Map<Field, Place[]>();
  for (const [key, { look }] of document.marks("start")) {
    if (kindOf(key) !== "border") continue;
    const field = document.fields.of(placeOf(key));
    if (field && inside(field, placeOf(key)) && byGrid.get(field)?.has(lookKey(look as BorderLook))) alike.set(field, [...alike.get(field) ?? [], ...parts(placeOf(key))]);
  }
  const walls = new Set<string>();
  for (const field of document.fields.list) {
    const looks = byGrid.get(field);
    const hasAreas = used.has(field.id);
    if (!looks && !hasAreas) continue;
    const borders = new Set<Place>();
    const take: Key[] = [];
    for (const [look, keys] of looks ?? []) {
      // A separate line wholly within painted areas does not separate them. Keep that look for Trace.
      const places = keys.map(placeOf).filter((place) => inside(field, place));
      if (hasAreas && places.length && places.every((place) => {
        const read = readPlace(place);
        if (read?.kind === "spoke") return false;
        const [a, b] = field.lattice.beside(read?.kind === "half" ? read.side : place);
        return labels.has(a!) && labels.get(a!) === labels.get(b!);
      })) {
        trace.add(look);
        continue;
      }
      for (const place of places) for (const part of parts(place)) borders.add(part);
      for (const key of keys) take.push(key);
    }
    let count: number | undefined;
    if (!hasAreas) {
      if (!borders.size) continue;
      count = countAreas(field, new Set([...borders, ...alike.get(field) ?? []]));
      if (count === 1 || count === countAreas(field, new Set())) continue;
      questions.add("borders");
      if (reading.borders !== "divide") continue;
    }
    for (const look of looks?.keys() ?? []) if (!trace.has(look)) walls.add(look);
    for (const key of take) {
      if (excluded(field)) miss(off, key);
      else if (division.sidesOnly && readPlace(placeOf(key))?.kind === "spoke") miss("Divide cannot cut through cells", key);
      paths.delete(key);
    }
    division.grids.push(field.id);
    const givens = fixed.get(field.id);
    if (givens) {
      for (const part of givens) borders.add(part);
      count = undefined;
    }
    const open = new Set<Cell>();
    seams(field, labels, borders, open, division.gaps);
    if (open.size) {
      for (const cell of open) division.open.add(cell);
      division.remaining.set(field.id, [...field.cells].filter((cell) => !labels.has(cell)));
      for (const key of new Set([...open].map((cell) => labels.get(cell)))) if (key) miss("An area has an open edge", key);
    }
    division.count += count ?? countAreas(field, borders);
    for (const part of borders) division.expected.add(part);
  }

  const suggestedDivision = !!division.grids.length;
  if (!suggestedDivision && settings?.added) {
    for (const [id, grid] of document.grids) if (grid.kind !== "clues") division.grids.push(id);
  }
  if (suggestedDivision || settings?.added) division.grids = gridsFor(document, "Divide", new Set(division.grids));
  const printed = new Map<string, Key[]>();
  if (division.grids.length) for (const [key, mark] of document.marks("start")) {
    if (kindOf(key) !== "border") continue;
    const place = placeOf(key);
    if (division.sidesOnly && readPlace(place)?.kind === "spoke") continue;
    const field = document.fields.of(place);
    if (!field || !division.grids.includes(field.id) || !inside(field, place)) continue;
    const look = lookKey(mark.look as BorderLook);
    if (!printed.has(look)) printed.set(look, []);
    printed.get(look)!.push(key);
  }
  for (const [look, keys] of printed) {
    const suggested = !trace.has(look) && (walls.has(look) || keys.every((key) => parts(placeOf(key)).every((part) => division.expected.has(part))));
    for (const key of keys) {
      if (!start.given("Divide", key, document.get("start", key)!.look as BorderLook, suggested)) continue;
      for (const part of parts(placeOf(key))) {
        division.given.add(part);
        division.expected.add(part);
      }
    }
  }
  const sameDivision = (marks: ReadonlyMap<Key, Mark>, walls: ReadonlyMap<Key, Mark>) => {
    if (!division.grids.length) return true;
    const drawn = divisionList(document.fields, division, marks, walls);
    return drawn.size === division.expected.size && [...drawn].every((part) => division.expected.has(part));
  };
  return { questions, reading, suggestedDivision, division: division.grids.length ? division : null, sameDivision };
}
