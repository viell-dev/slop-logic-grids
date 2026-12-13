import {
  activeCells,
  answerModeOf,
  areasOf,
  chainsOf,
  countsOf,
  differencesOf,
  internalEdges,
  regionShapeOf,
  relationsOf,
  runsOf,
  shapesOf,
  tileRunsOf,
} from "../src/index.ts";
import type {
  Answer,
  CellColor,
  CellTile,
  TileRun,
  TileRuns,
  TileValue,
  ChainClue,
  Color,
  CountClue,
  EdgeState,
  EdgeValue,
  Puzzle,
  RegionShape,
} from "../src/index.ts";

/** The most candidate answers {@link enumerateAnswers} will try. */
const MAX_CANDIDATES = 2 ** 20;

/**
 * How {@link enumerateAnswers} chooses the colorings it tries. `"rows"` first limits each row's
 * colorings to those matching the row's run clue, if it has one, and `"columns"` does the same by
 * column. A line's clue depends only on that line's cells, so either shortcut skips only candidates
 * that would fail anyway, and every candidate tried is still checked against every rule. `"all"`
 * tries every coloring, to confirm that the shortcuts lose nothing.
 */
export type Enumeration = "rows" | "columns" | "all";

/**
 * Lists every answer to a small puzzle by trying each assignment of its enabled answer variables.
 * It shares no code with the engine, so the tests use it as an independent statement of the rules
 * in the package README.
 */
export function enumerateAnswers(puzzle: Puzzle, by: Enumeration = "rows"): Answer[] {
  // Placing runs keeps even the largest palette tractable; tiles.test.ts compares it with reading.
  if (tileRunsOf(puzzle) !== null) return enumerateTileAnswers(puzzle, by === "all" ? "rows" : by, by === "all" ? "all" : "place");
  const mode = answerModeOf(puzzle);
  const sides = mode === "colors" ? [] : internalEdges(puzzle);
  const choices = mode === "borders" ? [] : lineColorings(puzzle, by);
  const candidates = choices.reduce((total, line) => total * line.length, 2 ** sides.length);
  if (candidates > MAX_CANDIDATES) throw new Error(`Too many candidate answers to enumerate: ${candidates}`);

  const answers: Answer[] = [];
  // A line whose clue no coloring matches leaves nothing to try.
  if (candidates === 0) return answers;
  const picked = choices.map(() => 0);
  for (let bits = 0; bits < 2 ** sides.length; bits += 1) {
    const edges = sides.map(([a, b], index): EdgeValue => [a, b, (bits >> index) & 1 ? "border" : "open"]);
    picked.fill(0);
    for (;;) {
      const colors = picked.flatMap((choice, line) => choices[line]![choice]!);
      if (by === "columns") colors.sort(([a], [b]) => a - b);
      const answer: Answer = { colors, edges };
      if (satisfies(puzzle, answer)) answers.push(answer);
      // Advance the mixed-radix counter, with the first line changing fastest.
      let line = 0;
      while (line < picked.length && picked[line] === choices[line]!.length - 1) picked[line++] = 0;
      if (line === picked.length) break;
      picked[line]! += 1;
    }
  }
  return answers;
}

/** The cell IDs of each row, left to right, and of each column, top to bottom. */
function linesOf(puzzle: Puzzle): { rows: number[][]; columns: number[][] } {
  const { width, height } = puzzle;
  return {
    rows: Array.from({ length: height }, (_, row) => Array.from({ length: width }, (_, column) => row * width + column)),
    columns: Array.from({ length: width }, (_, column) => Array.from({ length: height }, (_, row) => row * width + column)),
  };
}

