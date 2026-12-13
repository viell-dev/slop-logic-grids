import {
  MAX_COUNT,
  MAX_COUNTS,
  MAX_DIFFERENCE,
  MAX_INKS as MAX_TILE_INKS,
  MAX_RUN_LENGTH,
  MAX_RUNS_PER_LINE,
  MAX_TILES,
  TILE_BACKGROUND,
  answerModeOf,
  areasOf,
  chainsOf,
  countCells,
  countsOf,
  differencesOf,
  regionShapeOf,
  relationsOf,
  runsOf,
  shapesOf,
  tileRunsOf,
  type AreaClue,
  type ChainClue,
  type CountClue,
  type DifferenceClue,
  type Puzzle,
  type RegionShape,
  type ShapeClue,
  type CellTile,
  type Tile,
  type TileLine,
  type TileRuns,
} from "../engine";
import {
  LEGACY_MAX_SIDE,
  MAX_REGION_SIZE,
  activeCellIds,
  cellCount,
  cellName,
  clampTitle,
  columnName,
  edgeKey,
  edgeName,
  fitSide,
  holeSet,
  remapCell,
  type AnswerMode,
  type CellColor,
  type EdgeState,
  type Relation,
  type RelationClue,
  type Rules,
  type RunLine,
  type Runs,
} from "./geometry";
import { chainProblem, copyChain, MAX_CHAINS } from "./chains";
import { countTargetProblem } from "./counts";
import { copyShape, sortShapeCells } from "./shapes";
import { hintFields } from "./writtenHints";

export {
  MAX_COUNT,
  MAX_COUNTS,
  MAX_DIFFERENCE,
  MAX_TILE_INKS,
  MAX_TILES,
  TILE_BACKGROUND,
  answerModeOf,
  areasOf,
  chainsOf,
  countCells,
  countsOf,
  differencesOf,
  regionShapeOf,
  relationsOf,
  runsOf,
  shapesOf,
  tileRunsOf,
};
export { chainProblem, chainText, copyChain, MAX_CHAINS } from "./chains";
export { countTargetName, countTargetProblem, countText, countWarnings, MAX_PATH_CELLS, MIN_PATH_CELLS } from "./counts";

/** The smallest and largest size an area clue may give, whether or not the board can hold it. */
export const MIN_AREA_SIZE = 1;
export const MAX_AREA_SIZE = MAX_REGION_SIZE;

/** A zero difference permits both a shared region and two distinct regions of the same size. */
export const MIN_DIFFERENCE = 0;

/** How a relation clue reads in labels and messages. */
export const RELATION_TEXT: Readonly<Record<Relation, string>> = { same: "same color", different: "different colors" };

/** Whether players color the cells in this answer mode. */
export function asksColors(mode: AnswerMode): boolean {
  return mode !== "borders";
}

/** Whether players draw borders in this answer mode. */
export function asksBorders(mode: AnswerMode): boolean {
  return mode !== "colors";
}

/** The editable content of a puzzle, whatever file version carries it. */
interface Parts {
  version: Puzzle["version"];
  title: string;
  authorHints?: string[];
  width: number;
  height: number;
  answerMode: AnswerMode;
  holes: number[];
  colors: [number, CellColor][];
  edges: [number, number, EdgeState][];
  relations: RelationClue[];
  /** Area clues: `[cell, size]`, one per marked cell. */
  areas: AreaClue[];
  /** Size difference clues: `[a, b, difference]`, lower cell first, one per marked side. */
  differences: DifferenceClue[];
  /** Shape clues: `[cell, shape]`, one per marked cell. */
  shapes: ShapeClue[];
  /** Count clues in the author's order, which the file keeps. */
  counts: CountClue[];
  /** Path conditions in the author's order, which the file keeps. */
  chains: ChainClue[];
  /** The tile palette and its run clues, which replace the two-color layer, or `null`. */
  tileRuns: TileRuns | null;
  rules: Rules;
}

function partsOf(puzzle: Puzzle): Parts {
  return {
    version: puzzle.version,
    title: puzzle.title,
    ...hintFields(puzzle.authorHints),
    width: puzzle.width,
    height: puzzle.height,
    answerMode: answerModeOf(puzzle),
    holes: [...puzzle.holes],
    colors: puzzle.colors.map(([id, color]): [number, CellColor] => [id, color]),
    edges: puzzle.edges.map(([a, b, state]): [number, number, EdgeState] => [a, b, state]),
    relations: relationsOf(puzzle).map(([a, b, relation]): RelationClue => [a, b, relation]),
    areas: areasOf(puzzle).map(([cell, size]): AreaClue => [cell, size]),
    differences: differencesOf(puzzle).map(([a, b, difference]): DifferenceClue => [a, b, difference]),
    shapes: shapesOf(puzzle).map(([cell, shape]): ShapeClue => [cell, copyShape(shape)!]),
    counts: countsOf(puzzle).map(copyCount),
    chains: chainsOf(puzzle).map(copyChain),
    tileRuns: copyTileRuns(tileRunsOf(puzzle)),
    rules: {
      alternate: puzzle.rules.alternate,
      regionSize: puzzle.rules.regionSize,
      regionShape: copyShape(regionShapeOf(puzzle)),
      runs: copyRuns(runsOf(puzzle)),
    },
  };
}

/** A deep copy of a count clue, keeping a path's cells in their drawn order. */
export function copyCount(clue: CountClue): CountClue {
  const { color, count, target, display } = clue;
  return {
    color,
    count,
    target: target.kind === "path" ? { kind: "path", cells: [...target.cells] } : { kind: target.kind, index: target.index },
    display,
  };
}

/** A deep copy, so an edit never shares clue lists with the puzzle it came from. */
export function copyRuns(runs: Runs | null): Runs | null {
  if (runs === null) return null;
  const copyLine = (line: RunLine): RunLine => (line === null ? null : [...line]);
  return { ink: runs.ink, rows: runs.rows.map(copyLine), columns: runs.columns.map(copyLine) };
}

/**
 * A deep copy that keeps the author's order of inks, tiles, fixed values and clues, and the
 * spelling of every color.
 */
export function copyTileRuns(tiles: TileRuns): TileRuns;
export function copyTileRuns(tiles: TileRuns | null): TileRuns | null;
export function copyTileRuns(tiles: TileRuns | null): TileRuns | null {
  if (tiles === null) return null;
  const copyLine = (line: TileLine): TileLine => (line === null ? null : line.map(([length, tile]) => [length, tile]));
  return {
    background: tiles.background,
    inks: tiles.inks.map(({ id, color }) => ({ id, color })),
    tiles: tiles.tiles.map((tile): Tile =>
      tile.kind === "solid"
        ? { id: tile.id, kind: "solid", ink: tile.ink }
        : { id: tile.id, kind: tile.kind, top: tile.top, bottom: tile.bottom },
    ),
    fixed: tiles.fixed.map(([cell, value]): CellTile => [cell, value]),
    rows: tiles.rows.map(copyLine),
    columns: tiles.columns.map(copyLine),
  };
}

/**
 * The version a new color and region board starts at. Version 14 only widens version 10's limits,
 * so a board that fits them stays readable by older copies of the app until an edit needs more.
 */
export const SMALL_BOARD_VERSION = 10;

/** The version that allows boards wider or taller than {@link LEGACY_MAX_SIDE} and longer run clues. */
export const LARGE_BOARD_VERSION = 14;

