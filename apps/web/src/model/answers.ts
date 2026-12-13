import type { Answer, Puzzle } from "../engine";
import { activeCellIds, edgeKey, internalEdges, type CellColor, type EdgeRef, type EdgeState } from "./geometry";
import { colorClueMap, edgeClueMap } from "./puzzle";

/**
 * A player's marks. Given clues are never stored here, so the original puzzle cannot change while
 * playing. Unmarked shared sides count as open, the way an undrawn line reads on paper.
 */
export interface Attempt {
  readonly colors: ReadonlyMap<number, CellColor>;
  readonly borders: ReadonlySet<string>;
}

export function emptyAttempt(): Attempt {
  return { colors: new Map(), borders: new Set() };
}

export function isAttemptEmpty(attempt: Attempt): boolean {
  return attempt.colors.size === 0 && attempt.borders.size === 0;
}

export function withAttemptColor(attempt: Attempt, id: number, color: CellColor | null): Attempt {
  const colors = new Map(attempt.colors);
  if (color === null) colors.delete(id);
  else colors.set(id, color);
  return { colors, borders: attempt.borders };
}

export function withAttemptBorder(attempt: Attempt, key: string, border: boolean): Attempt {
  const borders = new Set(attempt.borders);
  if (border) borders.add(key);
  else borders.delete(key);
  return { colors: attempt.colors, borders };
}

/** Drops marks that no longer apply after the author changed the puzzle. */
export function sanitizeAttempt(puzzle: Puzzle, attempt: Attempt): Attempt {
  const active = new Set(activeCellIds(puzzle));
  const givenColors = colorClueMap(puzzle);
  const givenEdges = edgeClueMap(puzzle);
  const edgeKeys = new Set(internalEdges(puzzle).map((edge) => edge.key));
  const colors = new Map([...attempt.colors].filter(([id]) => active.has(id) && !givenColors.has(id)));
  const borders = new Set([...attempt.borders].filter((key) => edgeKeys.has(key) && !givenEdges.has(key)));
  if (colors.size === attempt.colors.size && borders.size === attempt.borders.size) return attempt;
  return { colors, borders };
}

export type AnswerBuild = { complete: true; answer: Answer } | { complete: false; uncolored: number[] };

/** Builds the complete answer the engine expects, including givens, sorted ascending by IDs. */
export function attemptToAnswer(puzzle: Puzzle, attempt: Attempt): AnswerBuild {
  const givenColors = colorClueMap(puzzle);
  const givenEdges = edgeClueMap(puzzle);
  const colors: [number, CellColor][] = [];
  const uncolored: number[] = [];
  for (const id of activeCellIds(puzzle)) {
    const color = givenColors.get(id) ?? attempt.colors.get(id);
    if (color === undefined) uncolored.push(id);
    else colors.push([id, color]);
  }
  if (uncolored.length > 0) return { complete: false, uncolored };
  const edges = internalEdges(puzzle).map((edge): [number, number, EdgeState] => [
    edge.a,
    edge.b,
    givenEdges.get(edge.key) ?? (attempt.borders.has(edge.key) ? "border" : "open"),
  ]);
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

export function answerDifference(puzzle: Puzzle, first: Answer, second: Answer): AnswerDifference {
  const x = answerView(first);
  const y = answerView(second);
  return {
    cells: activeCellIds(puzzle).filter((id) => x.colors.get(id) !== y.colors.get(id)),
    edges: internalEdges(puzzle).filter((edge) => x.edges.get(edge.key) !== y.edges.get(edge.key)),
  };
}

export interface StoredAttempt {
  colors: [number, CellColor][];
  borders: [number, number][];
}

export function storeAttempt(attempt: Attempt): StoredAttempt {
  return {
    colors: [...attempt.colors].sort((x, y) => x[0] - y[0]),
    borders: [...attempt.borders]
      .map((key): [number, number] => {
        const [a, b] = key.split("-").map(Number);
        return [a ?? 0, b ?? 0];
      })
      .sort((x, y) => x[0] - y[0] || x[1] - y[1]),
  };
}

/** Reads a stored attempt defensively; anything malformed is dropped rather than trusted. */
export function restoreAttempt(puzzle: Puzzle, value: unknown): Attempt {
  if (typeof value !== "object" || value === null) return emptyAttempt();
  const record = value as Record<string, unknown>;
  const colors = new Map<number, CellColor>();
  const borders = new Set<string>();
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
  return sanitizeAttempt(puzzle, { colors, borders });
}
