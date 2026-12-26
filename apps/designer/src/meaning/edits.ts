/** Changes of what the puzzle means. Each is one step that undo takes back, and belongs to neither drawing. */
import { choiceKey, lockKey, withLocks } from "../document/choices";
import { placeOf, type Answers, type BorderLook, type Ink, type Lock, type MeantRule, type Meaning, type PaintChoice, type Sort, type Tree } from "../document/design";
import type { DesignDocument } from "../document/document";
import { same } from "../document/same";
import { fillsPlace, paintOf } from "../document/texts";
import { asChoice } from "../play/brushes";
import { marksOfRule, type Drawn } from "./drawn";
import { changed, translation } from "./puzzle";
import type { Sight, Subject } from "./sight";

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

const DARK: Ink = "#1a2030";
const LINE = { ink: "#2f6fbf", width: 0.14, dash: "solid" } as const;
/** What the player can enter into a puzzle whose End is empty, in words. */
export const ENTRIES = {
  numbers: "numbers", paint: "paint in cells", stars: "stars in cells", line: "a line from cell to cell", loop: "a line along sides", walls: "walls between areas",
};
export type Entry = keyof typeof ENTRIES;

/** Says what the player enters while End is empty, and gives Play the tool for it. Without an entry, that is open again. */
export function beginWith(document: DesignDocument, entry?: Entry): void {
  if (entry === "numbers") return setNumbers(document, { from: 1, to: longestLine(document) }, true);
  const answers: Answers = entry === "paint" ? { Shade: { choices: paintsOfClues(document) } }
    : entry === "stars" ? { Place: { choices: [{ look: { shape: "star", ink: "auto", size: 0.6 } }] } }
    : entry === "line" ? { Connect: { choices: [{ ...LINE, ends: ["none", "none"] }] } }
    : entry === "loop" ? { Trace: { choices: [LINE] } }
    : entry === "walls" ? { Divide: { added: true } } : {};
  const { fills: _, borders: __, answers: ___, ...play } = document.play;
  const { numbers: ____, ...meaning } = document.meaning;
  document.edit((draft) => {
    draft.set("play", "settings", entry || Object.keys(play).length ? { ...play, ...(entry && { answers }) } : undefined);
    draft.set("meaning", "all", tidy(meaning));
  }, null);
}

/** Makes printed walls a part of the answer, though those in End look different. The areas end at them, and the player can't remove them. */
export function countAsWalls(document: DesignDocument, { sort: { look } }: Drawn): void {
  const { play } = document;
  const { Divide } = play.answers ?? {};
  const given: Lock = { look: look as BorderLook, role: "given" };
  const others = Divide?.locks?.filter((lock) => lockKey({ ...lock, role: "given" }) !== lockKey(given)) ?? [];
  document.edit((draft) => draft.set("play", "settings", { ...play, answers: { ...play.answers, Divide: withLocks(Divide, [...others, given]) } }), null);
}

/** How many cells the longest line has, but at most 9, as a line often holds each number once. */
function longestLine({ fields }: DesignDocument): number {
  const { cells, lattice } = fields.list.find(({ block }) => !block)!;
  const lines = new Map<number, number>();
  for (const cell of cells) {
    const lane = lattice.lane(cell, lattice.axes[0]!);
    lines.set(lane, (lines.get(lane) ?? 0) + 1);
  }
  return Math.min(9, Math.max(...lines.values()));
}

/** The paints that the clues beside the grid count, or else a dark one. */
function paintsOfClues(document: DesignDocument): PaintChoice[] {
  const paints = new Map<string, PaintChoice>();
  for (const [key, mark] of document.marks("start")) {
    const field = document.fields.of(placeOf(key));
    if (!field?.block || !("text" in mark) || !fillsPlace(key, mark)) continue;
    const choice = asChoice(field, placeOf(key), paintOf(mark)) as PaintChoice;
    paints.set(choiceKey(choice), choice);
  }
  return paints.size ? [...paints.values()] : [{ paint: DARK }];
}

/** Leaves out the sorts of marks that nothing is said about. A design without any meaning says nothing about it. */
function tidy(meaning: Meaning): Meaning | undefined {
  const spoken = new Set(meaning.rules.flatMap(marksOfRule));
  const marks = Object.fromEntries(Object.entries(meaning.marks).filter(([id, { about, side }]) => spoken.has(id) || about !== undefined || side !== undefined));
  return meaning.rules.length || Object.keys(marks).length || meaning.numbers || meaning.empty ? { ...meaning, marks } : undefined;
}

