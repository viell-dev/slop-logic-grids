/** What the Rules view works out, without the view. The word for some marks is their kind, or `dot` and `cage`. */
import type { Offer } from "@logic-grids/engine";
import type { DesignDocument } from "../document/document";
import { drawnIn, printedIn } from "../meaning/drawn";
import { addRule } from "../meaning/edits";
import { enteredIn, type Entered, type Unread } from "../meaning/entered";
import { Puzzle } from "../meaning/puzzle";
import { propose } from "../play/proposal";
import { choiceWords } from "../ui/words";
import { engine } from "./engine";

const WORDS: Partial<Record<string, string>> = { symbol: "dot", area: "cage" };

export function entriesOf(document: DesignDocument): Entered | Unread {
  return enteredIn(document, propose(document), choiceWords);
}

export function meaningOf(document: DesignDocument) {
  const proposal = propose(document);
  const drawn = drawnIn(document, printedIn(proposal));
  const entered = enteredIn(document, proposal, choiceWords);
  if ("why" in entered) throw new Error(entered.why);
  return { drawn, entered, puzzle: new Puzzle(document, entered, drawn.map((one) => ({ ...one, word: WORDS[one.sort.kind] ?? one.sort.kind }))) };
}

export function offersFor(puzzle: Puzzle, id?: string): Offer[] {
  const told = engine.offer(puzzle.file([]), puzzle.about(id));
  if ("problems" in told) throw new Error(told.problems.map(({ text }) => text).join("\n"));
  return told.offers;
}
/** Takes up an offer, as a click on it does. */
export function take(document: DesignDocument, use: string, id?: string): void {
  const { drawn, puzzle } = meaningOf(document);
  const offer = offersFor(puzzle, id).find((one) => one.use === use);
  if (!offer) throw new Error(`${use} is not offered`);
  const choices = new Set(offer.parts.flatMap((part) => (typeof part === "object" && part.choices ? [part.blank] : [])));
  addRule(document, puzzle.keep(offer, choices), drawn);
}
