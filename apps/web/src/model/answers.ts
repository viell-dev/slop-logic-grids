import type { Answer, Puzzle } from "../engine";
import { activeCellIds, edgeKey, internalEdges, type CellColor, type EdgeRef, type EdgeState } from "./geometry";
import { answerModeOf, asksBorders, asksColors, colorClueMap, edgeClueMap } from "./puzzle";
import { isPaint, readRegions, type Paint } from "./regions";

/**
 * A player's marks. Given clues are never stored here, so the original puzzle cannot change while
 * playing. Unmarked shared sides count as open, the way an undrawn line reads on paper. Marks only
 * exist for the kinds of answer the puzzle asks for.
 *
 * `paint` exists only in a borders-only puzzle, where it is another way to show regions and never an
 * answer of its own; `colors` are answer values in the modes that ask for them.
 */
export interface Attempt {
  readonly colors: ReadonlyMap<number, CellColor>;
  readonly borders: ReadonlySet<string>;
  readonly paint: ReadonlyMap<number, Paint>;
}

export function emptyAttempt(): Attempt {
  return { colors: new Map(), borders: new Set(), paint: new Map() };
}

export function isAttemptEmpty(attempt: Attempt): boolean {
  return attempt.colors.size === 0 && attempt.borders.size === 0 && attempt.paint.size === 0;
}

export function withAttemptColor(attempt: Attempt, id: number, color: CellColor | null): Attempt {
  const colors = new Map(attempt.colors);
  if (color === null) colors.delete(id);
  else colors.set(id, color);
  return { colors, borders: attempt.borders, paint: attempt.paint };
}

export function withAttemptBorder(attempt: Attempt, key: string, border: boolean): Attempt {
  const borders = new Set(attempt.borders);
  if (border) borders.add(key);
  else borders.delete(key);
  return { colors: attempt.colors, borders, paint: attempt.paint };
}

/** Drops marks that no longer apply after the author changed the puzzle. */
export function sanitizeAttempt(puzzle: Puzzle, attempt: Attempt): Attempt {
  const mode = answerModeOf(puzzle);
  const active = new Set(activeCellIds(puzzle));
  const givenColors = colorClueMap(puzzle);
  const givenEdges = edgeClueMap(puzzle);
  const edgeKeys = new Set(internalEdges(puzzle).map((edge) => edge.key));
  const colors = asksColors(mode)
    ? new Map([...attempt.colors].filter(([id]) => active.has(id) && !givenColors.has(id)))
    : new Map<number, CellColor>();
  const borders = asksBorders(mode)
    ? new Set([...attempt.borders].filter((key) => edgeKeys.has(key) && !givenEdges.has(key)))
    : new Set<string>();
  const paint =
    mode === "borders" ? new Map([...attempt.paint].filter(([id]) => active.has(id))) : new Map<number, Paint>();
  const unchanged =
    colors.size === attempt.colors.size && borders.size === attempt.borders.size && paint.size === attempt.paint.size;
  return unchanged ? attempt : { colors, borders, paint };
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
 */
export function attemptToAnswer(puzzle: Puzzle, attempt: Attempt): AnswerBuild {
  const mode = answerModeOf(puzzle);
  if (mode === "borders") {
    const { answer, problem } = readRegions(puzzle, attempt);
    return problem === null ? { complete: true, answer } : { complete: false, uncolored: [], problem };
  }
  const givenColors = colorClueMap(puzzle);
  const givenEdges = edgeClueMap(puzzle);
  const colors: [number, CellColor][] = [];
  const uncolored: number[] = [];
  if (asksColors(mode)) {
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
  return { complete: true, answer: { colors, edges } };
}

export interface AnswerView {
  readonly colors: ReadonlyMap<number, CellColor>;
  readonly edges: ReadonlyMap<string, EdgeState>;
}

export function answerView(answer: Answer): AnswerView {
  return {
    colors: new Map(answer.colors.map(([id, color]) => [id, color])),
    edges: new Map(answer.edges.map(([a, b, state]) => [edgeKey(a, b), state])),
  };
}

export interface AnswerDifference {
  readonly cells: number[];
  readonly edges: EdgeRef[];
}

/** The answer variables on which two answers differ, limited to the kinds the puzzle asks for. */
export function answerDifference(puzzle: Puzzle, first: Answer, second: Answer): AnswerDifference {
  const mode = answerModeOf(puzzle);
  const x = answerView(first);
  const y = answerView(second);
  return {
    cells: asksColors(mode) ? activeCellIds(puzzle).filter((id) => x.colors.get(id) !== y.colors.get(id)) : [],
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
  return stored;
}

/** Reads a stored attempt defensively; anything malformed is dropped rather than trusted. */
export function restoreAttempt(puzzle: Puzzle, value: unknown): Attempt {
  if (typeof value !== "object" || value === null) return emptyAttempt();
  const record = value as Record<string, unknown>;
  const colors = new Map<number, CellColor>();
  const borders = new Set<string>();
  const paint = new Map<number, Paint>();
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
  return sanitizeAttempt(puzzle, { colors, borders, paint });
}