/**
 * Versions 4 to 10 allow at most eight runs on a line and runs of at most eight cells, which equals
 * the largest side those versions allow.
 */
const LEGACY_RUN_LIMIT = LEGACY_MAX_SIDE;

/** Whether a line of run clues, two-color or tile, needs version 14's longer limits. */
function exceedsLegacyRuns(line: readonly (number | readonly [number, ...unknown[]])[] | null): boolean {
  if (line === null) return false;
  if (line.length > LEGACY_RUN_LIMIT) return true;
  return line.some((run) => (typeof run === "number" ? run : run[0]) > LEGACY_RUN_LIMIT);
}

/**
 * Whether the content needs version 14: a side longer than {@link LEGACY_MAX_SIDE} cells, or a row
 * or column clue, two-color or tile, with more than eight runs or a run longer than eight cells.
 */
function needsLargeBoard(parts: Parts): boolean {
  if (parts.width > LEGACY_MAX_SIDE || parts.height > LEGACY_MAX_SIDE) return true;
  const lines = [
    ...(parts.rules.runs?.rows ?? []),
    ...(parts.rules.runs?.columns ?? []),
    ...(parts.tileRuns?.rows ?? []),
    ...(parts.tileRuns?.columns ?? []),
  ];
  return lines.some(exceedsLegacyRuns);
}

/** Whether a puzzle is stored as version 14 or needs it, so its sides may be longer than eight cells. */
export function isLargeBoard(puzzle: Puzzle): boolean {
  return puzzle.version >= LARGE_BOARD_VERSION || needsLargeBoard(partsOf(puzzle));
}

/**
 * Preserve the file version until an edit requires an upgrade: version 2 for answer modes and
 * relation clues, version 3 for a region shape, version 4 for row and column runs, version 5 for
 * area clues, version 6 for size difference clues, version 7 for shape clues, version 8 for count
 * clues, version 9 for path conditions, version 10 for a tile palette, and version 14 for a side
 * longer than eight cells or a run clue beyond eight runs or eight cells. Removing a feature or
 * shrinking the board keeps the current version. Undoing the upgrade restores the previous version.
 */
function fromParts(parts: Parts): Puzzle {
  const { title, width, height, answerMode, holes, colors, edges, relations, areas, differences, shapes, counts, chains } = parts;
  const board = { title, ...hintFields(parts.authorHints), width, height };
  const { alternate, regionSize, regionShape, runs } = parts.rules;
  const { tileRuns } = parts;
  if (parts.version >= LARGE_BOARD_VERSION || needsLargeBoard(parts)) {
    // Version 14 has exactly version 10's fields, in the same order, with larger limits.
    const rules = { alternate, regionSize, regionShape, runs };
    const clues = { colors, edges, relations, areas, differences, shapes, counts, chains };
    return { version: LARGE_BOARD_VERSION, ...board, answerMode, holes, ...clues, tileRuns, rules };
  }
  if (tileRuns !== null || parts.version >= 10) {
    // Version 10 puts the tile palette after the path conditions and before the rules.
    const rules = { alternate, regionSize, regionShape, runs };
    const clues = { colors, edges, relations, areas, differences, shapes, counts, chains };
    return { version: 10, ...board, answerMode, holes, ...clues, tileRuns, rules };
  }
  const chained = chains.length > 0 || parts.version >= 9;
  const counted = chained || counts.length > 0 || parts.version >= 8;
  if (counted || shapes.length > 0 || parts.version >= 7) {
    // Versions 8 and 9 add count clues and then path conditions to version 7's list of fields.
    const rules = { alternate, regionSize, regionShape, runs };
    const v7 = { ...board, answerMode, holes, colors, edges, relations, areas, differences, shapes, rules };
    if (chained) return { version: 9, ...v7, counts, chains };
    return counted ? { version: 8, ...v7, counts } : { version: 7, ...v7 };
  }
  if (differences.length > 0 || parts.version >= 6) {
    const rules = { alternate, regionSize, regionShape, runs };
    return {
      version: 6,
      ...board,
      answerMode,
      holes,
      colors,
      edges,
      relations,
      areas,
      differences,
      rules,
    };
  }
  if (areas.length > 0 || parts.version >= 5) {
    const rules = { alternate, regionSize, regionShape, runs };
    return { version: 5, ...board, answerMode, holes, colors, edges, relations, areas, rules };
  }
  if (runs === null && parts.version < 4) {
    if (regionShape === null && parts.version < 3) {
      if (parts.version === 1 && answerMode === "both" && relations.length === 0) {
        return { version: 1, ...board, holes, colors, edges, rules: { alternate, regionSize } };
      }
      const rules = { alternate, regionSize };
      return { version: 2, ...board, answerMode, holes, colors, edges, relations, rules };
    }
    const rules = { alternate, regionSize, regionShape };
    return { version: 3, ...board, answerMode, holes, colors, edges, relations, rules };
  }
  const rules = { alternate, regionSize, regionShape, runs };
  return { version: 4, ...board, answerMode, holes, colors, edges, relations, rules };
}

function sortParts(parts: Parts): Parts {
  parts.holes.sort((x, y) => x - y);
  parts.colors.sort((x, y) => x[0] - y[0]);
  parts.edges.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  parts.relations.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  parts.areas.sort((x, y) => x[0] - y[0]);
  parts.differences.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  parts.shapes.sort((x, y) => x[0] - y[0]);
  for (const [, clue] of parts.shapes) clue.cells = sortShapeCells(clue.cells);
  const shape = parts.rules.regionShape;
  if (shape !== null) shape.cells = sortShapeCells(shape.cells);
  return parts;
}

/**
 * Keeps an edited puzzle within the format: a borders-only puzzle has no tile palette, and a tile
 * palette replaces the two-color layer, so every two-color clue and rule stays inactive beside it.
 * Border clues and rules are independent and stay.
 */
function settleTiles(parts: Parts): void {
  if (!asksColors(parts.answerMode)) parts.tileRuns = null;
  if (parts.tileRuns === null) return;
  parts.colors = [];
  parts.relations = [];
  parts.counts = [];
  parts.chains = [];
  parts.rules.alternate = false;
  parts.rules.runs = null;
}

/**
 * Puzzles are plain data. Every edit returns a fresh, normalized object, so a puzzle can be stored,
 * exported, or posted to the worker without carrying reactive proxies.
 */
export function clonePuzzle(puzzle: Puzzle): Puzzle {
  return fromParts(partsOf(puzzle));
}

export function normalizePuzzle(puzzle: Puzzle): Puzzle {
  return fromParts(sortParts(partsOf(puzzle)));
}

function edit(puzzle: Puzzle, change: (parts: Parts) => void): Puzzle {
  const parts = partsOf(puzzle);
  change(parts);
  settleTiles(parts);
  return fromParts(sortParts(parts));
}

/** A stable identity for the puzzle's content, used to detect stale results. */
export function puzzleKey(puzzle: Puzzle): string {
  return JSON.stringify(normalizePuzzle(puzzle));
}

/**
 * A board without clues or rules. Sides are rounded and kept within 1 to 25 cells. A board of
 * at most eight by eight cells starts at version 10, which older copies of the app can open; a
 * larger one starts at version 14.
 */
