/** What the Rules view works out, without the view. The word for some marks is their kind, or `dot` and `cage`. */
import type { Offer } from "@logic-grids/engine";
import type { AreaMark, Design, FillMark, Ink, Key, LineMark, Mark, Paint, SymbolMark, TextMark, Tree } from "../document/design";
import { DesignDocument } from "../document/document";
import { newDesign, type Size } from "../document/newDesign";
import { drawnIn, printedIn } from "../meaning/drawn";
import { addRule, setSubject } from "../meaning/edits";
import type { Subject } from "../meaning/sight";
import { enteredIn, type Entered, type Unread } from "../meaning/entered";
import { Puzzle } from "../meaning/puzzle";
import { propose } from "../play/proposal";
import { wordFor } from "../meaning/sorts";
import { choiceWords } from "../ui/words";
import { engine } from "./engine";

const WORDS: Partial<Record<string, string>> = { symbol: "dot", area: "cage" };

export const text = (words: string, look: object = {}): TextMark => ({ look: { ink: "auto", size: 0.6, weight: 400, face: "sans", ...look }, text: words });
export const digit = (words: string) => text(words, { ink: "#2f6fbf" });
export const fill = (paint: Paint): FillMark => ({ look: { paint } });
export const dot = (ink: Ink = "auto"): SymbolMark => ({ look: { shape: "dot", ink, size: 0.24 } });
export const cage = (...cells: string[]): AreaMark => ({ look: { outline: "dashes", ink: "auto", width: 0.04 }, cells: cells.map((cell) => `g1/f:${cell}`) });
export const line = (stops: string[], ends: [LineMark["look"]["ends"][0], LineMark["look"]["ends"][1]] = ["none", "none"]): LineMark =>
  ({ look: { ink: "auto", width: 0.1, dash: "solid", ends }, runs: [stops.map((stop) => `g1/f:${stop}`)] });

export function documentOf(size: Size, start: Record<Key, Mark>, end: Record<Key, Mark> = {}): DesignDocument {
  return new DesignDocument({ ...newDesign(size), start: new Map(Object.entries(start)), end: new Map(Object.entries(end)) } as Design);
}
export const square = (size: number): Size => ({ kind: "square", columns: size, rows: size });
/** The digits of an answer, row by row. */
export const rows = (...lines: string[]): Record<Key, Mark> =>
  Object.fromEntries(lines.flatMap((digits, y) => [...digits].flatMap((one, x) => (one === "." ? [] : [[`text|g1/f:${x},${y}`, digit(one)]]))));

export function entriesOf(document: DesignDocument): Entered | Unread {
  return enteredIn(document, propose(document), choiceWords);
}

export function meaningOf(document: DesignDocument) {
  const proposal = propose(document);
  const drawn = drawnIn(document, printedIn(proposal));
  const entered = enteredIn(document, proposal, choiceWords);
  if ("why" in entered) throw new Error(entered.why);
  return { drawn, entered, puzzle: new Puzzle(document, entered, drawn.map((one) => ({ ...one, word: wordFor(one, WORDS[one.sort.kind] ?? one.sort.kind) }))) };
}

export function offersFor(puzzle: Puzzle, id?: string): Offer[] {
  return puzzle.offered(puzzle.about(id).map((about) => {
    const told = engine.offer(puzzle.file([]), { ...about, answer: puzzle.answer() }, { ms: 20_000 });
    if ("problems" in told) throw new Error(told.problems.map(({ text }) => text).join("\n"));
    return told.offers;
  }));
}
/** Says what some marks are about. */
export function mean(document: DesignDocument, id: string, subject: Subject): void {
  const { drawn, puzzle } = meaningOf(document);
  const [usual] = puzzle.sights.get(id)!.subjects;
  setSubject(document, drawn.find((one) => one.id === id)!, subject, usual!);
}
/** Takes up an offer, as a click on it does: the first one with these `blanks`. Returns where it stood in the list, from 0 on. */
export function take(document: DesignDocument, use: string, id?: string, blanks: Record<string, Tree> = {}): number {
  const { drawn, puzzle } = meaningOf(document);
  const offers = offersFor(puzzle, id);
  const at = offers.findIndex((one) => one.use === use && Object.entries(blanks).every(([blank, value]) => one.with[blank] === value));
  const offer = offers[at];
  if (!offer) throw new Error(`${use} is not offered`);
  const choices = new Set(offer.parts.flatMap((part) => (typeof part === "object" && part.choices ? [part.blank] : [])));
  addRule(document, puzzle.keep(offer, choices), drawn, puzzle.sights);
  return at;
}
