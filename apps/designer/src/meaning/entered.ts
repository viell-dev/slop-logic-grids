/** What the player enters, as far as rules can speak about it. It is read from End, as Play does it. */
import { MOST_NUMBERS } from "../document/readFile";
import type { DesignDocument } from "../document/document";
import type { Field } from "../geometry/fields";
import type { Cell } from "../geometry/names";
import type { Proposal } from "../play/proposal";

export interface Entered {
  grid: Field;
  /** What a cell can hold, from the smallest. */
  numbers: number[];
  /** The cells that take a number, in the order of the grid. */
  cells: Cell[];
  empty: boolean;
  printed: ReadonlyMap<Cell, number>;
  /** What End adds to that. */
  end: ReadonlyMap<Cell, number>;
  /** Printed cells with a number that the player couldn't enter. Rules can't be told about them, so nothing can be proven. */
  misprinted: Cell[];
  /** Cells where End has such a number. */
  odd: Cell[];
  /** Cells that End says nothing about. */
  open: Cell[];
}

/** Why rules can't speak about the answer. `nothing` is no mistake, as End can still be empty. */
export interface Unread { why: string; nothing?: true }

const asNumber = (text: string): number | null => (/^(0|[1-9]\d{0,5})$/.test(text) ? Number(text) : null);

export function enteredIn(document: DesignDocument, proposal: Proposal): Entered | Unread {
  const { write, brushes, pens, division, answer, missing } = proposal;
  if (brushes.length || pens.length || division) return { why: "The player draws here. Rules can't speak about that yet, only about numbers in cells." };
  if (!write) {
    return missing.size ? { why: "End holds something that belongs to no answer tool. The panel of End says what." }
      : { why: "End is still empty. What the player enters is read from there.", nothing: true };
  }
  const grids = write.grids.map((id) => document.fields.get(id)!);
  const [grid] = grids;
  if (!grid || grids.some(({ block }) => block)) return { why: "The player writes into clues. Rules can only speak about the cells of a grid." };
  if (grids.length > 1) return { why: `The player writes on ${grids.length} grids. Rules can only speak about one.` };

  const texts = [...answer.values()].map(asNumber);
  if (texts.includes(null)) return { why: "The answer has something else than whole numbers. Rules can't speak about that yet." };
  const { meaning, play } = document;
  const chosen = play.answers?.Write?.choices === undefined || write.long ? null : write.choices.map(asNumber);
  if (chosen?.includes(null)) return { why: "The player can write something else than whole numbers. Rules can't speak about that yet." };
  const numbers = meaning.numbers ? range(meaning.numbers.from, meaning.numbers.to)
    : chosen ? (chosen as number[]).sort((a, b) => a - b)
    : range(texts.includes(0) ? 0 : 1, Math.max(1, ...(texts as number[])));
  if (numbers.length > MOST_NUMBERS) return { why: `The numbers of the answer go beyond ${MOST_NUMBERS}. That is too much for rules.` };

  const cells = [...grid.cells].filter((cell) => !write.skip.has(cell));
  const allowed = new Set(numbers);
  const [printed, end] = [new Map<Cell, number>(), new Map<Cell, number>()];
  const [misprinted, odd]: Cell[][] = [[], []];
  for (const cell of cells) {
    const text = answer.get(cell);
    if (text === undefined) continue;
    const number = asNumber(text)!;
    const isGiven = write.given.has(cell);
    if (allowed.has(number)) (isGiven ? printed : end).set(cell, number);
    else (isGiven ? misprinted : odd)!.push(cell);
  }
  return { grid, numbers, cells, empty: !!meaning.empty, printed, end, misprinted: misprinted!, odd: odd!, open: cells.filter((cell) => !answer.has(cell)) };
}

const range = (from: number, to: number): number[] => Array.from({ length: Math.min(to - from, MOST_NUMBERS) + 1 }, (_, i) => from + i);

/** `1 to 5`, or `2, 4 and 8` where some are left out. */
export function numberWords(numbers: readonly number[]): string {
  const [first, last] = [numbers[0]!, numbers.at(-1)!];
  if (numbers.length > 2 && last - first === numbers.length - 1) return `${first} to ${last}`;
  return new Intl.ListFormat("en").format(numbers.map(String));
}
/** The word for one of them. */
export const nounOf = (numbers: readonly number[]): string => (numbers.at(-1)! < 10 ? "digit" : "number");