/** Every coloring of each line's active cells, limited to those matching its clue unless `by` is `"all"`. */
function lineColorings(puzzle: Puzzle, by: Enumeration): CellColor[][][] {
  const runs = runsOf(puzzle);
  const active = new Set(activeCells(puzzle));
  const lines = linesOf(puzzle)[by === "columns" ? "columns" : "rows"];
  const clues = by === "all" ? [] : (runs?.[by] ?? []);
  return lines.map((line, index) => {
    const cells = line.filter((cell) => active.has(cell));
    const clue = clues[index] ?? null;
    const colorings: CellColor[][] = [];
    for (let bits = 0; bits < 2 ** cells.length; bits += 1) {
      const coloring = cells.map((cell, bit): CellColor => [cell, (bits >> bit) & 1 ? "yellow" : "blue"]);
      if (clue === null || sameRuns(runLengths(line, new Map(coloring), runs!.ink), clue)) {
        colorings.push(coloring);
      }
    }
    return colorings;
  });
}

/**
 * The lengths of the maximal stretches of `ink` along a line of cell IDs, in order. A hole, which
 * has no color, breaks a stretch like a background cell.
 */
export function runLengths(line: readonly number[], color: ReadonlyMap<number, Color>, ink: Color): number[] {
  const lengths: number[] = [];
  let current = 0;
  for (const cell of line) {
    if (color.get(cell) === ink) {
      current += 1;
    } else if (current > 0) {
      lengths.push(current);
      current = 0;
    }
  }
  if (current > 0) lengths.push(current);
  return lengths;
}

const sameRuns = (found: readonly number[], clue: readonly number[]): boolean =>
  found.length === clue.length && found.every((length, index) => length === clue[index]);

/**
 * How {@link enumerateTileAnswers} lists each line's candidate values. `"read"` tries every value on
 * every active cell and keeps those whose runs, read off left to right, match the line's clue.
 * `"place"` builds the matching lines directly by placing the clue's runs with the gaps they need,
 * so it never reads runs at all; an unclued line falls back to every value. `"all"` ignores the
 * clues and tries every value, to confirm that neither shortcut loses an answer.
 */
export type LineMethod = "read" | "place" | "all";

/** The most candidate values {@link enumerateTileAnswers} will list for one line. */
const MAX_LINE_CANDIDATES = 2 ** 16;

/** Every cell value of a tile puzzle: background first, then the tiles in file order. */
const tileValuesOf = (layer: TileRuns): TileValue[] => [".", ...layer.tiles.map((tile) => tile.id)];

/**
 * Whether {@link enumerateTileAnswers} can list each line by trying every value, given which lines
 * it reads and how. Placing runs on a clued line is always cheap enough.
 */
export function tileLinesFeasible(puzzle: Puzzle, by: "rows" | "columns", method: LineMethod): boolean {
  const layer = tileRunsOf(puzzle)!;
  const active = new Set(activeCells(puzzle));
  const values = tileValuesOf(layer).length;
  return linesOf(puzzle)[by].every((line, index) => {
    const clued = method !== "all" && layer[by][index] !== null;
    return (method === "place" && clued) || values ** line.filter((cell) => active.has(cell)).length <= MAX_LINE_CANDIDATES;
  });
}

/**
 * Lists every answer to a small tile puzzle. It chooses each row's (or column's) values by `method`,
 * combines the lines with every assignment of the edges in `"both"` mode, and checks each candidate
 * against every rule. It shares no code with the engine.
 */