export function blankPuzzle(width = 3, height = 2, answerMode: AnswerMode = "both"): Puzzle {
  return fromParts({
    version: SMALL_BOARD_VERSION,
    title: "Untitled puzzle",
    width: fitSide(width),
    height: fitSide(height),
    answerMode,
    holes: [],
    colors: [],
    edges: [],
    relations: [],
    areas: [],
    differences: [],
    shapes: [],
    counts: [],
    chains: [],
    tileRuns: null,
    rules: { alternate: false, regionSize: null, regionShape: null, runs: null },
  });
}

const sameSide = (low: number, high: number) => (item: readonly [number, number, ...unknown[]]) =>
  item[0] === low && item[1] === high;

export function colorClue(puzzle: Puzzle, id: number): CellColor | null {
  return puzzle.colors.find(([cell]) => cell === id)?.[1] ?? null;
}

export function edgeClue(puzzle: Puzzle, a: number, b: number): EdgeState | null {
  return puzzle.edges.find(sameSide(Math.min(a, b), Math.max(a, b)))?.[2] ?? null;
}

export function relationClue(puzzle: Puzzle, a: number, b: number): Relation | null {
  return relationsOf(puzzle).find(sameSide(Math.min(a, b), Math.max(a, b)))?.[2] ?? null;
}

/** The size an area clue gives for the region containing a cell, or `null` when it has none. */
export function areaClue(puzzle: Puzzle, id: number): number | null {
  return areasOf(puzzle).find(([cell]) => cell === id)?.[1] ?? null;
}

/** The size difference a side gives, or `null` when it has none. */
export function differenceClue(puzzle: Puzzle, a: number, b: number): number | null {
  return differencesOf(puzzle).find(sameSide(Math.min(a, b), Math.max(a, b)))?.[2] ?? null;
}

/** The shape a shape clue gives for the region containing a cell, or `null` when it has none. */
export function shapeClue(puzzle: Puzzle, id: number): RegionShape | null {
  return shapesOf(puzzle).find(([cell]) => cell === id)?.[1] ?? null;
}

export function shapeClueMap(puzzle: Puzzle): Map<number, RegionShape> {
  return new Map(shapesOf(puzzle).map(([id, shape]) => [id, shape]));
}

export function differenceClueMap(puzzle: Puzzle): Map<string, number> {
  return new Map(differencesOf(puzzle).map(([a, b, difference]) => [edgeKey(a, b), difference]));
}

export function areaClueMap(puzzle: Puzzle): Map<number, number> {
  return new Map(areasOf(puzzle).map(([id, size]) => [id, size]));
}

export function colorClueMap(puzzle: Puzzle): Map<number, CellColor> {
  return new Map(puzzle.colors.map(([id, color]) => [id, color]));
}

export function edgeClueMap(puzzle: Puzzle): Map<string, EdgeState> {
  return new Map(puzzle.edges.map(([a, b, state]) => [edgeKey(a, b), state]));
}

export function relationClueMap(puzzle: Puzzle): Map<string, Relation> {
  return new Map(relationsOf(puzzle).map(([a, b, relation]) => [edgeKey(a, b), relation]));
}

export function withColorClue(puzzle: Puzzle, id: number, color: CellColor | null): Puzzle {
  return edit(puzzle, (parts) => {
    parts.colors = parts.colors.filter(([cell]) => cell !== id);
    if (color !== null) parts.colors.push([id, color]);
  });
}

/**
 * Gives the size of the region containing a cell, or removes the clue with `null`. A size is kept
 * within the format's range even when the board cannot hold it. Adding the first area clue upgrades
 * the file to version 5. Color clues on the same cell are unaffected.
 */
export function withAreaClue(puzzle: Puzzle, id: number, size: number | null): Puzzle {
  return edit(puzzle, (parts) => {
    parts.areas = parts.areas.filter(([cell]) => cell !== id);
    if (size !== null) parts.areas.push([id, Math.min(MAX_AREA_SIZE, Math.max(MIN_AREA_SIZE, Math.round(size)))]);
  });
}

/**
 * Gives the shape of the region containing a cell, or removes the clue with `null`. The template is
 * stored as drawn, whatever its size, so an impossible clue stays editable. Adding the first shape
 * clue upgrades the file to version 7. Color and area clues on the same cell are unaffected.
 */
export function withShapeClue(puzzle: Puzzle, id: number, shape: RegionShape | null): Puzzle {
  return edit(puzzle, (parts) => {
    parts.shapes = parts.shapes.filter(([cell]) => cell !== id);
    if (shape !== null) parts.shapes.push([id, copyShape(shape)!]);
  });
}

/**
 * Puts a count clue at a zero-based position in the list, which keeps the author's order: an index
 * equal to the length appends, an existing index replaces that clue, and `null` removes it. The
 * count is kept within 0 to {@link MAX_COUNT} even when the target cannot hold it, and a display
 * that does not suit the target becomes its default, `"start"` or `"solid"`. Adding the first count
 * upgrades the file to version 8.
 *
 * A borders-only puzzle has no colors to count and a full list has no room, so adding then returns
 * the puzzle unchanged. Throws a `RangeError` for an index outside the list or a target the board
 * cannot hold, as {@link countTargetProblem} explains.
 */
export function withCountClue(puzzle: Puzzle, index: number, clue: CountClue | null): Puzzle {
  const length = countsOf(puzzle).length;
  const last = clue === null ? length - 1 : length;
  if (!Number.isInteger(index) || index < 0 || index > last) {
    throw new RangeError(`There is no count clue at position ${index}; the puzzle has ${length}.`);
  }
  if (clue === null) {
    return edit(puzzle, (parts) => {
      parts.counts.splice(index, 1);
    });
  }
  if (!asksColors(answerModeOf(puzzle)) || (index === length && length >= MAX_COUNTS)) return puzzle;
  const problem = countTargetProblem(puzzle, clue.target);
  if (problem !== null) throw new RangeError(problem);
  const display = clue.target.kind === "path"
    ? (clue.display === "dashed" ? "dashed" : "solid")
    : (clue.display === "end" ? "end" : "start");
  const stored = copyCount({ ...clue, count: Math.min(MAX_COUNT, Math.max(0, Math.round(clue.count))), display });
  return edit(puzzle, (parts) => {
    parts.counts.splice(index, index === length ? 0 : 1, stored);
  });
}

/**
 * Puts a path condition at a zero-based position in the list, which keeps the author's order: an
 * index equal to the length appends, an existing index replaces that condition, and `null` removes
 * it. The cells and steps are stored in the order given, so reversing a path is a replacement with
 * both lists reversed. A display other than `"dashed"` becomes `"solid"`. Adding the first
 * condition upgrades the file to version 9.
 *
 * A borders-only puzzle has no colors to compare and a full list has no room, so adding then returns
 * the puzzle unchanged. Throws a `RangeError` for an index outside the list, or for a path the board
 * cannot hold or steps that do not fit it, as {@link chainProblem} explains.
 */
export function withChainClue(puzzle: Puzzle, index: number, clue: ChainClue | null): Puzzle {
  const length = chainsOf(puzzle).length;
  const last = clue === null ? length - 1 : length;
  if (!Number.isInteger(index) || index < 0 || index > last) {
    throw new RangeError(`There is no path condition at position ${index}; the puzzle has ${length}.`);
  }
  if (clue === null) {
    return edit(puzzle, (parts) => {
      parts.chains.splice(index, 1);
    });
  }
  if (!asksColors(answerModeOf(puzzle)) || (index === length && length >= MAX_CHAINS)) return puzzle;
  const problem = chainProblem(puzzle, clue);
  if (problem !== null) throw new RangeError(problem);
  const stored = copyChain({
    ...clue,
    join: clue.join === "any" ? "any" : "all",
    negate: clue.negate === true,
    display: clue.display === "dashed" ? "dashed" : "solid",
  });
  return edit(puzzle, (parts) => {
    parts.chains.splice(index, index === length ? 0 : 1, stored);
  });
}

