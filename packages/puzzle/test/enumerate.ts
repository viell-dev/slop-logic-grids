import { activeCells, answerModeOf, internalEdges, regionShapeOf, relationsOf } from "../src/index.ts";
import type {
  Answer,
  CellColor,
  Color,
  EdgeState,
  EdgeValue,
  Puzzle,
  RegionShape,
} from "../src/index.ts";

/**
 * Lists every answer to a small puzzle by trying each assignment of its enabled answer variables.
 * It shares no code with the engine, so the tests use it as an independent statement of the rules
 * in the package README.
 */
export function enumerateAnswers(puzzle: Puzzle): Answer[] {
  const mode = answerModeOf(puzzle);
  const cells = mode === "borders" ? [] : activeCells(puzzle);
  const sides = mode === "colors" ? [] : internalEdges(puzzle);
  const variables = cells.length + sides.length;
  if (variables > 20) throw new Error(`Too many answer variables to enumerate: ${variables}`);

  const answers: Answer[] = [];
  for (let bits = 0; bits < 2 ** variables; bits += 1) {
    const bit = (index: number): boolean => ((bits >> index) & 1) === 1;
    const answer: Answer = {
      colors: cells.map((cell, index): CellColor => [cell, bit(index) ? "yellow" : "blue"]),
      edges: sides.map(
        ([a, b], index): EdgeValue => [a, b, bit(cells.length + index) ? "border" : "open"],
      ),
    };
    if (satisfies(puzzle, answer)) answers.push(answer);
  }
  return answers;
}

function satisfies(puzzle: Puzzle, answer: Answer): boolean {
  const color = new Map<number, Color>(answer.colors);
  const edge = new Map<string, EdgeState>(answer.edges.map(([a, b, state]) => [`${a}-${b}`, state]));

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
  const shape = regionShapeOf(puzzle);
  if (shape !== null) {
    const allowed = orientationsOf(shape);
    const fits = (region: number[]): boolean =>
      allowed.has(normalize(region.map((cell) => [cell % puzzle.width, Math.floor(cell / puzzle.width)])));
    if (![...regions.values()].every(fits)) return false;
  }
  return true;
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

  return tilings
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
