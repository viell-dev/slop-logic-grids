import type { Answer, Puzzle } from "../engine";
import type { Attempt } from "./answers";
import { activeCellIds, cellName, internalEdges, type EdgeState } from "./geometry";
import { answerModeOf, asksBorders, edgeClueMap } from "./puzzle";

/**
 * The paints a player can fill cells with in a borders-only puzzle. A paint only groups cells: it
 * is never part of the answer, and separate regions may reuse one.
 */
export const PAINTS = ["blue", "yellow", "teal", "coral"] as const;
export type Paint = (typeof PAINTS)[number];

export type RegionTool = Paint | "border" | "erase-paint" | "erase-border";

/**
 * One gesture: every cell or side it covered and the single value they all take. Sides are named
 * by their `edgeKey`. A `null` paint and a `false` border erase.
 */
export type RegionStroke =
  | { kind: "paint"; cells: readonly number[]; value: Paint | null }
  | { kind: "border"; edges: readonly string[]; value: boolean };

export function isPaint(value: unknown): value is Paint {
  return PAINTS.some((paint) => paint === value);
}

/**
 * Applies a gesture as one edit. Holes, fixed sides, and anything else that is not a cell or side
 * the player may mark are skipped, as is a kind of mark the answer mode has no place for. Returns
 * the same attempt when nothing changes, so the caller can leave that gesture out of its undo
 * history.
 */
export function applyRegionStroke(puzzle: Puzzle, attempt: Attempt, stroke: RegionStroke): Attempt {
  const mode = answerModeOf(puzzle);
  let changed = false;
  if (stroke.kind === "paint") {
    if (mode !== "borders") return attempt;
    const active = new Set(activeCellIds(puzzle));
    const paint = new Map(attempt.paint);
    const value = stroke.value ?? undefined;
    for (const id of stroke.cells) {
      if (!active.has(id) || paint.get(id) === value) continue;
      if (value === undefined) paint.delete(id);
      else paint.set(id, value);
      changed = true;
    }
    return changed ? { colors: attempt.colors, borders: attempt.borders, paint } : attempt;
  }
  if (!asksBorders(mode)) return attempt;
  const fixed = edgeClueMap(puzzle);
  const sides = new Set(internalEdges(puzzle).map((edge) => edge.key));
  const borders = new Set(attempt.borders);
  for (const key of stroke.edges) {
    if (!sides.has(key) || fixed.has(key) || borders.has(key) === stroke.value) continue;
    if (stroke.value) borders.add(key);
    else borders.delete(key);
    changed = true;
  }
  return changed ? { colors: attempt.colors, borders, paint: attempt.paint } : attempt;
}

/** What the marks of a borders-only attempt say about the regions. */
export interface RegionReading {
  /**
   * The complete borders answer: fixed clues, drawn borders, and implied boundaries, with every
   * other side open. It is only what the player meant when `problem` is `null`.
   */
  readonly answer: Answer;
  /** Sides without a drawn border or fixed clue that separate two cells painted differently. */
  readonly implied: ReadonlySet<string>;
  /** Why the marks do not describe one partition, or `null` when they can be checked. */
  readonly problem: string | null;
  /**
   * Whether the marks are a candidate worth checking unasked: they have no problem, and the player
   * has shown a boundary or painted every cell. Fixed clues alone never count, so an untouched
   * puzzle is not checked.
   */
  readonly autoCheck: boolean;
}

/** Finds two cells painted differently that connect across open sides through unpainted cells alone. */
function blankBridge(
  cells: readonly number[],
  paint: ReadonlyMap<number, Paint>,
  open: ReadonlyMap<number, readonly number[]>,
): [number, number] | null {
  for (const start of cells) {
    const own = paint.get(start);
    if (own === undefined) continue;
    const seen = new Set([start]);
    const queue = [start];
    for (const cell of queue) {
      for (const next of open.get(cell) ?? []) {
        if (seen.has(next)) continue;
        seen.add(next);
        const other = paint.get(next);
        if (other === undefined) queue.push(next);
        else if (other !== own) return [start, next];
      }
    }
  }
  return null;
}

/**
 * Reads the partition a borders-only attempt describes, without consulting the puzzle's rules. A
 * side is a border when a clue fixes it, the player drew it, or it lies between two cells painted
 * differently; every other side is open. An unpainted cell has no paint of its own, so cells of
 * different paints that still connect through open sides are a problem instead of a guess at where
 * the player would separate them.
 */
export function readRegions(puzzle: Puzzle, attempt: Attempt): RegionReading {
  const { paint } = attempt;
  const fixed = edgeClueMap(puzzle);
  const cells = activeCellIds(puzzle);
  const open = new Map<number, number[]>(cells.map((cell) => [cell, []]));
  const edges: [number, number, EdgeState][] = [];
  const implied = new Set<string>();
  const named = (a: number, b: number): string =>
    `${cellName(puzzle.width, a)} is ${paint.get(a)} and ${cellName(puzzle.width, b)} is ${paint.get(b)}`;
  let drawn = 0;
  let problem: string | null = null;
  for (const { a, b, key } of internalEdges(puzzle)) {
    const unlike = paint.has(a) && paint.has(b) && paint.get(a) !== paint.get(b);
    let state = fixed.get(key);
    if (state === undefined) {
      const drew = attempt.borders.has(key);
      if (drew) drawn += 1;
      else if (unlike) implied.add(key);
      state = drew || unlike ? "border" : "open";
    } else if (state === "open" && unlike) {
      problem ??= `${named(a, b)}, but the side between them is fixed open, so they belong to one region.`;
    }
    edges.push([a, b, state]);
    if (state === "border") continue;
    open.get(a)?.push(b);
    open.get(b)?.push(a);
  }
  // Two cells painted differently only share an open side when it is fixed, which is reported above.
  const bridge = problem === null ? blankBridge(cells, paint, open) : null;
  if (bridge !== null) {
    problem =
      `${named(...bridge)}, but unpainted cells join them, so the marks do not show where their regions divide. ` +
      "Paint those cells or draw a border between them.";
  }
  const shown = drawn > 0 || implied.size > 0 || cells.every((cell) => paint.has(cell));
  return { answer: { colors: [], edges }, implied, problem, autoCheck: problem === null && shown };
}