export function withEdgeClue(puzzle: Puzzle, a: number, b: number, state: EdgeState | null): Puzzle {
  const low = Math.min(a, b);
  const high = Math.max(a, b);
  return edit(puzzle, (parts) => {
    parts.edges = parts.edges.filter((item) => !sameSide(low, high)(item));
    if (state !== null) parts.edges.push([low, high, state]);
  });
}

/**
 * Gives the difference in size between the regions on either side of a side, or removes the clue
 * with `null`. A difference is kept within the format's range even when the board cannot hold it.
 * Adding the first difference upgrades the file to version 6. A fixed side and a color relation on
 * the same side are unaffected.
 */
export function withDifferenceClue(puzzle: Puzzle, a: number, b: number, difference: number | null): Puzzle {
  const low = Math.min(a, b);
  const high = Math.max(a, b);
  return edit(puzzle, (parts) => {
    parts.differences = parts.differences.filter((item) => !sameSide(low, high)(item));
    if (difference !== null) {
      parts.differences.push([low, high, Math.min(MAX_DIFFERENCE, Math.max(MIN_DIFFERENCE, Math.round(difference)))]);
    }
  });
}

/** Removes every clue from a side: its fixed state, color relation and size difference. */
export function withSideCleared(puzzle: Puzzle, a: number, b: number): Puzzle {
  return withDifferenceClue(withRelationClue(withEdgeClue(puzzle, a, b, null), a, b, null), a, b, null);
}

export function withRelationClue(puzzle: Puzzle, a: number, b: number, relation: Relation | null): Puzzle {
  const low = Math.min(a, b);
  const high = Math.max(a, b);
  return edit(puzzle, (parts) => {
    parts.relations = parts.relations.filter((item) => !sameSide(low, high)(item));
    if (relation !== null) parts.relations.push([low, high, relation]);
  });
}

export type EditResult = { ok: true; puzzle: Puzzle } | { ok: false; message: string };

/**
 * Cuts an active cell out of the board, or restores a hole. Clues on a cut cell are removed, including
 * its fixed tile and every count clue and path condition whose path visits it. Row and column counts
 * and tile clues stay and read the remaining cells.
 */
export function withHoleToggled(puzzle: Puzzle, id: number): EditResult {
  if (holeSet(puzzle).has(id)) {
    const puzzleWithCell = edit(puzzle, (parts) => {
      parts.holes = parts.holes.filter((hole) => hole !== id);
    });
    return { ok: true, puzzle: puzzleWithCell };
  }
  if (activeCellIds(puzzle).length <= 1) {
    return { ok: false, message: "A puzzle needs at least one cell, so the last cell cannot be cut." };
  }
  const touches = (item: readonly [number, number, ...unknown[]]): boolean => item[0] === id || item[1] === id;
  return {
    ok: true,
    puzzle: edit(puzzle, (parts) => {
      parts.holes.push(id);
      parts.colors = parts.colors.filter(([cell]) => cell !== id);
      parts.areas = parts.areas.filter(([cell]) => cell !== id);
      parts.shapes = parts.shapes.filter(([cell]) => cell !== id);
      parts.edges = parts.edges.filter((item) => !touches(item));
      parts.relations = parts.relations.filter((item) => !touches(item));
      parts.differences = parts.differences.filter((item) => !touches(item));
      // A line reads whatever active cells remain, but a path through the cut cell is lost whole.
      parts.counts = parts.counts.filter(({ target }) => target.kind !== "path" || !target.cells.includes(id));
      parts.chains = parts.chains.filter(({ cells }) => !cells.includes(id));
      // A hole takes no tile. Tile clues stay with their line, which the hole now breaks.
      if (parts.tileRuns !== null) parts.tileRuns.fixed = parts.tileRuns.fixed.filter(([cell]) => cell !== id);
    }),
  };
}

/**
 * Resizes the board from its top-left corner, keeping holes and clues whose cells remain on it.
 * Cells keep their row and column, so their IDs change with the width. Row and column counts and
 * run clues stay with their line while it exists. A count's path or a path condition follows its
 * cells by row and column and is removed whole when any of its cells leaves the board. Sides are
 * rounded and kept within 1 to 25 cells.
 *
 * A side longer than eight cells upgrades the file to version 14. Shrinking keeps the version, and
 * undo restores the previous one. `resizeLosses` in `resize.ts` lists what a resize would remove.
 */
export function withSize(puzzle: Puzzle, width: number, height: number): Puzzle {
  const nextWidth = fitSide(width);
  const nextHeight = fitSide(height);
  const remap = (id: number): number | null => remapCell(puzzle.width, nextWidth, nextHeight, id);
  return edit(puzzle, (parts) => {
    let holes = parts.holes.map(remap).filter((id): id is number => id !== null);
    // A board made only of holes is invalid; restore every cell rather than refuse the resize.
    if (holes.length >= nextWidth * nextHeight) holes = [];
    const holeIds = new Set(holes);
    const keep = (id: number | null): id is number => id !== null && !holeIds.has(id);
    // Cells keep their row and column, so neighbors stay neighbors with the lower ID first.
    const remapSide = <T>([a, b, value]: [number, number, T]): [number, number, T] | null => {
      const nextA = remap(a);
      const nextB = remap(b);
      return keep(nextA) && keep(nextB) ? [nextA, nextB, value] : null;
    };
    parts.width = nextWidth;
    parts.height = nextHeight;
    parts.holes = holes;
    parts.colors = parts.colors.flatMap(([id, color]): [number, CellColor][] => {
      const next = remap(id);
      return keep(next) ? [[next, color]] : [];
    });
    parts.areas = parts.areas.flatMap(([id, size]): AreaClue[] => {
      const next = remap(id);
      return keep(next) ? [[next, size]] : [];
    });
    parts.shapes = parts.shapes.flatMap(([id, shape]): ShapeClue[] => {
      const next = remap(id);
      return keep(next) ? [[next, shape]] : [];
    });
    parts.edges = parts.edges.map(remapSide).filter((item) => item !== null);
    parts.relations = parts.relations.map(remapSide).filter((item) => item !== null);
    parts.differences = parts.differences.map(remapSide).filter((item) => item !== null);
    parts.counts = parts.counts.flatMap((clue): CountClue[] => {
      const { target } = clue;
      if (target.kind !== "path") return target.index < (target.kind === "row" ? nextHeight : nextWidth) ? [clue] : [];
      const cells = target.cells.map(remap);
      return cells.every(keep) ? [{ ...clue, target: { kind: "path", cells } }] : [];
    });
    parts.chains = parts.chains.flatMap((clue): ChainClue[] => {
      const cells = clue.cells.map(remap);
      return cells.every(keep) ? [{ ...clue, cells }] : [];
    });
    // Each clue stays with its row or column; lines added at the bottom or right start without one.
    const runs = parts.rules.runs;
    if (runs !== null) {
      parts.rules.runs = { ink: runs.ink, rows: fitLines(runs.rows, nextHeight), columns: fitLines(runs.columns, nextWidth) };
    }
    const tiles = parts.tileRuns;
    if (tiles !== null) {
      tiles.fixed = tiles.fixed.flatMap(([id, value]): CellTile[] => {
        const next = remap(id);
        return keep(next) ? [[next, value]] : [];
      });
      tiles.rows = fitLines(tiles.rows, nextHeight);
      tiles.columns = fitLines(tiles.columns, nextWidth);
    }
  });
}

