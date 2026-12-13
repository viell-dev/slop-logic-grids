import { areasOf, regionShapeOf, shapesOf, type Puzzle, type RegionShape } from "../engine";
import { activeCellIds, cellName } from "./geometry";

/**
 * A region shape is drawn on its own small template grid, independent of the board. Its cells are
 * `[x, y]` pairs measured right and down from the template's top-left corner. Every region must be a
 * copy of the template moved anywhere and turned by quarter turns; it may never be mirrored.
 */
export const TEMPLATE_SIDE = 8;

/** A template cell: columns to the right and rows down from the template's top-left corner. */
export type TemplateCell = readonly [x: number, y: number];

const STEPS: readonly TemplateCell[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

/** A template cell's position in row-major order, which is how the editor's grid lists them. */
export function templateIndex(x: number, y: number): number {
  return y * TEMPLATE_SIDE + x;
}

export function templateCell(index: number): [x: number, y: number] {
  return [index % TEMPLATE_SIDE, Math.floor(index / TEMPLATE_SIDE)];
}

const cellKey = ([x, y]: TemplateCell): string => `${x},${y}`;

/** Row by row, then left to right: the order cell IDs follow on a board. */
export function sortShapeCells(cells: readonly TemplateCell[]): [x: number, y: number][] {
  return cells.map(([x, y]): [number, number] => [x, y]).sort((first, second) => first[1] - second[1] || first[0] - second[0]);
}

/** A detached copy, so a puzzle never shares a template with the state it was built from. */
export function copyShape(shape: RegionShape | null): RegionShape | null {
  if (shape === null) return null;
  return { cells: shape.cells.map(([x, y]): [number, number] => [x, y]), transformations: shape.transformations };
}

/** The cells split into groups that touch through shared sides. A valid template has exactly one. */
export function shapeGroups(cells: readonly TemplateCell[]): TemplateCell[][] {
  const remaining = new Map(cells.map((cell) => [cellKey(cell), cell]));
  const groups: TemplateCell[][] = [];
  for (const start of cells) {
    if (!remaining.delete(cellKey(start))) continue;
    const group: TemplateCell[] = [start];
    for (let index = 0; index < group.length; index += 1) {
      const [x, y] = group[index]!;
      for (const [dx, dy] of STEPS) {
        const key = cellKey([x + dx, y + dy]);
        const next = remaining.get(key);
        if (next === undefined) continue;
        remaining.delete(key);
        group.push(next);
      }
    }
    groups.push(group);
  }
  // The largest group first, so the others read as the parts that have come apart.
  return groups.sort((first, second) => second.length - first.length);
}

export type TemplateCheck =
  | { valid: true; shape: RegionShape }
  | { valid: false; problem: "empty" }
  | { valid: false; problem: "disconnected"; groups: TemplateCell[][] };

/**
 * Turns a drawing on the template grid into a region shape, or says why it is not one yet: a
 * template needs at least one cell, and all of its cells must join through shared sides. Holes and
 * gaps inside the outline are fine.
 */
export function checkTemplate(indices: Iterable<number>): TemplateCheck {
  const cells = sortShapeCells(
    [...new Set(indices)]
      .filter((index) => Number.isInteger(index) && index >= 0 && index < TEMPLATE_SIDE * TEMPLATE_SIDE)
      .map(templateCell),
  );
  if (cells.length === 0) return { valid: false, problem: "empty" };
  const groups = shapeGroups(cells);
  if (groups.length > 1) return { valid: false, problem: "disconnected", groups };
  return { valid: true, shape: { cells, transformations: "rotations" } };
}

/** The template's cells as indices on the editor's grid, ignoring any outside it. */
export function templateIndices(shape: RegionShape | null): Set<number> {
  const indices = new Set<number>();
  for (const [x, y] of shape?.cells ?? []) {
    if (x >= 0 && y >= 0 && x < TEMPLATE_SIDE && y < TEMPLATE_SIDE) indices.add(templateIndex(x, y));
  }
  return indices;
}

/** Moves the cells so the topmost and leftmost ones sit at 0, in row-major order. */
export function normalizeCells(cells: readonly TemplateCell[]): [x: number, y: number][] {
  if (cells.length === 0) return [];
  const left = Math.min(...cells.map(([x]) => x));
  const top = Math.min(...cells.map(([, y]) => y));
  return sortShapeCells(cells.map(([x, y]): [number, number] => [x - left, y - top]));
}

export function shapeBounds(cells: readonly TemplateCell[]): { width: number; height: number } {
  if (cells.length === 0) return { width: 0, height: 0 };
  const xs = cells.map(([x]) => x);
  const ys = cells.map(([, y]) => y);
  return { width: Math.max(...xs) - Math.min(...xs) + 1, height: Math.max(...ys) - Math.min(...ys) + 1 };
}

const sameCells = (first: readonly TemplateCell[], second: readonly TemplateCell[]): boolean =>
  first.length === second.length && first.every(([x, y], index) => second[index]![0] === x && second[index]![1] === y);

/** A quarter turn clockwise on screen, where y grows downward. */
const turnClockwise = (cells: readonly TemplateCell[]): [number, number][] =>
  normalizeCells(cells.map(([x, y]): [number, number] => [-y, x]));

/**
 * The distinct ways a region may lie: the template and each further clockwise quarter turn, moved to
 * the top-left corner. A symmetric template repeats itself, so it has fewer than four.
 */
export function shapeTurns(cells: readonly TemplateCell[]): [x: number, y: number][][] {
  const turns: [number, number][][] = [];
  let next = normalizeCells(cells);
  for (let turn = 0; turn < 4 && next.length > 0; turn += 1) {
    if (!turns.some((known) => sameCells(known, next))) turns.push(next);
    next = turnClockwise(next);
  }
  return turns;
}

/**
 * The template flipped left to right, when no turn of it looks the same. That is the shape the
 * rule excludes: a template whose mirror image matches one of its turns loses nothing to the rule.
 */
export function mirrorImage(cells: readonly TemplateCell[]): [x: number, y: number][] | null {
  const flipped = normalizeCells(cells.map(([x, y]): [number, number] => [-x, y]));
  if (flipped.length === 0) return null;
  return shapeTurns(cells).some((turn) => sameCells(turn, flipped)) ? null : flipped;
}

const join = (items: readonly string[]): string =>
  items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;

/** Column numbers as runs: `1`, `1 and 3`, or `1–3 and 5`. */
function columnRuns(columns: readonly number[]): string {
  const runs: string[] = [];
  let start = columns[0]!;
  let end = start;
  for (const column of [...columns.slice(1), Number.NaN]) {
    if (column === end + 1) {
      end = column;
      continue;
    }
    runs.push(start === end ? `${start + 1}` : end === start + 1 ? `${start + 1} and ${end + 1}` : `${start + 1}–${end + 1}`);
    start = column;
    end = column;
  }
  return join(runs);
}

const plural = (count: number, noun: string): string => `${count} ${noun}${count === 1 ? "" : "s"}`;

/** A text description of the shape, row by row, for people who cannot see the drawing. */
export function describeShape(cells: readonly TemplateCell[]): string {
  const normalized = normalizeCells(cells);
  const { width, height } = shapeBounds(normalized);
  const rows: string[] = [];
  for (let row = 0; row < height; row += 1) {
    const columns = normalized.filter(([, y]) => y === row).map(([x]) => x);
    rows.push(
      columns.length === 0
        ? `row ${row + 1} empty`
        : `row ${row + 1}: ${columns.length === 1 ? "column" : "columns"} ${columnRuns(columns)}`,
    );
  }
  const size = `${plural(normalized.length, "cell")}, ${plural(width, "column")} by ${plural(height, "row")}`;
  return `${size}; ${rows.join("; ")}`;
}

/**
 * The active cells that no placement of the shape covers in any of its turns. Every cell belongs to
 * some region, so any cell listed here leaves the puzzle without an answer.
 */
export function uncoveredCells(puzzle: Puzzle, cells: readonly TemplateCell[]): number[] {
  const { width, height } = puzzle;
  const active = activeCellIds(puzzle);
  const open = new Set(active);
  const covered = new Set<number>();
  for (const turn of shapeTurns(cells)) {
    const bounds = shapeBounds(turn);
    for (let top = 0; top + bounds.height <= height; top += 1) {
      for (let left = 0; left + bounds.width <= width; left += 1) {
        const ids = turn.map(([x, y]) => (top + y) * width + left + x);
        if (ids.every((id) => open.has(id))) for (const id of ids) covered.add(id);
      }
    }
  }
  return active.filter((id) => !covered.has(id));
}

/** A reason the region rules leave the puzzle without an answer. */
export interface RegionWarning {
  readonly text: string;
  /**
   * The size and shape rules ask for different region sizes. Either can go, so the editor offers to
   * remove each.
   */
  readonly sizeConflict: boolean;
}

/**
 * Explains region rules that no division of the board can satisfy. Such a puzzle is still valid and
 * editable: analysis simply finds no answer, and these messages say why.
 */
export function regionWarnings(puzzle: Puzzle): RegionWarning[] {
  const warnings: RegionWarning[] = [];
  const warn = (text: string, sizeConflict = false): void => {
    warnings.push({ text, sizeConflict });
  };
  const cells = activeCellIds(puzzle).length;
  const size = puzzle.rules.regionSize;
  const shape = regionShapeOf(puzzle);
  const shapeCells = shape?.cells.length ?? null;

  if (size !== null && shapeCells !== null && size !== shapeCells) {
    warn(
      `The region size rule asks for ${plural(size, "cell")}, but the region shape has ${shapeCells}, so the puzzle has no answer. Remove one of the rules or make them agree.`,
      true,
    );
  }
  if (size !== null) {
    if (size > cells) warn(`The board has only ${plural(cells, "cell")}, so regions of ${size} cannot fit.`);
    else if (cells % size !== 0) warn(`${cells} cells cannot be split evenly into regions of ${size}.`);
  }
  if (shape === null || shapeCells === null) return warnings;
  // A size rule that agrees with the shape has already reported any problem with the count.
  if (size !== shapeCells) {
    if (shapeCells > cells) {
      warn(`The region shape has ${shapeCells} cells, but the board has only ${cells}, so the shape cannot fit.`);
      return warnings;
    }
    if (cells % shapeCells !== 0) warn(`${cells} cells cannot be split evenly into shapes of ${shapeCells} cells.`);
  } else if (shapeCells > cells) {
    return warnings;
  }
  const uncovered = uncoveredCells(puzzle, shape.cells);
  if (uncovered.length === cells) {
    warn("The region shape does not fit on the board in any turn, so the puzzle has no answer.");
  } else if (uncovered.length > 0) {
    const names = uncovered.map((id) => cellName(puzzle.width, id));
    const shown = names.length > 6 ? `${names.slice(0, 6).join(", ")} and ${names.length - 6} more` : join(names);
    warn(`No turn of the region shape fits over ${shown}, so the puzzle has no answer.`);
  }
  return warnings;
}

/** Whether two templates describe the same region shape: one is a quarter turn of the other. */
export function sameShape(first: readonly TemplateCell[], second: readonly TemplateCell[]): boolean {
  const target = normalizeCells(second);
  return shapeTurns(first).some((turn) => sameCells(turn, target));
}

/** One shape in the key: every shape clue that names it, under the letter the board shows. */
export interface ShapeKeyEntry {
  /** `A`, `B`, … `Z`, then `AA`, in the order the shapes first appear in reading order. */
  readonly letter: string;
  readonly shape: RegionShape;
  /** The cells whose clue gives this shape, in reading order. */
  readonly cells: readonly number[];
}

/** `A` to `Z`, then `AA`, `AB` and so on, as spreadsheet columns count. */
export function keyLetter(index: number): string {
  let letters = "";
  for (let rest = index + 1; rest > 0; rest = Math.floor((rest - 1) / 26)) {
    letters = String.fromCharCode(65 + ((rest - 1) % 26)) + letters;
  }
  return letters;
}

/**
 * Letters for the puzzle's shape clues. Clues that give the same shape share a letter even when
 * drawn in different turns, since they require the same thing. A mirror image is a different shape,
 * so it gets its own letter.
 */
export function shapeKey(puzzle: Puzzle): ShapeKeyEntry[] {
  const groups = new Map<string, { shape: RegionShape; cells: number[] }>();
  const clues = [...shapesOf(puzzle)].sort((first, second) => first[0] - second[0]);
  for (const [cell, shape] of clues) {
    // Each turn is normalized and sorted. Use the same representative for all four orientations
    // so a dense board only needs to turn each clue once, regardless of how many letters it has.
    const signature = shapeTurns(shape.cells).map((turn) => JSON.stringify(turn)).sort()[0]!;
    const group = groups.get(signature);
    if (group === undefined) groups.set(signature, { shape, cells: [cell] });
    else group.cells.push(cell);
  }
  return [...groups.values()].map((group, index) => ({ letter: keyLetter(index), ...group }));
}

/** The letter each clued cell shows, for looking up a cell's entry in the key. */
export function shapeKeyMap(entries: readonly ShapeKeyEntry[]): Map<number, ShapeKeyEntry> {
  const map = new Map<number, ShapeKeyEntry>();
  for (const entry of entries) for (const cell of entry.cells) map.set(cell, entry);
  return map;
}

/** Whether some turn of the shape lies on active cells and covers the given cell. */
export function fitsAt(puzzle: Puzzle, cells: readonly TemplateCell[], id: number): boolean {
  const { width, height } = puzzle;
  const open = new Set(activeCellIds(puzzle));
  if (!open.has(id)) return false;
  const row = Math.floor(id / width);
  const column = id % width;
  for (const turn of shapeTurns(cells)) {
    // Each template cell in turn lies on the marked cell, which fixes where the rest must go.
    for (const [x, y] of turn) {
      const left = column - x;
      const top = row - y;
      const fits = turn.every(([dx, dy]) => {
        const c = left + dx;
        const r = top + dy;
        return c >= 0 && r >= 0 && c < width && r < height && open.has(r * width + c);
      });
      if (fits) return true;
    }
  }
  return false;
}

/** The cells that fixed open sides join, so they always share a region, as one group per cell. */
function joinedGroups(puzzle: Puzzle): Map<number, number> {
  const parent = new Map<number, number>();
  const find = (id: number): number => {
    let root = id;
    while ((parent.get(root) ?? root) !== root) root = parent.get(root)!;
    parent.set(id, root);
    return root;
  };
  for (const [a, b, state] of puzzle.edges) {
    if (state !== "open") continue;
    const rootA = find(a);
    const rootB = find(b);
    if (rootA !== rootB) parent.set(Math.max(rootA, rootB), Math.min(rootA, rootB));
  }
  const groups = new Map<number, number>();
  for (const id of activeCellIds(puzzle)) groups.set(id, find(id));
  return groups;
}

/**
 * Explains shape clues that no answer can satisfy, naming the cell each one marks. Such a puzzle is
 * still valid and editable: analysis simply finds no answer, and these messages say why.
 */
export function shapeClueWarnings(puzzle: Puzzle): string[] {
  const clues = [...shapesOf(puzzle)].sort((first, second) => first[0] - second[0]);
  if (clues.length === 0) return [];
  const warnings: string[] = [];
  const name = (id: number): string => cellName(puzzle.width, id);
  const letters = shapeKeyMap(shapeKey(puzzle));
  /** How messages name a clue: by its letter in the key and the cell it marks. */
  const clue = (id: number): string => `shape ${letters.get(id)?.letter ?? "?"} at ${name(id)}`;
  const Clue = (id: number): string => `S${clue(id).slice(1)}`;
  const active = activeCellIds(puzzle).length;
  const areas = new Map(areasOf(puzzle));
  const size = puzzle.rules.regionSize;
  const global = regionShapeOf(puzzle);
  for (const [id, shape] of clues) {
    const count = shape.cells.length;
    if (count > active) {
      warnings.push(`${Clue(id)} has ${plural(count, "cell")}, but the board has only ${active}, so the puzzle has no answer.`);
      continue;
    }
    if (!fitsAt(puzzle, shape.cells, id)) {
      warnings.push(`No turn of ${clue(id)} fits on the board around ${name(id)}, so the puzzle has no answer.`);
    }
    const area = areas.get(id);
    if (area !== undefined && area !== count) {
      warnings.push(`${Clue(id)} has ${plural(count, "cell")}, but its area size is ${area}, so the puzzle has no answer.`);
    }
    if (size !== null && size !== count) {
      warnings.push(`${Clue(id)} has ${plural(count, "cell")}, but the region size rule asks for ${size}, so the puzzle has no answer.`);
    } else if (global !== null && !sameShape(global.cells, shape.cells)) {
      warnings.push(`${Clue(id)} differs from the region shape every region must have, so the puzzle has no answer.`);
    }
  }
  // Cells joined by fixed open sides share a region, so their clues must agree.
  const groups = joinedGroups(puzzle);
  const firstInGroup = new Map<number, [number, RegionShape]>();
  for (const [id, shape] of clues) {
    const group = groups.get(id);
    if (group === undefined) continue;
    const earlier = firstInGroup.get(group);
    if (earlier === undefined) {
      firstInGroup.set(group, [id, shape]);
    } else if (!sameShape(earlier[1].cells, shape.cells)) {
      warnings.push(
        `Fixed open sides join ${name(earlier[0])} and ${name(id)} into one region, but ${clue(earlier[0])} and ${clue(id)} differ, so the puzzle has no answer.`,
      );
    }
  }
  return warnings;
}
