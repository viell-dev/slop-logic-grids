import type { Answer, CellTile, Puzzle } from "../engine";
import { activeCellIds, edgeKey, internalEdges, type CellColor, type EdgeRef, type EdgeState } from "./geometry";
import {
  answerModeOf,
  asksBorders,
  asksColors,
  blanksAreBackground,
  colorClueMap,
  edgeClueMap,
  isTileValue,
  tileClueMap,
  tileRunsOf,
  TILE_BACKGROUND,
  type MarkCounts,
} from "./puzzle";
import { isPaint, readRegions, type Paint } from "./regions";

/**
 * A player's marks. Given clues are never stored here, so the original puzzle cannot change while
 * playing. Unmarked shared sides count as open, the way an undrawn line reads on paper. Marks only
 * exist for the kinds of answer the puzzle asks for.
 *
 * `paint` exists only in a borders-only puzzle, where it is another way to show regions and never an
 * answer of its own; `colors` are answer values in the modes that ask for them.
 *
 * `tiles` exist only in a tile puzzle, where they take the place of `colors`: each marked cell
 * holds a tile ID or `"."` for confirmed background. A cell without a mark is undecided, which is
 * never the same as background. Borders stay independent of tiles when the puzzle asks for both.
 */
export interface Attempt {
  readonly colors: ReadonlyMap<number, CellColor>;
  readonly borders: ReadonlySet<string>;
  readonly paint: ReadonlyMap<number, Paint>;
  readonly tiles: ReadonlyMap<number, string>;
}

export function emptyAttempt(): Attempt {
  return { colors: new Map(), borders: new Set(), paint: new Map(), tiles: new Map() };
}

export function isAttemptEmpty(attempt: Attempt): boolean {
  return attempt.colors.size === 0 && attempt.borders.size === 0 && attempt.paint.size === 0 && attempt.tiles.size === 0;
}

/** How many marks of each kind an attempt holds, as the loss confirmations count them. */
export function markCounts(attempt: Attempt): Required<MarkCounts> {
  return {
    colors: attempt.colors.size,
    borders: attempt.borders.size,
    paint: attempt.paint.size,
    tiles: attempt.tiles.size,
  };
}

/** Marks a cell with a tile ID or `"."` for background, or clears the mark with `null`. */
export function withAttemptTile(attempt: Attempt, id: number, value: string | null): Attempt {
  const tiles = new Map(attempt.tiles);
  if (value === null) tiles.delete(id);
  else tiles.set(id, value);
  return { ...attempt, tiles };
}

export function withAttemptColor(attempt: Attempt, id: number, color: CellColor | null): Attempt {
  const colors = new Map(attempt.colors);
  if (color === null) colors.delete(id);
  else colors.set(id, color);
  return { ...attempt, colors };
}

export function withAttemptBorder(attempt: Attempt, key: string, border: boolean): Attempt {
  const borders = new Set(attempt.borders);
  if (border) borders.add(key);
  else borders.delete(key);
  return { ...attempt, borders };
}

/**
 * Drops marks that no longer apply after the author changed the puzzle. A tile puzzle keeps tiles in
 * place of colors, and only values its palette still holds; any other puzzle keeps no tiles.
 */