export function enumerateTileAnswers(puzzle: Puzzle, by: "rows" | "columns" = "rows", method: LineMethod = "read"): Answer[] {
  const layer = tileRunsOf(puzzle);
  if (layer === null) throw new Error("Tile enumeration only describes puzzles with tile runs");
  const sides = answerModeOf(puzzle) === "colors" ? [] : internalEdges(puzzle);
  const active = new Set(activeCells(puzzle));
  const values = tileValuesOf(layer);
  const choices = linesOf(puzzle)[by].map((line, index): CellTile[][] => {
    const cells = line.filter((cell) => active.has(cell));
    const clue = method === "all" ? null : layer[by][index]!;
    if (method === "place" && clue !== null) return placeRuns(line, active, clue);
    if (values.length ** cells.length > MAX_LINE_CANDIDATES) throw new Error(`Too many values to try on ${by} ${index}`);
    const found: CellTile[][] = [];
    for (let code = 0; code < values.length ** cells.length; code += 1) {
      let rest = code;
      const assigned = cells.map((cell): CellTile => {
        const value = values[rest % values.length]!;
        rest = Math.floor(rest / values.length);
        return [cell, value];
      });
      if (clue === null || sameTileRuns(tileRunsAlong(line, new Map(assigned)), clue)) found.push(assigned);
    }
    return found;
  });
  const candidates = choices.reduce((total, line) => total * line.length, 2 ** sides.length);
  if (candidates > MAX_CANDIDATES) throw new Error(`Too many candidate answers to enumerate: ${candidates}`);

  const answers: Answer[] = [];
  if (candidates === 0) return answers;
  // The crossing lines' clues reject most candidates, so read them before the full check.
  const across = by === "rows" ? "columns" : "rows";
  const crossing = linesOf(puzzle)[across].flatMap((line, index) => {
    const clue = layer[across][index]!;
    return clue === null ? [] : [[line, clue] as const];
  });
  const picked = choices.map(() => 0);
  for (let bits = 0; bits < 2 ** sides.length; bits += 1) {
    const edges = sides.map(([a, b], index): EdgeValue => [a, b, (bits >> index) & 1 ? "border" : "open"]);
    picked.fill(0);
    for (;;) {
      const tiles = picked.flatMap((choice, line) => choices[line]![choice]!);
      const value = new Map(tiles);
      if (crossing.every(([line, clue]) => sameTileRuns(tileRunsAlong(line, value), clue))) {
        const answer: Answer = { colors: [], edges, tiles: tiles.sort(([a], [b]) => a - b) };
        if (satisfies(puzzle, answer)) answers.push(answer);
      }
      let line = 0;
      while (line < picked.length && picked[line] === choices[line]!.length - 1) picked[line++] = 0;
      if (line === picked.length) break;
      picked[line]! += 1;
    }
  }
  // Each edge assignment repeats the tile candidates, so order the answers by tiles, then edges.
  const key = (answer: Answer): string => `${JSON.stringify(answer.tiles)} ${JSON.stringify(answer.edges)}`;
  return answers
    .map((answer) => [key(answer), answer] as const)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([, answer]) => answer);
}

/**
 * The runs along a line of cell IDs: each maximal stretch of one tile as `[length, tile]`, in order.
 * Background, a hole or a different tile ends a stretch.
 */
export function tileRunsAlong(line: readonly number[], value: ReadonlyMap<number, TileValue>): TileRun[] {
  const found: TileRun[] = [];
  let current: TileValue | undefined;
  let length = 0;
  for (const cell of line) {
    const here = value.get(cell);
    if (here !== undefined && here !== "." && here === current) {
      length += 1;
      continue;
    }
    if (current !== undefined && current !== ".") found.push([length, current]);
    current = here;
    length = 1;
  }
  if (current !== undefined && current !== ".") found.push([length, current]);
  return found;
}

const sameTileRuns = (found: readonly TileRun[], clue: readonly TileRun[]): boolean =>
  found.length === clue.length && found.every(([length, tile], index) => length === clue[index]![0] && tile === clue[index]![1]);

/**
 * Every assignment of a line's active cells that a clue allows, built by placing its runs from left
 * to right on unbroken stretches of active cells. The next run starts right after a run of another
 * tile, or at least one cell later after a run of the same tile; every unplaced cell is background.
 */
function placeRuns(line: readonly number[], active: ReadonlySet<number>, clue: readonly TileRun[]): CellTile[][] {
  const placements: CellTile[][] = [];
  const filled = new Map<number, TileValue>();
  const place = (run: number, from: number): void => {
    if (run === clue.length) {
      placements.push(line.filter((cell) => active.has(cell)).map((cell): CellTile => [cell, filled.get(cell) ?? "."]));
      return;
    }
    const [length, tile] = clue[run]!;
    for (let start = from; start + length <= line.length; start += 1) {
      const cells = line.slice(start, start + length);
      if (!cells.every((cell) => active.has(cell))) continue;
      for (const cell of cells) filled.set(cell, tile);
      const next = clue[run + 1];
      place(run + 1, start + length + (next !== undefined && next[1] === tile ? 1 : 0));
      for (const cell of cells) filled.delete(cell);
    }
  };
  place(0, 0);
  return placements;
}

