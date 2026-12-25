/** A puzzle while it is being made: what is drawn, and what that means for whoever tries all answers. */
import type { AreaMark, Grid, GridEntry, Ink, Key, LineMark, Mark, MarkKind, SymbolMark, TextMark, Tree } from "../../document/design";
import type { Subject } from "../../meaning/sight";
import { solve, type Rule } from "../solving";
import { Board, randomGrid, type Kind } from "./board";
import type { Dice } from "./dice";

/**
 * What the player enters. A number stands for all of it: the digit itself, or from 1 on for a letter, paint or symbol, and 1
 * for yes. An empty cell has a number as well.
 */
export type Entry = "digits" | "letters" | "paint" | "paints" | "star" | "symbols" | "line" | "loop" | "walls";
export const IN_CELLS: readonly Entry[] = ["digits", "letters", "paint", "paints", "star", "symbols"];

/** A rule as the author would take it up: which one, for which marks, and what to say in its blanks instead of the usual. */
export interface Told {
  use: string;
  about?: Key;
  /** What the marks are about, where the author has to say it. */
  subject?: Subject;
  /** Which of the offers it is, if there are several with this name. */
  offered?: Record<string, Tree>;
  blanks?: Record<string, Tree>;
  /** The rule is about the lines that have no clue. */
  bare?: true;
  /** The clues at each side of the grid mean something of their own. */
  isApart?: true;
}

export const INKS: readonly Ink[] = ["#b3261e", "#1b7f3b", "#8a5a00", "#6a3fb0", "#0b7285", "#a61e6b", "#5c6b00", "#444c56"];
/** What the player paints or puts into cells. */
export const PAINTS: readonly Ink[] = ["#1a2030", "#f0b429", "#7fb7e6"];
export const SHAPES = ["star", "triangle"] as const;

/** What stands for an empty cell, as 0 can be a digit. */
export const emptyOf = (entry: Entry): number => (entry === "digits" ? -1 : 0);

/** There is no room for a mark, as another one is there already or a number is too large. */
export class Crowded extends Error {}

export class Sketch {
  readonly grids = new Map<string, GridEntry>();
  readonly board: Board;
  readonly start = new Map<Key, Mark>();
  readonly told: Told[] = [];
  /** The places that the player fills, by their names. */
  readonly places: string[];
  /** What each of them can hold. */
  can: number[];
  /** What the author says about digits and letters, as End can't tell it: which numbers there are, and that a cell can stay empty. */
  readonly saysNumbers: boolean;
  readonly saysEmpty: boolean;
  readonly claims: Rule<number>[] = [];
  readonly empty: number;
  /** What only a whole answer tells. */
  readonly wholes: ((values: readonly number[]) => boolean)[] = [];
  /** Cells that the player leaves alone. */
  readonly blocked = new Set<number>();
  private readonly taken = new Set<string>();
  private readonly inks: Ink[];
  private numbered = 0;

  constructor(readonly dice: Dice, readonly kind: Kind, readonly entry: Entry, isBlocked: boolean) {
    const inCells = IN_CELLS.includes(entry);
    this.empty = emptyOf(entry);
    const two = inCells && dice.chance(15);
    this.grids.set("g1", randomGrid(dice, kind, two ? 6 : inCells ? 10 : kind === "square" ? 12 : 10));
    if (two) this.grids.set("g2", { ...randomGrid(dice, kind, 6), name: "Second grid", at: [12, dice.from(-3, 3)] });
    this.board = new Board(kind, this.grids as ReadonlyMap<string, Grid>);
    this.inks = dice.shuffled(INKS);
    const { cells, sides, inner } = this.board;
    this.places = (inCells ? cells : entry === "loop" ? sides : inner).map(({ name }) => name);
    const isWritten = entry === "digits" || entry === "letters";
    this.saysEmpty = isWritten && !isBlocked && dice.chance(10);
    this.saysNumbers = entry === "digits" && dice.chance(30);
    const most = entry === "digits" ? dice.from(2, cells.length > 9 ? 3 : 4) : entry === "letters" || entry === "paints" ? dice.from(2, 3) : entry === "symbols" ? 2 : 1;
    const least = entry === "digits" ? (dice.chance(15) ? 0 : 1) : entry === "letters" ? 1 : (entry === "paints" || entry === "symbols") && dice.chance(50) ? 1 : 0;
    // Beyond 9 the numbers have two digits, and only the author can say that there is no smaller one.
    const more = this.saysNumbers && dice.chance(30) ? 8 : 0;
    this.can = Array.from({ length: most - least + 1 }, (_, i) => least + i + more);
    if (this.saysEmpty) this.can.push(this.empty);
    if (isBlocked) for (const cell of dice.shuffled(cells.map((_, i) => i)).slice(0, dice.from(1, 3))) this.blocked.add(cell);
  }