function fitLines<Line>(lines: readonly (Line | null)[], count: number): (Line | null)[] {
  return Array.from({ length: count }, (_, index) => lines[index] ?? null);
}

/**
 * Sets the given rules and keeps the others, leaving off any rule that the puzzle's answer mode
 * cannot use. Setting a region shape upgrades the file to version 3, and row and column runs to
 * version 4.
 */
export function withRules(puzzle: Puzzle, changes: Partial<Rules>): Puzzle {
  const mode = answerModeOf(puzzle);
  return edit(puzzle, (parts) => {
    const { alternate, regionSize: size, regionShape, runs } = { ...parts.rules, ...changes };
    parts.rules = {
      alternate: asksColors(mode) && alternate,
      regionSize:
        !asksBorders(mode) || size === null ? null : Math.min(MAX_REGION_SIZE, Math.max(1, Math.round(size))),
      regionShape: asksBorders(mode) ? copyShape(regionShape) : null,
      runs: asksColors(mode) && runs !== null ? fitRuns(runs, parts.width, parts.height) : null,
    };
  });
}

/** Gives a run rule exactly one entry per row and column, keeping the clues each line already has. */
function fitRuns(runs: Runs, width: number, height: number): Runs {
  const copy = copyRuns(runs)!;
  return { ink: copy.ink, rows: fitLines(copy.rows, height), columns: fitLines(copy.columns, width) };
}

/**
 * Turns the row and column run rule on with no clues and blue as the ink, or off. Clues are lost
 * when it is turned off; undo brings them back.
 */
export function withRunsEnabled(puzzle: Puzzle, enabled: boolean): Puzzle {
  if (enabled === (runsOf(puzzle) !== null)) return puzzle;
  const empty = (count: number): RunLine[] => Array.from({ length: count }, () => null);
  return withRules(puzzle, {
    runs: enabled ? { ink: "blue", rows: empty(puzzle.height), columns: empty(puzzle.width) } : null,
  });
}

/** Replaces every row and column clue at once, as the clue editor saves them. */
export function withRunLines(puzzle: Puzzle, rows: readonly RunLine[], columns: readonly RunLine[]): Puzzle {
  const runs = runsOf(puzzle);
  if (runs === null) return puzzle;
  return withRules(puzzle, { runs: { ink: runs.ink, rows: [...rows], columns: [...columns] } });
}

/**
 * Chooses which stored color is ink. Clues and marks keep their stored colors, so the cells that
 * were background become ink and the other way round.
 */
export function withRunInk(puzzle: Puzzle, ink: CellColor): Puzzle {
  const runs = runsOf(puzzle);
  if (runs === null || runs.ink === ink) return puzzle;
  return withRules(puzzle, { runs: { ...runs, ink } });
}

/** Requires every region to match the template, or drops the requirement with `null`. */
export function withRegionShape(puzzle: Puzzle, shape: RegionShape | null): Puzzle {
  return withRules(puzzle, { regionShape: shape });
}

/**
 * Changes what players answer. Clues and rules about a kind of answer the new mode does not ask for
 * are removed, as the file format requires; {@link modeChangeLosses} lists them beforehand. A tile
 * palette is a color answer, so a borders-only puzzle loses it and keeps its file version.
 */
export function withAnswerMode(puzzle: Puzzle, mode: AnswerMode): Puzzle {
  return edit(puzzle, (parts) => {
    parts.answerMode = mode;
    if (!asksColors(mode)) {
      parts.colors = [];
      parts.relations = [];
      parts.rules.alternate = false;
      parts.rules.runs = null;
      parts.counts = [];
      parts.chains = [];
      parts.tileRuns = null;
    }
    if (!asksBorders(mode)) {
      parts.edges = [];
      parts.areas = [];
      parts.differences = [];
      parts.shapes = [];
      parts.rules.regionSize = null;
      parts.rules.regionShape = null;
    }
  });
}

const plural = (count: number, noun: string, nouns = `${noun}s`): string => `${count} ${count === 1 ? noun : nouns}`;

/** How many play marks of each kind an attempt holds. Region paint only exists in borders-only play. */
export interface MarkCounts {
  colors: number;
  borders: number;
  paint?: number;
  /** Tiles and background marks placed on a tile puzzle. */
  tiles?: number;
}

/**
 * Describes what switching to another answer mode would remove: clues, rules, and, when counts are
 * given, the play marks of a kind the new mode no longer asks for. Region paint only helps players
 * of a borders-only puzzle, so leaving that mode removes it even when borders remain.
 */
export function modeChangeLosses(
  puzzle: Puzzle,
  mode: AnswerMode,
  marks: MarkCounts = { colors: 0, borders: 0 },
): string[] {
  const losses: string[] = [];
  const current = answerModeOf(puzzle);
  if (asksColors(current) && !asksColors(mode)) {
    if (puzzle.colors.length > 0) losses.push(plural(puzzle.colors.length, "fixed color clue"));
    const relations = relationsOf(puzzle).length;
    if (relations > 0) losses.push(plural(relations, "same or different color clue"));
    if (puzzle.rules.alternate) losses.push("the alternating colors rule");
    const runs = runsOf(puzzle);
    if (runs !== null) {
      const clues = cluedCount(runs);
      losses.push(
        clues === 0 ? "the row and column runs rule" : `the row and column runs rule and its ${plural(clues, "clue")}`,
      );
    }
    const counts = countsOf(puzzle).length;
    if (counts > 0) losses.push(plural(counts, "color count clue"));
    const chains = chainsOf(puzzle).length;
    if (chains > 0) losses.push(plural(chains, "path condition"));
    if (marks.colors > 0) losses.push(`${plural(marks.colors, "cell color")} marked in Play`);
    losses.push(...tileLosses(puzzle, marks));
  }
  if (asksBorders(current) && !asksBorders(mode)) {
    if (puzzle.edges.length > 0) losses.push(`${plural(puzzle.edges.length, "fixed side clue")} (border or open)`);
    const size = puzzle.rules.regionSize;
    if (size !== null) losses.push(`the region size rule (${plural(size, "cell")})`);
    const shape = regionShapeOf(puzzle);
    if (shape !== null) losses.push(`the region shape rule (${plural(shape.cells.length, "cell")})`);
    const areas = areasOf(puzzle).length;
    if (areas > 0) losses.push(plural(areas, "area size clue"));
    const differences = differencesOf(puzzle).length;
    if (differences > 0) losses.push(plural(differences, "area difference clue"));
    const shapes = shapesOf(puzzle).length;
    if (shapes > 0) losses.push(plural(shapes, "cell shape clue"));
    if (marks.borders > 0) losses.push(`${plural(marks.borders, "border")} drawn in Play`);
  }
  const paint = marks.paint ?? 0;
  if (current === "borders" && mode !== "borders" && paint > 0) losses.push(`${plural(paint, "cell")} painted in Play`);
  return losses;
}