/** Puts a rule in the place of another one, or adds it. */
export const setRule = (document: DesignDocument, index: number, rule: MeantRule, drawn: readonly Drawn[], sights: ReadonlyMap<string, Sight>, ...along: MeantRule[]): void =>
  changeMeaning(document, (meaning) => ({
    ...meaning,
    marks: { ...meaning.marks, ...Object.fromEntries(drawn.map(({ id, sort }) => [id, withSubject(sort, sights.get(id)?.subjects)])) },
    rules: meaning.rules.toSpliced(index, 1, rule, ...along),
  }));
/** Adds a rule, and in the same step those that come `along` with it. */
export const addRule = (document: DesignDocument, rule: MeantRule, drawn: readonly Drawn[], sights: ReadonlyMap<string, Sight>, ...along: MeantRule[]): void =>
  setRule(document, document.meaning.rules.length, rule, drawn, sights, ...along);

/** What a number is usually about depends on where the others stand. For a rule it stays, whatever is drawn later. */
const withSubject = (sort: Sort, [subject]: readonly Subject[] = []): Sort =>
  (sort.kind === "text" && sort.about === undefined && subject !== undefined && subject !== "line" ? { ...sort, about: subject } : sort);

/** Says what each of some marks is about. What is usual needs no word. */
export function setSubject(document: DesignDocument, { id, sort: { about: _, ...sort } }: Drawn, subject: Subject, usual: Subject): void {
  changeMeaning(document, (meaning) => ({ ...meaning, marks: { ...meaning.marks, [id]: { ...sort, ...(subject !== usual && subject !== "line" && { about: subject }) } } }));
}

/** A rule about other marks, wherever it speaks about some of these. */
export const aboutOthers = (rule: MeantRule, from: string, to: string): MeantRule =>
  changed(rule, translation((word) => word.replace(new RegExp(`^@${from}(?= |$)`), `@${to}`)));

/** Makes the clues at each side a sort of their own. Until the author changes them, all of them keep the rules that they have. */
export function tellApart(document: DesignDocument, { id, sort, sides = [] }: Drawn, drawn: readonly Drawn[]): void {
  const last = Math.max(...drawn.map((one) => Number(one.id.slice(1))));
  const ids = sides.map((_, i) => (i ? `m${last + i}` : id));
  changeMeaning(document, (meaning) => ({
    ...meaning,
    marks: { ...meaning.marks, ...Object.fromEntries(sides.map((side, i) => [ids[i]!, { ...sort, side }])) },
    rules: meaning.rules.flatMap((rule) => (marksOfRule(rule).includes(id) ? ids.map((other) => aboutOthers(rule, id, other)) : [rule])),
  }));
}

/** Makes one sort of the clues at all sides again, with all of their rules. */
export function bringTogether(document: DesignDocument, { sort: { side: _, ...sort } }: Drawn): void {
  changeMeaning(document, (meaning) => {
    const apart = Object.entries(meaning.marks).filter(([, one]) => one.side !== undefined && one.kind === sort.kind && same(one.look, sort.look)).map(([id]) => id);
    const [first] = apart;
    const rules = meaning.rules.map((rule) => apart.reduce((now, id) => aboutOthers(now, id, first!), rule));
    return {
      ...meaning,
      marks: { ...Object.fromEntries(Object.entries(meaning.marks).filter(([id]) => !apart.includes(id))), [first!]: sort },
      rules: rules.filter((rule, i) => rules.findIndex((other) => same(rule, other)) === i),
    };
  });
}

export const removeRule = (document: DesignDocument, index: number): void =>
  changeMeaning(document, (meaning) => ({ ...meaning, rules: meaning.rules.filter((_, i) => i !== index) }));

export const fillIn = (document: DesignDocument, index: number, blank: string, value: Tree): void =>
  changeMeaning(document, (meaning) => ({
    ...meaning,
    rules: meaning.rules.map((rule, i) => (i === index && "use" in rule ? { ...rule, with: { ...rule.with, [blank]: value } } : rule)),
  }));