/**
 * Whether a complete answer meets every rule and clue of the puzzle, read directly from the README.
 * It assumes the answer lists the puzzle's variables; callers check that structure themselves.
 */
export function satisfies(puzzle: Puzzle, answer: Answer): boolean {
  const color = new Map<number, Color>(answer.colors);
  const edge = new Map<string, EdgeState>(answer.edges.map(([a, b, state]) => [`${a}-${b}`, state]));

  // A tile layer: each fixed value holds, and every clued line's runs read as its clue.
  const layer = tileRunsOf(puzzle);
  if (layer !== null) {
    const value = new Map<number, TileValue>(answer.tiles ?? []);
    if (layer.fixed.some(([cell, given]) => value.get(cell) !== given)) return false;
    const { rows, columns } = linesOf(puzzle);
    const clued = [...rows.map((line, row) => [layer.rows[row]!, line] as const), ...columns.map((line, column) => [layer.columns[column]!, line] as const)];
    for (const [clue, line] of clued) {
      if (clue !== null && !sameTileRuns(tileRunsAlong(line, value), clue)) return false;
    }
  }

  if (puzzle.colors.some(([cell, given]) => color.get(cell) !== given)) return false;
  if (puzzle.edges.some(([a, b, given]) => edge.get(`${a}-${b}`) !== given)) return false;
  for (const [a, b, relation] of relationsOf(puzzle)) {
    if ((color.get(a) === color.get(b)) !== (relation === "same")) return false;
  }
  if (puzzle.rules.alternate) {
    for (const [a, b] of internalEdges(puzzle)) {
      if (color.get(a) === color.get(b)) return false;
    }
  }
  const runs = runsOf(puzzle);
  if (runs !== null) {
    const { rows, columns } = linesOf(puzzle);
    const clued = [...rows.map((line, row) => [runs.rows[row]!, line] as const), ...columns.map((line, column) => [runs.columns[column]!, line] as const)];
    for (const [clue, line] of clued) {
      if (clue !== null && !sameRuns(runLengths(line, color, runs.ink), clue)) return false;
    }
  }
  // Each count clue counts the final colors of its cells. A line lists its holes too, but a hole
  // has no color and never matches.
  for (const clue of countsOf(puzzle)) {
    if (countedCells(puzzle, clue).filter((cell) => color.get(cell) === clue.color).length !== clue.count) return false;
  }
  // Each path condition compares the final colors at every step, joins the results and may
  // invert the joined result once. Edge states and relation clues on the same sides play no part.
  for (const clue of chainsOf(puzzle)) {
    if (chainVerdict(clue, color) !== true) return false;
  }
  // Regions: cells joined through open edges. A colors-only puzzle has no edges and no region size.
  const parent = new Map<number, number>(activeCells(puzzle).map((cell) => [cell, cell]));
  const find = (cell: number): number => {
    while (parent.get(cell) !== cell) cell = parent.get(cell)!;
    return cell;
  };
  for (const [a, b, state] of answer.edges) {
    if (state === "open") parent.set(find(a), find(b));
  }
  if (answer.edges.some(([a, b, state]) => state === "border" && find(a) === find(b))) return false;
  const regions = new Map<number, number[]>();
  for (const cell of parent.keys()) regions.set(find(cell), [...(regions.get(find(cell)) ?? []), cell]);
  if (puzzle.rules.regionSize !== null) {
    if ([...regions.values()].some((region) => region.length !== puzzle.rules.regionSize)) return false;
  }
  // Each area clue counts the active cells of the region containing its cell.
  for (const [cell, size] of areasOf(puzzle)) {
    if (regions.get(find(cell))!.length !== size) return false;
  }
  // Each difference clue compares the sizes of the regions containing its two cells, which may be
  // one region: then the sizes are equal and only a zero holds.
  for (const [a, b, difference] of differencesOf(puzzle)) {
    const sizeOf = (cell: number): number => regions.get(find(cell))!.length;
    if (Math.abs(sizeOf(a) - sizeOf(b)) !== difference) return false;
  }
  const fits = (allowed: Set<string>, region: number[]): boolean =>
    allowed.has(normalize(region.map((cell) => [cell % puzzle.width, Math.floor(cell / puzzle.width)])));
  const shape = regionShapeOf(puzzle);
  if (shape !== null) {
    const allowed = orientationsOf(shape);
    if (![...regions.values()].every((region) => fits(allowed, region))) return false;
  }
  // Each shape clue compares the whole region containing its cell with its own template, wherever
  // the cell lies in it; several clues in one region must each match.
  for (const [cell, template] of shapesOf(puzzle)) {
    if (!fits(orientationsOf(template), regions.get(find(cell))!)) return false;
  }
  return true;
}

