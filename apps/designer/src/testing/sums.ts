/** Reads a puzzle of sums across: dark cells cut from their upper left corner, with a total above the cut for the cells to the right and one below it for those down. */
import type { Board } from "./boards";
import { different, solve, type Rule } from "./solving";

/** The piece of a cut cell above its cut, and the one below, with the way that the cells of its sum go. */
const PIECES = [["0-3", 1, 0], ["4-7", 0, 1]] as const;

export interface Sums { dark: number[]; white: number[]; sums: { total: number; cells: number[] }[] }

export function sumsOf(board: Board): Sums {
  const dark = new Set(board.marks("fill").map(([key]) => board.at(key.slice("fill|".length))));
  const white = [...board.cells.keys()].filter((cell) => !dark.has(cell));
  const sums = board.cells.flatMap((name, cell) => PIECES.flatMap(([piece, dx, dy]) => {
    const [x, y] = name.slice(name.indexOf(":") + 1).split(",").map(Number) as [number, number];
    const total = board.text(`${board.grid}/p:${x},${y},${piece}`);
    const cells: number[] = [];
    for (let i = 1; ; i++) {
      const next = board.cells.indexOf(`${board.grid}/f:${x + dx * i},${y + dy * i}`);
      if (next < 0 || dark.has(next)) break;
      cells.push(next);
    }
    // A total stands exactly where a dark cell has white ones behind it.
    if ((total !== undefined) !== (dark.has(cell) && cells.length > 0)) throw new Error(`${name} ${piece} ${total ?? "has no total"}`);
    return total === undefined ? [] : [{ total: Number(total), cells }];
  }));
  return { dark: [...dark], white, sums };
}

/** The ways to fill the white cells with digits from 1 to 9, up to two, without the same digit twice in a sum. */
export function solveSums({ white, sums }: Sums): string[] {
  const rules = sums.flatMap(({ total, cells }): Rule<number>[] => {
    const own = cells.map((cell) => white.indexOf(cell));
    return [different(own), {
      cells: own,
      holds: (values) => {
        const known = values.filter((value) => value !== undefined);
        const [open, left] = [values.length - known.length, total - known.reduce((a, b) => a + b, 0)];
        // The smallest and the largest that different digits can still add up to.
        return left >= (open * (open + 1)) / 2 && left <= open * 9 - (open * (open - 1)) / 2;
      },
    }];
  });
  return solve(white.length, [1, 2, 3, 4, 5, 6, 7, 8, 9], rules).map((digits) => digits.join(""));
}
