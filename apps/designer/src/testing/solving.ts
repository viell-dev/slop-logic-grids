/** Solves small puzzles by trying, for the scripts beside the proof puzzles. It knows no puzzle, only cells, choices and rules. */

/**
 * Something that has to hold for some cells. It is asked whenever one of them is filled, with undefined for those that are
 * still open, and says no as soon as it can no longer hold.
 */
export interface Rule<T> {
  cells: readonly number[];
  holds: (values: readonly (T | undefined)[]) => boolean;
}

/**
 * The ways to fill so many cells that keep every rule, up to two, as a puzzle has exactly one. `whole` has the last word on
 * a way. The choices can be others for each cell, and they are tried in their order.
 */
export function solve<T>(count: number, choices: readonly T[] | ((cell: number) => readonly T[]), rules: readonly Rule<T>[], whole: (values: readonly T[]) => boolean = () => true, most = 2): T[][] {
  const about = Array.from({ length: count }, (_, cell) => rules.filter(({ cells }) => cells.includes(cell)));
  const values = Array<T | undefined>(count).fill(undefined);
  const found: T[][] = [];
  const left = (cell: number): T[] => (typeof choices === "function" ? choices(cell) : choices).filter((choice) => {
    values[cell] = choice;
    const fits = about[cell]!.every(({ cells, holds }) => holds(cells.map((one) => values[one])));
    values[cell] = undefined;
    return fits;
  });
  const search = (): void => {
    let next: { cell: number; can: T[] } | null = null;
    for (let cell = 0; cell < count && next?.can.length !== 1; cell++) {
      if (values[cell] !== undefined) continue;
      const can = left(cell);
      if (!can.length) return;
      if (!next || can.length < next.can.length) next = { cell, can };
    }
    if (!next) {
      if (whole(values as T[])) found.push([...values] as T[]);
      return;
    }
    for (const choice of next.can) {
      values[next.cell] = choice;
      search();
      if (found.length >= most) break;
    }
    values[next.cell] = undefined;
  };
  search();
  return found;
}

const known = <T>(values: readonly (T | undefined)[]): T[] => values.filter((value) => value !== undefined);

/** No two of these cells hold the same. */
export const different = <T>(cells: readonly number[]): Rule<T> => ({ cells, holds: (values) => new Set(known(values)).size === known(values).length });
export const given = <T>(cell: number, value: T): Rule<T> => ({ cells: [cell], holds: ([own]) => own === undefined || own === value });
/** A rule for two cells that counts once both are filled. */
export const pair = <T>(a: number, b: number, holds: (a: T, b: T) => boolean): Rule<T> =>
  ({ cells: [a, b], holds: ([x, y]) => x === undefined || y === undefined || holds(x, y) });
/** These cells add up to a total, with numbers from 1 up. */
export const total = (cells: readonly number[], sum: number): Rule<number> => ({
  cells,
  holds: (values) => {
    const open = values.length - known(values).length;
    const now = known(values).reduce((a, b) => a + b, 0);
    return open ? now + open <= sum : now === sum;
  },
});

/** The rows and then the columns of a grid whose cells are counted row by row. */
export function linesOf(columns: number, rows: number): number[][] {
  const row = (y: number) => Array.from({ length: columns }, (_, x) => y * columns + x);
  const column = (x: number) => Array.from({ length: rows }, (_, y) => y * columns + x);
  return [...Array.from({ length: rows }, (_, y) => row(y)), ...Array.from({ length: columns }, (_, x) => column(x))];
}