/**
 * The verdict of a path condition on colors that may leave cells blank: `true` when it holds,
 * `false` when it fails, and `undefined` while unsettled. A step with a blank end is undecided. One
 * failed step settles `"all"` as false and one matching step settles `"any"` as true; otherwise the
 * condition waits for every step, whether or not it is negated.
 */
export function chainVerdict(clue: ChainClue, color: ReadonlyMap<number, Color>): boolean | undefined {
  let decided = 0;
  let matched = 0;
  clue.steps.forEach((step, index) => {
    const a = color.get(clue.cells[index]!);
    const b = color.get(clue.cells[index + 1]!);
    if (a === undefined || b === undefined) return;
    decided += 1;
    if ((a === b) === (step === "same")) matched += 1;
  });
  const failed = decided - matched;
  let joined: boolean | undefined;
  if (clue.join === "all") joined = failed > 0 ? false : decided === clue.steps.length ? true : undefined;
  else joined = matched > 0 ? true : decided === clue.steps.length ? false : undefined;
  return joined === undefined ? undefined : joined !== clue.negate;
}

/** Every cell of a count clue's row, column or path, holes included. */
function countedCells(puzzle: Puzzle, { target }: CountClue): readonly number[] {
  if (target.kind === "path") return target.cells;
  const { rows, columns } = linesOf(puzzle);
  return (target.kind === "row" ? rows : columns)[target.index]!;
}

/**
 * Lists every answer to a small colors-only puzzle by assigning one cell at a time in ID order, a
 * second method that shares no search code with {@link enumerateAnswers}. After each assignment it
 * drops the branch when a count clue already has too many matching cells or too few cells left to
 * reach its number, when a path condition is already settled as failing, or when a fixed color,
 * relation or alternation fails between assigned cells. Run clues are checked once every cell has a
 * color.
 */
export function searchColorings(puzzle: Puzzle): Answer[] {
  if (answerModeOf(puzzle) !== "colors") throw new Error("The coloring search only describes colors-only puzzles");
  const cells = activeCells(puzzle);
  const given = new Map(puzzle.colors);
  const pairs: Array<[number, number, boolean]> = [
    ...relationsOf(puzzle).map(([a, b, relation]): [number, number, boolean] => [a, b, relation === "same"]),
    ...(puzzle.rules.alternate ? internalEdges(puzzle).map(([a, b]): [number, number, boolean] => [a, b, false]) : []),
  ];
  const active = new Set(cells);
  const counts = countsOf(puzzle).map((clue) => ({ clue, cells: countedCells(puzzle, clue).filter((cell) => active.has(cell)) }));
  const runs = runsOf(puzzle);
  const lines = linesOf(puzzle);
  const color = new Map<number, Color>();
  const answers: Answer[] = [];

  const consistent = (): boolean => {
    for (const [cell, wanted] of given) if (color.has(cell) && color.get(cell) !== wanted) return false;
    for (const [a, b, same] of pairs) {
      if (color.has(a) && color.has(b) && (color.get(a) === color.get(b)) !== same) return false;
    }
    for (const { clue, cells: counted } of counts) {
      const matched = counted.filter((cell) => color.get(cell) === clue.color).length;
      const open = counted.filter((cell) => !color.has(cell)).length;
      if (matched > clue.count || matched + open < clue.count) return false;
    }
    for (const clue of chainsOf(puzzle)) if (chainVerdict(clue, color) === false) return false;
    return true;
  };

  const assign = (index: number): void => {
    if (!consistent()) return;
    if (index === cells.length) {
      if (runs !== null) {
        const clued = [...lines.rows.map((line, row) => [runs.rows[row]!, line] as const), ...lines.columns.map((line, column) => [runs.columns[column]!, line] as const)];
        if (clued.some(([clue, line]) => clue !== null && !sameRuns(runLengths(line, color, runs.ink), clue))) return;
      }
      answers.push({ colors: cells.map((cell): CellColor => [cell, color.get(cell)!]), edges: [] });
      return;
    }
    for (const choice of ["blue", "yellow"] as const) {
      color.set(cells[index]!, choice);
      assign(index + 1);
    }
    color.delete(cells[index]!);
  };
  assign(0);
  return answers;
}

