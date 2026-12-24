/** Changes of what the puzzle means. Each is one step that undo takes back, and belongs to neither drawing. */
import type { MeantRule, Meaning, Tree } from "../document/design";
import type { DesignDocument } from "../document/document";
import { marksOfRule, type Drawn } from "./drawn";

export function changeMeaning(document: DesignDocument, change: (meaning: Meaning) => Meaning): void {
  document.edit((draft) => draft.set("meaning", "all", tidy(change(document.meaning))), null);
}

/**
 * Sets the numbers that the player can enter, or without any leaves that to End again. With `keypad` Play offers the same
 * ones, which it can't read from an End that is still empty.
 */
export function setNumbers(document: DesignDocument, numbers: Meaning["numbers"], keypad: boolean): void {
  const { numbers: _, ...meaning } = document.meaning;
  document.edit((draft) => {
    draft.set("meaning", "all", tidy({ ...meaning, ...(numbers && { numbers }) }));
    if (!keypad || !numbers) return;
    const { play } = document;
    const texts = Array.from({ length: numbers.to - numbers.from + 1 }, (_, i) => String(numbers.from + i));
    const { long, ...write } = play.answers?.Write ?? {};
    const Write = { ...write, choices: [...new Set(texts.join(""))].sort().join(""), ...(numbers.to > 9 && { long: true }) };
    draft.set("play", "settings", { ...play, answers: { ...play.answers, Write } });
  }, null);
}

/** Leaves out the sorts of marks that no rule speaks about. A design without any meaning says nothing about it. */
function tidy(meaning: Meaning): Meaning | undefined {
  const spoken = new Set(meaning.rules.flatMap((rule) => marksOfRule(rule.with)));
  const marks = Object.fromEntries(Object.entries(meaning.marks).filter(([id]) => spoken.has(id)));
  return meaning.rules.length || meaning.numbers || meaning.empty ? { ...meaning, marks } : undefined;
}

export const addRule = (document: DesignDocument, rule: MeantRule, drawn: readonly Drawn[]): void =>
  changeMeaning(document, (meaning) => ({
    ...meaning,
    marks: { ...meaning.marks, ...Object.fromEntries(drawn.map(({ id, sort }) => [id, sort])) },
    rules: [...meaning.rules, rule],
  }));

export const removeRule = (document: DesignDocument, index: number): void =>
  changeMeaning(document, (meaning) => ({ ...meaning, rules: meaning.rules.filter((_, i) => i !== index) }));

export const fillIn = (document: DesignDocument, index: number, blank: string, value: Tree): void =>
  changeMeaning(document, (meaning) => ({
    ...meaning,
    rules: meaning.rules.map((rule, i) => (i === index ? { ...rule, with: { ...rule.with, [blank]: value } } : rule)),
  }));