/** What removing the tile palette takes with it: the palette, its clues, fixed tiles and play marks. */
function tileLosses(puzzle: Puzzle, marks: MarkCounts): string[] {
  const tiles = tileRunsOf(puzzle);
  if (tiles === null) return [];
  const losses: string[] = [];
  const clues = tileCluedCount(tiles);
  const palette = `the tile palette (${plural(tiles.tiles.length, "tile")}, ${plural(tiles.inks.length, "ink")})`;
  losses.push(clues === 0 ? palette : `${palette} and its ${plural(clues, "row and column clue")}`);
  if (tiles.fixed.length > 0) losses.push(plural(tiles.fixed.length, "fixed tile"));
  const placed = marks.tiles ?? 0;
  if (placed > 0) losses.push(`${plural(placed, "tile")} placed in Play`);
  return losses;
}

/**
 * Describes what turning the tile palette on or off would remove, for a confirmation. Turning it on
 * replaces the two-color layer: fixed colors, relation clues, the alternating and run rules, counts,
 * path conditions, and the cell colors marked in Play. Turning it off removes the palette, its
 * clues and fixed tiles, and the tiles placed in Play. Border clues, rules and marks always stay.
 * The list is empty when nothing would change, including on a borders-only puzzle, which cannot
 * have tiles.
 */
export function tileModeLosses(
  puzzle: Puzzle,
  enabling: boolean,
  marks: MarkCounts = { colors: 0, borders: 0 },
): string[] {
  const current = tileRunsOf(puzzle) !== null;
  if (enabling === current || !asksColors(answerModeOf(puzzle))) return [];
  if (!enabling) return tileLosses(puzzle, marks);
  const losses: string[] = [];
  if (puzzle.colors.length > 0) losses.push(plural(puzzle.colors.length, "fixed color clue"));
  const relations = relationsOf(puzzle).length;
  if (relations > 0) losses.push(plural(relations, "same or different color clue"));
  if (puzzle.rules.alternate) losses.push("the alternating colors rule");
  const runs = runsOf(puzzle);
  if (runs !== null) {
    const clues = cluedCount(runs);
    losses.push(
      clues === 0 ? "the row and column runs rule" : `the row and column runs rule and its ${plural(clues, "clue")}`,
    );
  }
  const counts = countsOf(puzzle).length;
  if (counts > 0) losses.push(plural(counts, "color count clue"));
  const chains = chainsOf(puzzle).length;
  if (chains > 0) losses.push(plural(chains, "path condition"));
  if (marks.colors > 0) losses.push(`${plural(marks.colors, "cell color")} marked in Play`);
  return losses;
}

/** The palette a new tile puzzle starts with: white W and the two diagonal splits A and B. */
export function defaultTileRuns(width: number, height: number): TileRuns {
  return {
    background: "#161820",
    inks: [
      { id: 1, color: "#ffffff" },
      { id: 2, color: "#187ea8" },
      { id: 3, color: "#ffb54d" },
    ],
    tiles: [
      { id: "W", kind: "solid", ink: 1 },
      { id: "A", kind: "rising", top: 2, bottom: 3 },
      { id: "B", kind: "falling", top: 2, bottom: 3 },
    ],
    fixed: [],
    rows: Array.from({ length: height }, () => null),
    columns: Array.from({ length: width }, () => null),
  };
}

/**
 * Replaces the whole tile palette with its clues, or removes it with `null`. The value is copied as
 * given: inks, tiles and clues keep their order and spelling, including references the format
 * would reject, which {@link tileRunsProblems} explains. Only what the board decides is adjusted:
 * every row and column gets exactly one line, and a fixed value stays only on an active cell, the
 * last one given for a cell winning.
 *
 * Turning tiles on upgrades the file to version 10 and removes the two-color layer they replace:
 * fixed colors, relation clues, the alternating and run rules, counts and path conditions.
 * {@link tileModeLosses} lists them beforehand. Border clues and rules stay. Turning tiles off keeps
 * the file version. A borders-only puzzle has no colors to replace and is returned unchanged.
 */
export function withTileRuns(puzzle: Puzzle, value: TileRuns | null): Puzzle {
  if (value === null) return tileRunsOf(puzzle) === null ? puzzle : edit(puzzle, (parts) => void (parts.tileRuns = null));
  if (!asksColors(answerModeOf(puzzle))) return puzzle;
  return edit(puzzle, (parts) => {
    const tiles = copyTileRuns(value);
    const holes = new Set(parts.holes);
    const cells = parts.width * parts.height;
    const fixed = new Map<number, string>();
    for (const [cell, tile] of tiles.fixed) {
      if (Number.isInteger(cell) && cell >= 0 && cell < cells && !holes.has(cell)) fixed.set(cell, tile);
    }
    tiles.fixed = [...fixed];
    tiles.rows = fitLines(tiles.rows, parts.height);
    tiles.columns = fitLines(tiles.columns, parts.width);
    parts.tileRuns = tiles;
  });
}

/** The fixed tile or background of a cell, or `null` when it has none or the puzzle has no tiles. */
export function tileClue(puzzle: Puzzle, id: number): string | null {
  return tileRunsOf(puzzle)?.fixed.find(([cell]) => cell === id)?.[1] ?? null;
}

export function tileClueMap(puzzle: Puzzle): Map<number, string> {
  return new Map(tileRunsOf(puzzle)?.fixed.map(([id, value]) => [id, value]) ?? []);
}

/** A palette's tile with this ID, or `undefined`. */
export function tileOf(tiles: Pick<TileRuns, "tiles">, id: string): Tile | undefined {
  return tiles.tiles.find((tile) => tile.id === id);
}

/** Whether a value can be placed on a cell: the background or one of the palette's tiles. */
export function isTileValue(tiles: Pick<TileRuns, "tiles">, value: unknown): value is string {
  return value === TILE_BACKGROUND || (typeof value === "string" && tileOf(tiles, value) !== undefined);
}

/**
 * Fixes a cell to a tile or to the background (`"."`), or frees it with `null`. Returns the puzzle
 * unchanged without a tile palette, on a hole or a cell off the board, and for a value the palette
 * does not hold.
 */
export function withTileClue(puzzle: Puzzle, id: number, value: string | null): Puzzle {
  const tiles = tileRunsOf(puzzle);
  if (tiles === null || !Number.isInteger(id) || id < 0 || id >= cellCount(puzzle) || holeSet(puzzle).has(id)) return puzzle;
  if (value !== null && !isTileValue(tiles, value)) return puzzle;
  if (tileClue(puzzle, id) === value) return puzzle;
  return edit(puzzle, (parts) => {
    const fixed = parts.tileRuns!.fixed;
    const index = fixed.findIndex(([cell]) => cell === id);
    if (value === null) fixed.splice(index, 1);
    else if (index < 0) fixed.push([id, value]);
    else fixed[index] = [id, value];
  });
}

/** Replaces every row and column tile clue at once, as the clue editor saves them. */
export function withTileLines(puzzle: Puzzle, rows: readonly TileLine[], columns: readonly TileLine[]): Puzzle {
  const tiles = tileRunsOf(puzzle);
  if (tiles === null) return puzzle;
  return withTileRuns(puzzle, { ...tiles, rows: [...rows], columns: [...columns] });
}

const COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

/**
 * Explains everything in a tile palette that the file format rejects, so an author can repair it
 * before sharing: malformed colors and IDs, repeated IDs, tiles naming a missing ink or the same ink
 * twice, and fixed values or clues naming a missing tile. A well-formed clue that no answer can
 * satisfy is not a problem here. The list is empty for a valid palette.
 */