type Point = readonly [x: number, y: number];

/** A translation-independent key: the cells moved to the top left corner and sorted. */
function normalize(points: readonly Point[]): string {
  const minX = Math.min(...points.map(([x]) => x));
  const minY = Math.min(...points.map(([, y]) => y));
  return points
    .map(([x, y]) => [x - minX, y - minY] as const)
    .sort(([ax, ay], [bx, by]) => ay - by || ax - bx)
    .map(([x, y]) => `${x},${y}`)
    .join(" ");
}

/** The keys of the template turned by zero to three quarter turns, never reflected. */
export function orientationsOf(shape: RegionShape): Set<string> {
  const keys = new Set<string>();
  let points: Point[] = shape.cells.map(([x, y]) => [x, y]);
  for (let turn = 0; turn < 4; turn += 1) {
    keys.add(normalize(points));
    points = points.map(([x, y]) => [-y, x]);
  }
  return keys;
}

/** The solve status that a list of every answer implies. */
export const statusOf = (answers: Answer[]): "none" | "unique" | "multiple" =>
  answers.length === 0 ? "none" : answers.length === 1 ? "unique" : "multiple";

/**
 * Lists every answer to a small borders-only puzzle by tiling its active cells with regions, a
 * second method that shares no code with {@link enumerateAnswers}. With a region shape it places
 * each distinct quarter-turn orientation of the template at every offset; otherwise it grows every
 * connected region of the required size, or of any size. Each tiling becomes one answer whose
 * edges are open inside regions and borders between them.
 */
