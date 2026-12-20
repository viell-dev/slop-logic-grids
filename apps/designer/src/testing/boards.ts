/** Reads a puzzle on a grid of squares from its design, for the scripts beside the proof puzzles. */
import { keyOf, kindOf, type Key, type Mark, type MarkKind, type TextMark } from "../document/design";
import type { DesignDocument, Drawing } from "../document/document";
import { readPlace, type Cell, type Place } from "../geometry/names";
import { given, solve, type Rule } from "./solving";

/** The printed cells of a grid, counted row by row, and what is drawn on them. */
export class Board {
  readonly cells: readonly Cell[];
  private readonly counted: ReadonlyMap<Cell, number>;

  constructor(readonly document: DesignDocument, readonly grid = "g1") {
    const { lattice, cells } = document.fields.get(grid)!;
    const placed = [...cells].map((cell) => ({ cell, ...lattice.position(cell) }));
    this.cells = placed.sort((a, b) => a.line - b.line || a.at - b.at).map(({ cell }) => cell);
    this.counted = new Map(this.cells.map((cell, i) => [cell, i]));
  }

  /** The number of a cell, or of the one in this column and row. */
  at(cell: Cell | readonly [column: number, row: number]): number {
    const name = typeof cell === "string" ? cell : `${this.grid}/f:${cell[0]},${cell[1]}`;
    const number = this.counted.get(name);
    if (number === undefined) throw new Error(`${name} is not printed`);
    return number;
  }

  /** The marks of a kind with their keys. */
  marks<T extends Mark>(kind: MarkKind, drawing: Drawing = "start"): [Key, T][] {
    return [...this.document.marks(drawing)].filter(([key]) => kindOf(key) === kind) as [Key, T][];
  }

  text = (place: Place, drawing: Drawing = "start"): string | undefined => (this.document.get(drawing, keyOf("text", place)) as TextMark | undefined)?.text;

  /** What the texts in the middle of the cells say, by the number of the cell. */
  texts = (drawing: Drawing = "start"): [cell: number, text: string][] =>
    this.cells.flatMap((cell, i): [number, string][] => { const text = this.text(cell, drawing); return text === undefined ? [] : [[i, text]]; });

  /** What every cell holds once the puzzle is solved: its given in Start or its answer in End. Both in one cell is a mistake. */
  solution(): string[] {
    return this.cells.map((cell) => {
      const said = (["start", "end"] as const).flatMap((drawing) => this.text(cell, drawing) ?? []);
      if (said.length !== 1) throw new Error(`${cell} says ${said.length ? said.join(" and ") : "nothing"}`);
      return said[0]!;
    });
  }

  /** The two cells beside each side that has such a mark, the left or upper one first. */
  sides<T extends Mark>(kind: MarkKind, drawing: Drawing = "start"): { cells: [number, number]; mark: T; way: "x" | "y" }[] {
    const { lattice } = this.document.fields.get(this.grid)!;
    return this.marks<T>(kind, drawing).flatMap(([key, mark]) => {
      const place = key.slice(kind.length + 1).replace(/~\d+$/, "");
      if (readPlace(place)?.kind !== "side") return [];
      const cells = lattice.beside(place).map((cell) => this.at(cell)).sort((a, b) => a - b) as [number, number];
      return [{ cells, mark, way: place.endsWith("W") ? "x" : "y" }];
    });
  }

  /** The number beside a line: in the only slot that its clue block has for it. */
  beside = (side: "top" | "bottom" | "left" | "right", line: number): number | undefined => {
    const text = this.text(`${this.grid}.${side}/f:${line};0`);
    return text === undefined ? undefined : Number(text);
  };
}

/** The rules that the digits given in Start make. */
export const givens = (board: Board): Rule<number>[] => board.texts().map(([cell, text]) => given(cell, Number(text)));

/**
 * The ways to solve a puzzle, up to two, and the clues that it could do without. Each clue is a rule of its own, and
 * `always` are the rules that hold without a clue.
 */
export function proofOf<T>(count: number, choices: readonly T[], always: readonly Rule<T>[], clues: readonly Rule<T>[], whole?: (values: readonly T[]) => boolean): { solutions: string[][]; spare: number } {
  const ways = (some: readonly Rule<T>[]) => solve(count, choices, [...always, ...some], whole);
  return { solutions: ways(clues).map((values) => values.map(String)), spare: clues.filter((clue) => ways(clues.filter((other) => other !== clue)).length === 1).length };
}