  /** Whether nothing else uses these yet, such as the small spots inside of the cells. */
  take(...what: string[]): boolean {
    if (what.some((one) => this.taken.has(one))) return false;
    for (const one of what) this.taken.add(one);
    return true;
  }
  /** Marks with an ink of their own are a sort of their own. */
  ink(): Ink { return this.inks.pop()!; }

  put(kind: MarkKind, place: string, mark: Mark): Key {
    const key = `${kind}|${place}`;
    if (this.start.has(key) || (kind === "fill" && !this.take(`fill ${place.replace("/p:", "/f:").replace(/,\d+-\d+$/, "")}`))) throw new Crowded();
    this.start.set(key, mark);
    return key;
  }
  /** A line or an area has a number of its own instead of a place. */
  add(kind: "line" | "area", mark: Mark): Key { return this.put(kind, `#${++this.numbered}`, mark); }

  text(ink: Ink, words: string | number, more: object = {}): TextMark { return { look: { ink, size: 0.4, weight: 400, face: "sans", ...more }, text: String(words) }; }
  symbol(ink: Ink, shape: SymbolMark["look"]["shape"], turn = 0): SymbolMark { return { look: { shape, ink, size: 0.24 }, ...(turn && { turn }) }; }
  line(ink: Ink, runs: number[][], ends: LineMark["look"]["ends"] = ["none", "none"], more: Partial<LineMark> = {}): LineMark {
    return { look: { ink, width: 0.12, dash: "solid", ends }, runs: runs.map((run) => run.map((cell) => this.board.cells[cell]!.name)), ...more };
  }
  area(ink: Ink, cells: readonly number[]): AreaMark { return { look: { outline: "dashes", ink, width: 0.04 }, cells: cells.map((cell) => this.board.cells[cell]!.name) }; }

  /** Something that has to hold for some places, once all of them are filled. */
  claim(places: readonly number[], holds: (values: number[]) => boolean): void {
    this.claims.push({ cells: places, holds: (values) => values.includes(undefined) || holds(values as number[]) });
  }
  /** A few of these, but at least one. */
  some<T>(from: readonly T[], most = 3, least = 1): T[] { return this.dice.shuffled(from).slice(0, this.dice.from(least, most)); }

  isRight(answer: readonly number[]): boolean {
    return this.claims.every(({ cells, holds }) => holds(cells.map((cell) => answer[cell]))) && this.wholes.every((holds) => holds(answer));
  }
  /** So many answers, or as many as there are. */
  solutions(most: number, isRandom = false): number[][] {
    // What is said about a cell without any side has to hold as well, but nothing is ever filled there.
    if (this.claims.some(({ cells, holds }) => !cells.length && !holds([]))) return [];
    const orders = this.places.map((_, place) => (this.blocked.has(place) ? [this.empty] : isRandom ? this.dice.shuffled(this.can) : this.can));
    return solve(this.places.length, (place) => orders[place]!, this.claims, (values) => this.wholes.every((holds) => holds(values)), most);
  }
}
