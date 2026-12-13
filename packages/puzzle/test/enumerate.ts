import { activeCells, answerModeOf, internalEdges, relationsOf } from "../src/index.ts";
import type { Answer, CellColor, Color, EdgeState, EdgeValue, Puzzle } from "../src/index.ts";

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
  if (puzzle.rules.regionSize !== null) {
    const sizes = new Map<number, number>();
    for (const cell of parent.keys()) sizes.set(find(cell), (sizes.get(find(cell)) ?? 0) + 1);
    if ([...sizes.values()].some((size) => size !== puzzle.rules.regionSize)) return false;
  }
  return true;
}

/** The solve status that a list of every answer implies. */
export const statusOf = (answers: Answer[]): "none" | "unique" | "multiple" =>
  answers.length === 0 ? "none" : answers.length === 1 ? "unique" : "multiple";