export function enumerateTilings(puzzle: Puzzle): Answer[] {
  if (answerModeOf(puzzle) !== "borders") throw new Error("Tilings only describe borders-only puzzles");
  const { width, height } = puzzle;
  const active = new Set(activeCells(puzzle));
  const shape = regionShapeOf(puzzle);
  const size = puzzle.rules.regionSize;

  const neighbors = (cell: number): number[] =>
    [
      cell % width > 0 ? cell - 1 : -1,
      cell % width < width - 1 ? cell + 1 : -1,
      cell - width,
      cell + width,
    ].filter((next) => active.has(next));

  /** Every connected set of free cells that contains `first`, optionally of exactly `count` cells. */
  const grow = (first: number, free: Set<number>, count: number | null): number[][] => {
    const seen = new Set<string>();
    const found: number[][] = [];
    const visit = (region: number[]): void => {
      const id = [...region].sort((a, b) => a - b).join(",");
      if (seen.has(id)) return;
      seen.add(id);
      if (count === null || region.length === count) found.push(region);
      if (count !== null && region.length >= count) return;
      for (const cell of region) {
        for (const next of neighbors(cell)) {
          if (free.has(next) && !region.includes(next)) visit([...region, next]);
        }
      }
    };
    visit([first]);
    return found;
  };

  /** Every placement of the template on free cells that covers `first`. */
  const place = (first: number, free: Set<number>): number[][] => {
    if (shape === null) return [];
    const orientations = new Map<string, Array<[number, number]>>();
    let points = shape.cells.map(([x, y]): [number, number] => [x, y]);
    for (let turn = 0; turn < 4; turn += 1) {
      const minX = Math.min(...points.map(([x]) => x));
      const minY = Math.min(...points.map(([, y]) => y));
      const moved = points.map(([x, y]): [number, number] => [x - minX, y - minY]);
      orientations.set(JSON.stringify([...moved].sort((a, b) => a[1] - b[1] || a[0] - b[0])), moved);
      points = points.map(([x, y]): [number, number] => [y, -x]);
    }
    const placements: number[][] = [];
    for (const cells of orientations.values()) {
      for (let dy = -height; dy <= height; dy += 1) {
        for (let dx = -width; dx <= width; dx += 1) {
          const region = cells.map(([x, y]) => [x + dx, y + dy] as const);
          if (region.some(([x, y]) => x < 0 || y < 0 || x >= width || y >= height)) continue;
          const ids = region.map(([x, y]) => y * width + x);
          if (ids.includes(first) && ids.every((cell) => free.has(cell))) placements.push(ids);
        }
      }
    }
    return placements;
  };

  const tilings: number[][][] = [];
  const tile = (free: Set<number>, regions: number[][]): void => {
    if (free.size === 0) {
      tilings.push(regions);
      return;
    }
    const first = Math.min(...free);
    const options =
      shape === null
        ? grow(first, free, size)
        : size !== null && size !== shape.cells.length
          ? []
          : place(first, free);
    for (const region of options) {
      tile(new Set([...free].filter((cell) => !region.includes(cell))), [...regions, region]);
    }
  };
  tile(active, []);

  const regionIn = (regions: number[][], cell: number): number[] => regions.find((region) => region.includes(cell))!;
  const sizeIn = (regions: number[][], cell: number): number => regionIn(regions, cell).length;
  return tilings
    .filter((regions) => shapesOf(puzzle).every(([cell, template]) => covers(template, regionIn(regions, cell), width)))
    .filter((regions) => areasOf(puzzle).every(([cell, size]) => sizeIn(regions, cell) === size))
    .filter((regions) =>
      differencesOf(puzzle).every(([a, b, difference]) => Math.abs(sizeIn(regions, a) - sizeIn(regions, b)) === difference),
    )
    .map((regions): Answer => {
      const regionOf = new Map(regions.flatMap((region, index) => region.map((cell) => [cell, index])));
      return {
        colors: [],
        edges: internalEdges(puzzle).map(
          ([a, b]): EdgeValue => [a, b, regionOf.get(a) === regionOf.get(b) ? "open" : "border"],
        ),
      };
    })
    .filter((answer) =>
      puzzle.edges.every(([a, b, given]) =>
        answer.edges.some(([x, y, state]) => x === a && y === b && state === given),
      ),
    );
}

/**
 * Whether some quarter turn of `shape`, moved so that its first cell in reading order lands on the
 * region's first cell, covers exactly the region's cells. Unlike {@link orientationsOf}, it compares
 * sets of board cell IDs rather than normalized keys, so the two enumerations share no matching code.
 */
function covers(shape: RegionShape, region: readonly number[], width: number): boolean {
  if (shape.cells.length !== region.length) return false;
  const want = new Set(region);
  const anchor = Math.min(...region);
  const [ax, ay] = [anchor % width, Math.floor(anchor / width)];
  let points = shape.cells.map(([x, y]): [number, number] => [x, y]);
  for (let turn = 0; turn < 4; turn += 1) {
    const [fx, fy] = points.reduce((best, point) =>
      point[1] < best[1] || (point[1] === best[1] && point[0] < best[0]) ? point : best,
    );
    const moved = points.map(([x, y]) => [x - fx + ax, y - fy + ay] as const);
    if (moved.every(([x, y]) => x >= 0 && x < width && y >= 0 && want.has(y * width + x))) return true;
    points = points.map(([x, y]): [number, number] => [y, -x]);
  }
  return false;
}