export function tileRunsProblems(tiles: TileRuns): string[] {
  const problems: string[] = [];
  const list = (names: readonly string[]): string => [...new Set(names)].join(", ");
  if (!COLOR_PATTERN.test(tiles.background)) problems.push("The background color must be # and six hex digits.");
  if (tiles.inks.length === 0) problems.push("The palette needs at least one ink.");
  if (tiles.tiles.length === 0) problems.push("The palette needs at least one tile.");
  const inkIds = tiles.inks.map(({ id }) => id);
  const badInkIds = inkIds.filter((id) => !Number.isInteger(id) || id < 1 || id > MAX_TILE_INKS);
  if (badInkIds.length > 0) problems.push(`Ink IDs must be whole numbers from 1 to ${MAX_TILE_INKS}: ${list(badInkIds.map(String))}.`);
  const repeatedInks = inkIds.filter((id, index) => inkIds.indexOf(id) !== index);
  if (repeatedInks.length > 0) problems.push(`Each ink needs its own ID. Repeated: ${list(repeatedInks.map(String))}.`);
  const badColors = tiles.inks.filter(({ color }) => !COLOR_PATTERN.test(color)).map(({ id }) => String(id));
  if (badColors.length > 0) problems.push(`Ink ${list(badColors)}: the color must be # and six hex digits.`);
  const tileIds = tiles.tiles.map(({ id }) => id);
  const badTileIds = tileIds.filter((id) => !/^[A-Z]$/.test(id));
  if (badTileIds.length > 0) problems.push(`Tile IDs must be one letter from A to Z: ${list(badTileIds)}.`);
  const repeatedTiles = tileIds.filter((id, index) => tileIds.indexOf(id) !== index);
  if (repeatedTiles.length > 0) problems.push(`Each tile needs its own ID. Repeated: ${list(repeatedTiles)}.`);
  const inks = new Set(inkIds);
  for (const tile of tiles.tiles) {
    const used = tile.kind === "solid" ? [tile.ink] : [tile.top, tile.bottom];
    const missing = used.filter((ink) => !inks.has(ink));
    if (missing.length > 0) problems.push(`Tile ${tile.id} uses ink ${list(missing.map(String))}, which the palette does not have.`);
    else if (tile.kind !== "solid" && tile.top === tile.bottom) {
      problems.push(`Tile ${tile.id} is split, so its two halves need different inks.`);
    }
  }
  const known = new Set(tileIds);
  const lostFixed = tiles.fixed.filter(([, value]) => value !== TILE_BACKGROUND && !known.has(value));
  if (lostFixed.length > 0) {
    problems.push(
      `${plural(lostFixed.length, "fixed cell")} ${lostFixed.length === 1 ? "names" : "name"} a tile the palette does not have: ${list(lostFixed.map(([, value]) => value))}.`,
    );
  }
  const lines: [string, TileLine][] = [
    ...tiles.rows.map((line, index): [string, TileLine] => [`Row ${index + 1}`, line]),
    ...tiles.columns.map((line, index): [string, TileLine] => [`Column ${columnName(index)}`, line]),
  ];
  for (const [name, line] of lines) {
    if (line === null) continue;
    const missing = line.map(([, tile]) => tile).filter((tile) => !known.has(tile));
    if (missing.length > 0) {
      const background = missing.includes(TILE_BACKGROUND) ? " The background cannot form a run." : "";
      problems.push(`${name} names ${list(missing)}, which the palette does not have.${background}`);
    }
    if (line.length > MAX_RUNS_PER_LINE) problems.push(`${name} lists ${line.length} runs; a line holds at most ${MAX_RUNS_PER_LINE}.`);
    if (line.some(([length]) => !Number.isInteger(length) || length < 1 || length > MAX_RUN_LENGTH)) {
      problems.push(`${name} needs every run length to be a whole number from 1 to ${MAX_RUN_LENGTH}.`);
    }
  }
  return problems;
}

/** Which tiles of a palette the fixed cells and clues use, so removing one can be confirmed first. */
export function tilesInUse(tiles: TileRuns): Set<string> {
  const used = new Set<string>();
  for (const [, value] of tiles.fixed) if (value !== TILE_BACKGROUND) used.add(value);
  for (const line of [...tiles.rows, ...tiles.columns]) for (const [, tile] of line ?? []) used.add(tile);
  return used;
}

export function withTitle(puzzle: Puzzle, title: string): Puzzle {
  return edit(puzzle, (parts) => {
    parts.title = clampTitle(title);
  });
}

/** Counts relation clues that can never hold, which leaves the puzzle without an answer. */
export function relationConflicts(puzzle: Puzzle): { alternation: number; givens: number } {
  const givens = colorClueMap(puzzle);
  let alternation = 0;
  let fixed = 0;
  for (const [a, b, relation] of relationsOf(puzzle)) {
    if (puzzle.rules.alternate && relation === "same") alternation += 1;
    const first = givens.get(a);
    const second = givens.get(b);
    if (first !== undefined && second !== undefined && (first === second) !== (relation === "same")) fixed += 1;
  }
  return { alternation, givens: fixed };
}

/**
 * Explains area clues that no answer can satisfy: a size larger than the board's active cells, or
 * one that disagrees with the size or shape required of every region.
 */
export function areaWarnings(puzzle: Puzzle): string[] {
  const areas = areasOf(puzzle);
  const warnings: string[] = [];
  const active = activeCount(puzzle);
  const tooLarge = areas.filter(([, size]) => size > active).length;
  if (tooLarge > 0) {
    warnings.push(
      `${plural(tooLarge, "area size")} ${tooLarge === 1 ? "is" : "are"} larger than the board's ${plural(active, "active cell")}, so the puzzle has no answer.`,
    );
  }
  const fixed = puzzle.rules.regionSize ?? regionShapeOf(puzzle)?.cells.length ?? null;
  const conflict = areas.find(([, size]) => size !== fixed);
  if (fixed !== null && conflict) {
    const [id, size] = conflict;
    const requirement = puzzle.rules.regionSize === null
      ? `The required shape has ${plural(fixed, "cell")}`
      : `The fixed region size is ${fixed}`;
    warnings.push(
      `${cellName(puzzle.width, id)} calls for ${plural(size, "cell")}. ${requirement}, so the puzzle has no answer.`,
    );
  }
  return warnings;
}

/**
 * Explains size differences that no answer can satisfy: a positive difference across a side fixed
 * open, which keeps both cells in one region; a positive difference while every region must have
 * the same size; and one too large for two regions on the board's active cells.
 */
export function differenceWarnings(puzzle: Puzzle): string[] {
  const differences = differencesOf(puzzle);
  const warnings: string[] = [];
  const name = (a: number, b: number): string => edgeName(puzzle.width, a, b);
  const open = differences.find(([a, b, difference]) => difference > 0 && edgeClue(puzzle, a, b) === "open");
  if (open) {
    const [a, b, difference] = open;
    warnings.push(
      `Side ${name(a, b)} is fixed open, so its cells share a region and cannot differ by ${difference}. The puzzle has no answer.`,
    );
  }
  const fixed = puzzle.rules.regionSize ?? regionShapeOf(puzzle)?.cells.length ?? null;
  const equal = differences.find(([, , difference]) => difference > 0);
  if (fixed !== null && equal) {
    const [a, b, difference] = equal;
    warnings.push(
      `Side ${name(a, b)} calls for a difference of ${difference}, but every region has ${plural(fixed, "cell")}, so the puzzle has no answer.`,
    );
  }
  // Two separate regions hold at least one cell each, so they differ by at most two fewer than the board.
  const active = activeCount(puzzle);
  const largest = Math.max(0, active - 2);
  const tooLarge = differences.find(([, , difference]) => difference > largest);
  if (tooLarge) {
    const [a, b, difference] = tooLarge;
    warnings.push(
      `Side ${name(a, b)} calls for a difference of ${difference}. With ${active} active cells, the difference can be at most ${largest}. The puzzle has no answer.`,
    );
  }
  return warnings;
}