export function sanitizeAttempt(puzzle: Puzzle, attempt: Attempt): Attempt {
  const mode = answerModeOf(puzzle);
  const active = new Set(activeCellIds(puzzle));
  const givenColors = colorClueMap(puzzle);
  const givenEdges = edgeClueMap(puzzle);
  const edgeKeys = new Set(internalEdges(puzzle).map((edge) => edge.key));
  const palette = asksColors(mode) ? tileRunsOf(puzzle) : null;
  const givenTiles = tileClueMap(puzzle);
  const colors = asksColors(mode) && palette === null
    ? new Map([...attempt.colors].filter(([id]) => active.has(id) && !givenColors.has(id)))
    : new Map<number, CellColor>();
  const tiles = palette === null
    ? new Map<number, string>()
    : new Map(
        [...attempt.tiles].filter(([id, value]) => active.has(id) && !givenTiles.has(id) && isTileValue(palette, value)),
      );
  const borders = asksBorders(mode)
    ? new Set([...attempt.borders].filter((key) => edgeKeys.has(key) && !givenEdges.has(key)))
    : new Set<string>();
  const paint =
    mode === "borders" ? new Map([...attempt.paint].filter(([id]) => active.has(id))) : new Map<number, Paint>();
  const unchanged =
    colors.size === attempt.colors.size &&
    borders.size === attempt.borders.size &&
    paint.size === attempt.paint.size &&
    tiles.size === attempt.tiles.size;
  return unchanged ? attempt : { colors, borders, paint, tiles };
}

/**
 * `problem` says why a borders-only attempt cannot be read as one partition; `uncolored` is then
 * empty.
 */
export type AnswerBuild =
  | { complete: true; answer: Answer }
  | { complete: false; uncolored: number[]; problem?: string };

/**
 * Builds the complete answer the engine expects, including givens, sorted ascending by IDs. The list
 * for a kind of answer the puzzle does not ask for is empty. A borders-only answer is the partition
 * that the borders and paint describe together.
 *
 * A tile puzzle's answer has no colors and a `tiles` entry for every active cell, fixed cells
 * included; other answers have no `tiles`. An unmarked cell is undecided and leaves the answer
 * incomplete. Only with `fillTileBackground`, and only when every row and column has a clue, is each
 * unmarked cell sent as background; the stored marks never change.
 */
export function attemptToAnswer(puzzle: Puzzle, attempt: Attempt, fillTileBackground = false): AnswerBuild {
  const mode = answerModeOf(puzzle);
  if (mode === "borders") {
    const { answer, problem } = readRegions(puzzle, attempt);
    return problem === null ? { complete: true, answer } : { complete: false, uncolored: [], problem };
  }
  const givenColors = colorClueMap(puzzle);
  const givenEdges = edgeClueMap(puzzle);
  const colors: [number, CellColor][] = [];
  const uncolored: number[] = [];
  const palette = tileRunsOf(puzzle);
  const tiles: CellTile[] = [];
  if (palette !== null) {
    const givenTiles = tileClueMap(puzzle);
    const fill = fillTileBackground && blanksAreBackground(puzzle);
    for (const id of activeCellIds(puzzle)) {
      const marked = attempt.tiles.get(id);
      const value = givenTiles.get(id) ?? (isTileValue(palette, marked) ? marked : fill ? TILE_BACKGROUND : undefined);
      if (value === undefined) uncolored.push(id);
      else tiles.push([id, value]);
    }
  } else if (asksColors(mode)) {
    for (const id of activeCellIds(puzzle)) {
      const color = givenColors.get(id) ?? attempt.colors.get(id);
      if (color === undefined) uncolored.push(id);
      else colors.push([id, color]);
    }
  }
  if (uncolored.length > 0) return { complete: false, uncolored };
  const edges = asksBorders(mode)
    ? internalEdges(puzzle).map((edge): [number, number, EdgeState] => [
        edge.a,
        edge.b,
        givenEdges.get(edge.key) ?? (attempt.borders.has(edge.key) ? "border" : "open"),
      ])
    : [];
  return { complete: true, answer: palette === null ? { colors, edges } : { colors, edges, tiles } };
}

export interface AnswerView {
  readonly colors: ReadonlyMap<number, CellColor>;
  readonly edges: ReadonlyMap<string, EdgeState>;
  /** Every active cell's tile ID or `"."` in a tile puzzle's answer, and empty otherwise. */
  readonly tiles: ReadonlyMap<number, string>;
}

export function answerView(answer: Answer): AnswerView {
  return {
    colors: new Map(answer.colors.map(([id, color]) => [id, color])),
    edges: new Map(answer.edges.map(([a, b, state]) => [edgeKey(a, b), state])),
    tiles: new Map((answer.tiles ?? []).map(([id, value]) => [id, value])),
  };
}