/** How a size difference on a side reads in labels: what it requires of the two regions. */
export function differenceText(difference: number): string {
  return difference === 0
    ? "area difference 0 (one region, or two of equal size)"
    : `area difference ${difference} (two regions, one with ${plural(difference, "more cell", "more cells")})`;
}

export function cluedCount(runs: Runs): number {
  return [...runs.rows, ...runs.columns].filter((line) => line !== null).length;
}

/** How many rows and columns of a tile puzzle have a clue, an explicitly empty one included. */
export function tileCluedCount(tiles: Pick<TileRuns, "rows" | "columns">): number {
  return [...tiles.rows, ...tiles.columns].filter((line) => line !== null).length;
}

/**
 * Whether players may leave cells blank and have them read as background when checking. A
 * two-color puzzle allows it in Colors mode with every line clued. A tile puzzle allows it with
 * every line clued whether or not it also asks for borders, which are answered separately.
 */
export function blanksAreBackground(puzzle: Puzzle): boolean {
  const lines = puzzle.width + puzzle.height;
  const tiles = tileRunsOf(puzzle);
  if (tiles !== null) {
    const complete = tiles.rows.length === puzzle.height && tiles.columns.length === puzzle.width;
    return asksColors(answerModeOf(puzzle)) && complete && tileCluedCount(tiles) === lines;
  }
  const runs = runsOf(puzzle);
  return answerModeOf(puzzle) === "colors" && runs !== null && cluedCount(runs) === lines;
}

export function describeRules(puzzle: Puzzle): string[] {
  const mode = answerModeOf(puzzle);
  const runs = runsOf(puzzle);
  const lines: string[] = [];
  const tiles = tileRunsOf(puzzle);
  if (tiles !== null && asksColors(mode)) {
    const borders = mode === "both" ? ", and draw borders to divide the board into regions" : "";
    lines.push(
      blanksAreBackground(puzzle)
        ? `Place the tiles${borders}. Blank cells count as background when checking your answer.`
        : `Give every cell a tile or mark it as background${borders}.`,
    );
    lines.push(
      "Each clue beside a row or column lists its stretches of tiles in order, left to right, then top to bottom: a length and the tile that fills it. Two stretches of the same tile have at least one background cell or a hole between them. Stretches of different tiles may touch.",
    );
    if (tiles.tiles.some((tile) => tile.kind !== "solid")) {
      lines.push(
        "A tile split along a diagonal is one value that fills its whole cell. The two diagonal directions are different tiles, even in the same colors.",
      );
    }
    const clues = [...tiles.rows, ...tiles.columns];
    if (clues.some((line) => line !== null && line.length === 0)) lines.push("A line marked 0 has no tiles.");
    if (clues.some((line) => line === null)) lines.push("A line without a clue can hold any tiles.");
  } else if (runs !== null) {
    if (blanksAreBackground(puzzle)) {
      lines.push("Mark the ink cells. Blank cells count as background when checking your answer.");
    } else if (mode === "both") {
      lines.push("Mark every cell as ink or background, and draw borders to divide the board into regions.");
    } else {
      lines.push("Mark every cell as ink or background.");
    }
    lines.push(
      "The numbers beside a row or column give the lengths of its stretches of ink in order: left to right, then top to bottom. At least one background cell or a hole separates two stretches.",
    );
    if ([...runs.rows, ...runs.columns].some((line) => line !== null && line.length === 0)) {
      lines.push("A line marked 0 has no ink.");
    }
    if ([...runs.rows, ...runs.columns].some((line) => line === null)) {
      lines.push("A line without numbers can hold any ink.");
    }
  } else if (mode === "colors") lines.push("Color every cell blue or yellow.");
  else if (mode === "borders") {
    lines.push(
      "Divide the board into regions of cells joined through open sides. Draw borders, paint the cells, or combine the two.",
    );
  }
  else lines.push("Color every cell blue or yellow, and draw borders to divide the board into regions.");
  if (puzzle.rules.alternate) {
    const opposite = runs === null ? "have opposite colors" : "differ: one is ink and the other background";
    lines.push(`Cells that share a side ${opposite}${mode === "both" ? ", even across a border" : ""}.`);
  }
  const relations = relationsOf(puzzle);
  if (relations.length > 0) {
    const kinds = new Set(relations.map(([, , relation]) => relation));
    const parts: string[] = [];
    if (kinds.has("same")) parts.push(runs === null ? "= have the same color" : "= are both ink or both background");
    if (kinds.has("different")) parts.push(runs === null ? "≠ have different colors" : "≠ are one ink and one background");
    lines.push(`Cells on either side of ${parts.join(", and of ")}${mode === "both" ? ", whether or not a border separates them" : ""}.`);
  }
  if (puzzle.rules.regionSize !== null) {
    const size = puzzle.rules.regionSize;
    lines.push(`Every region of cells joined through open sides has exactly ${plural(size, "cell")}.`);
  }
  if (areasOf(puzzle).length > 0) {
    lines.push("A number in a cell counts the cells of the region containing it, including that cell.");
  }
  const differences = differencesOf(puzzle);
  if (differences.length > 0) {
    lines.push(
      "A number on a side gives the difference in size between the regions containing the two cells beside it.",
    );
    if (differences.some(([, , difference]) => difference === 0)) {
      lines.push(
        "A 0 allows one region containing both cells, or two regions of the same size. A fixed border on that side rules out the single region.",
      );
    }
  }
  if (shapesOf(puzzle).length > 0) {
    lines.push(
      "A lettered shape in a cell gives the shape of the region containing it, turned by quarter turns but never flipped over. The cell can be any part of the shape. The shape key lists every lettered shape in full.",
    );
  }
  if (countsOf(puzzle).length > 0) {
    lines.push(
      "A count beside a row or column, or on a line drawn through cells, gives exactly how many of those cells have the color it names. Holes are not counted, and a line crossing a side or another clue adds no rule of its own.",
    );
    if (runs !== null) {
      const background = runs.ink === "blue" ? "yellow" : "blue";
      lines.push(`Counts name colors: here ${runs.ink} is ink and ${background} is background.`);
    }
  }
  const chains = chainsOf(puzzle);
  if (chains.length > 0) {
    const alike = runs === null ? "the same color" : "both ink or both background";
    lines.push(
      `A path condition follows a line drawn through cells and compares each step: = asks for ${alike} and ≠ for a change. Its key says whether every step or at least one must match, and some keys require that statement to fail instead. Only colors matter: a side, relation or other clue the line crosses changes nothing.`,
    );
  }
  if (regionShapeOf(puzzle) !== null) {
    lines.push("Every region has the shape shown below. It may be turned by quarter turns but never flipped over.");
  }
  if (asksBorders(mode)) lines.push("Every border separates two different regions.");
  return lines;
}

export function activeCount(puzzle: Puzzle): number {
  return cellCount(puzzle) - puzzle.holes.length;
}