export interface AnswerDifference {
  readonly cells: number[];
  readonly edges: EdgeRef[];
}

/**
 * The answer variables on which two answers differ, limited to the kinds the puzzle asks for. A
 * cell differs when its color or its tile value does; tiles compare by ID, never by appearance.
 */
export function answerDifference(puzzle: Puzzle, first: Answer, second: Answer): AnswerDifference {
  const mode = answerModeOf(puzzle);
  const x = answerView(first);
  const y = answerView(second);
  return {
    cells: asksColors(mode)
      ? activeCellIds(puzzle).filter(
          (id) => x.colors.get(id) !== y.colors.get(id) || x.tiles.get(id) !== y.tiles.get(id),
        )
      : [],
    edges: asksBorders(mode)
      ? internalEdges(puzzle).filter((edge) => x.edges.get(edge.key) !== y.edges.get(edge.key))
      : [],
  };
}

export interface StoredAttempt {
  colors: [number, CellColor][];
  borders: [number, number][];
  /** Written only when there is paint, so an attempt without any is stored as it always was. */
  paint?: [number, Paint][];
  /** Written only when there are tile marks, so every other attempt is stored as it always was. */
  tiles?: CellTile[];
}

export function storeAttempt(attempt: Attempt): StoredAttempt {
  const stored: StoredAttempt = {
    colors: [...attempt.colors].sort((x, y) => x[0] - y[0]),
    borders: [...attempt.borders]
      .map((key): [number, number] => {
        const [a, b] = key.split("-").map(Number);
        return [a ?? 0, b ?? 0];
      })
      .sort((x, y) => x[0] - y[0] || x[1] - y[1]),
  };
  if (attempt.paint.size > 0) stored.paint = [...attempt.paint].sort((x, y) => x[0] - y[0]);
  if (attempt.tiles.size > 0) stored.tiles = [...attempt.tiles].sort((x, y) => x[0] - y[0]);
  return stored;
}

/** Reads a stored attempt defensively; anything malformed is dropped rather than trusted. */
export function restoreAttempt(puzzle: Puzzle, value: unknown): Attempt {
  if (typeof value !== "object" || value === null) return emptyAttempt();
  const record = value as Record<string, unknown>;
  const colors = new Map<number, CellColor>();
  const borders = new Set<string>();
  const paint = new Map<number, Paint>();
  const tiles = new Map<number, string>();
  if (Array.isArray(record.colors)) {
    for (const item of record.colors as unknown[]) {
      if (!Array.isArray(item)) continue;
      const [id, color] = item as unknown[];
      if (Number.isInteger(id) && (color === "blue" || color === "yellow")) colors.set(id as number, color);
    }
  }
  if (Array.isArray(record.borders)) {
    for (const item of record.borders as unknown[]) {
      if (!Array.isArray(item)) continue;
      const [a, b] = item as unknown[];
      if (Number.isInteger(a) && Number.isInteger(b)) borders.add(edgeKey(a as number, b as number));
    }
  }
  // Drafts saved before paint existed have no such list.
  if (Array.isArray(record.paint)) {
    for (const item of record.paint as unknown[]) {
      if (!Array.isArray(item)) continue;
      const [id, name] = item as unknown[];
      if (Number.isInteger(id) && isPaint(name)) paint.set(id as number, name);
    }
  }
  // Drafts saved before tiles existed, and drafts of other puzzles, have no such list.
  if (Array.isArray(record.tiles)) {
    for (const item of record.tiles as unknown[]) {
      if (!Array.isArray(item)) continue;
      const [id, value] = item as unknown[];
      if (Number.isInteger(id) && typeof value === "string" && /^[A-Z.]$/.test(value)) tiles.set(id as number, value);
    }
  }
  return sanitizeAttempt(puzzle, { colors, borders, paint, tiles });
}
