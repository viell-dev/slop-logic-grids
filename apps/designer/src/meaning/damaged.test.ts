/**
 * Files that somebody changed by hand, or that a program spoilt. Each is refused with a reason, or opens with all that is
 * wrong in sight. The tests of the file itself have more that are refused, for what is wrong with a drawing.
 */
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { MeantRule } from "../document/design";
import { DesignDocument } from "../document/document";
import { readDesign, VersionError } from "../document/readFile";
import { writeDesign } from "../document/writeFile";
import { propose } from "../play/proposal";
import { engine, withEngine } from "../testing/engine";
import { entriesOf, meaningOf } from "../testing/meaning";
import { Dice } from "../testing/random/dice";
import { marksOfRule } from "./drawn";
import { beginWith, removeRule, setNumbers } from "./edits";

/** A file is changed in ways that no type allows. */
type Json = any;

const EXAMPLES = new URL("../../examples/", import.meta.url);
const FILES = readdirSync(EXAMPLES).filter((name) => name.endsWith(".json")).map((name) => readFileSync(new URL(name, EXAMPLES), "utf8"));
/** Rule 0 is about each line, rule 1 about the dashed cages, which are `m1`, and rule 2 about the red ones, which are `m2`. */
const CAGES = readFileSync(new URL("two-cage-styles.json", EXAMPLES), "utf8");
const WRONG = 1, ADDED = 3;

/** All that the Rules view shows as wrong or as open, in short. */
function inSight(document: DesignDocument): string[] {
  const entered = entriesOf(document);
  if ("why" in entered) return [`enters: ${entered.why}`];
  const { puzzle, drawn } = meaningOf(document);
  const { rules } = document.meaning;
  const { problems, notes = [] } = engine.read(puzzle.file(rules));
  const sound = [...rules.keys()].filter((i) => !problems.some(({ rule }) => rule === i));
  const told = engine.check(puzzle.file(sound.map((i) => rules[i]!)), puzzle.answer(), { ms: 1_000 });
  if (!("verdict" in told)) throw new Error(JSON.stringify(told));
  return [
    ...problems.map(({ rule, text }) => `rule ${rule}: ${text}`),
    ...(told.verdict === "wrong" ? told.broken ?? [] : []).flatMap((one) => ("rule" in one ? [`End breaks rule ${sound[one.rule!]}`] : [])),
    ...drawn.filter(({ keys, parts }) => !keys.length && !parts).map(({ id }) => `none of ${id} left`),
    ...drawn.flatMap(({ id }) => { const { lost } = puzzle.sights.get(id)!; return lost ? [`${lost} of ${id} tell a rule nothing`] : []; }),
    ...entered.layers.filter(({ odd }) => odd.length).map(({ odd }) => `${odd.length} cells have something else`),
    ...notes.map(({ text }) => text),
  ];
}
const opened = (text: string) => new DesignDocument(readDesign(text));
const saved = (document: DesignDocument) => writeDesign(document.toDesign());
const add = (file: Json, rule: unknown) => { file.meaning.rules.push(rule); };
const nested = (depth: number): unknown => (depth ? ["not", nested(depth - 1)] : true);

const REFUSED: [string, string | ((file: Json) => void), RegExp][] = [
  ["a file that ends in the middle", CAGES.slice(0, CAGES.length / 2), /The file is damaged/],
  ["a cell that the grid can't have", (f) => { f.start["text|g1/f:1,x"] = { look: "l3", text: "7" }; }, /not a place/],
  ["marks of a look that is gone", (f) => { f.meaning.marks.m1.look = "l9"; }, /look "l9"/],
  ["marks of an unknown kind", (f) => { f.meaning.marks.m1.kind = "picture"; }, /kind of "m1" must be/],
  ["marks with a name of another form", (f) => { f.meaning.marks["the cages"] = f.meaning.marks.m1; }, /"the cages" is not a name/],
  ["rules without the list of marks", (f) => { delete f.meaning.marks; }, /marks that rules speak about/],
  ["marks without the list of rules", (f) => { delete f.meaning.rules; }, /rules for the engine must be a list/],
  ["a sentence in the place of a rule", (f) => add(f, "No digit repeats."), /rule for the engine must be an object/],
  ["a rule without its blanks", (f) => { delete f.meaning.rules[WRONG].with; }, /filled in with/],
  ["places without a name", (f) => add(f, { each: [["every", "cell"]], must: true }), /a name for each of its places/],
  ["a rule that never ends", (f) => add(f, { must: nested(60) }), /too long/],
  ["half a number", (f) => add(f, { must: ["=", 1, 0.5] }), /whole number/],
];

/** What could stand anywhere in a file, and hardly fits. */
const ODD: Json[] = [null, "", 0, -1, 0.5, 1e9, "x", "@m1", "@m99", "@m1 bare", "g1/f:0,0", [], {}, true, [[]], ["=", 1, 2]];
type Part = { holder: Json; key: string | number };
const valueOf = ({ holder, key }: Part): Json => holder[key];

/** Every part of a file, with what holds it. */
function partsOf(holder: Json): Part[] {
  if (typeof holder !== "object" || holder === null) return [];
  const keys = Array.isArray(holder) ? [...holder.keys()] : Object.keys(holder);
  return keys.flatMap((key) => [{ holder, key }, ...partsOf(holder[key])]);
}
/** Up to three changes: something that stands in another place of the same name, or something odd or nothing at all. */
function damage(text: string, dice: Dice): string {
  const file = JSON.parse(text);
  for (let left = dice.from(1, 3); left > 0; left--) {
    // Most of a file are marks, so what is said about them gets its turn.
    const said = dice.chance(60) ? partsOf(file.meaning) : [];
    const parts = said.length ? said : partsOf(file);
    const part = dice.pick(parts);
    const { holder, key } = part;
    const alike = parts.filter((other) => (typeof key === "number" ? typeof other.key === "number" : other.key === key) && typeof valueOf(other) === typeof valueOf(part));
    if (dice.chance(75)) holder[key] = structuredClone(valueOf(dice.pick(alike)));
    else if (dice.chance(60)) holder[key] = structuredClone(dice.pick(ODD));
    else if (Array.isArray(holder)) holder.splice(Number(key), 1);
    else delete holder[key];
  }
  return JSON.stringify(file);
}

/** What the author does about it: takes a rule out, or something else. `left` is what is still in sight then. */
type Mend = number | ((document: DesignDocument) => void);
const OPENED: [string, change: (file: Json) => void, sight: string[], mend: Mend, left?: string[]][] = [
  ["a rule about marks that the file doesn't name", (f) => { delete f.meaning.marks.m1; }, ["rule 1: Something is missing here: a mark or set."], WRONG, ["No rule speaks about 'cage (2)'."]],
  ["a rule about marks that aren't drawn", (f) => { for (const key of Object.keys(f.start)) if (f.start[key].look === "l1") delete f.start[key]; }, ["none of m1 left", "No rule speaks about 'clue'."], WRONG, ["No rule speaks about 'clue'."]],
  ["a rule about marks that lie somewhere else", (f) => { f.meaning.marks.m1.on = "corner"; }, ["none of m1 left", "No rule speaks about 'cage (2)'."], WRONG, ["No rule speaks about 'cage (2)'."]],
  ["two names for the same marks", (f) => { f.meaning.marks.m3 = f.meaning.marks.m1; add(f, { ...f.meaning.rules[2], with: { ...f.meaning.rules[2].with, group: ["given", "@m3"] } }); }, ["none of m3 left"], ADDED],
  ["a ready-made rule that nobody knows", (f) => { f.meaning.rules[WRONG].use = "toString"; }, ["rule 1: There is no ready-made rule called 'toString'."], WRONG, ["No rule speaks about 'cage (2)'."]],
  ["a blank that is missing", (f) => { delete f.meaning.rules[WRONG].with.sum; }, ["rule 1: Something is missing here: a number that is written on the items."], WRONG, ["No rule speaks about 'cage (2)'."]],
  ["a blank that the rule doesn't have", (f) => { f.meaning.rules[WRONG].with.total = 4; }, ["rule 1: 'add up' has no blank called 'total'. It has: digit, group, sum."], WRONG, ["No rule speaks about 'cage (2)'."]],
  ["something else in a blank", (f) => { f.meaning.rules[WRONG].with.group = 5; }, ["rule 1: This is a number, but places is needed here. Needed here is items that have cells."], WRONG, ["No rule speaks about 'cage (2)'."]],
  ["a rule about something that the player doesn't enter", (f) => { f.meaning.rules[WRONG].with.digit = "@Shade"; }, ["rule 1: Something is missing here: a layer of numbers on the cells."], WRONG, ["No rule speaks about 'cage (2)'."]],
  ["lines that the grid doesn't have", (f) => { f.meaning.rules[0].with.group = ["lines", "rising strip"]; }, ["rule 0: 'rising strip' is not a kind of line here. There are: row, column, any."], 0],
  ["a rule that says nothing", (f) => add(f, { must: null }), ["rule 3: Something is missing here: a condition."], ADDED],
  ["a block that nobody knows", (f) => add(f, { must: ["sing", 1] }), ["rule 3: There is no piece called 'sing'."], ADDED],
  ["a block with too much in it", (f) => add(f, { must: ["not", true, false] }), ["rule 3: 'not' takes 1 part, not 2."], ADDED],
  ["a name that stands for nothing", (f) => add(f, { must: ["=", ["value", "@Write", "$a"], 1] }), ["rule 3: Nothing is called '$a' here."], ADDED],
  ["lines without a clue of marks that are none", (f) => add(f, { use: "nothing in it", with: { group: ["given", "@m1 bare"] } }), ["rule 3: Something is missing here: a layer that can leave cells empty."], ADDED],
  ["numbers that End doesn't keep to", (f) => { f.meaning.numbers = { from: 1, to: 3 }; }, ["10 cells have something else"], (document) => setNumbers(document, undefined, false)],
  ["rules, but nothing in End", (f) => { f.end = {}; }, ["enters: This is read from End, which is still empty. You can also say it here."], (document) => beginWith(document, "numbers")],
  ["marks on a cell that the grid doesn't have", (f) => { f.grids.g1.cells.pop(); }, ["1 of m1 tell a rule nothing", "1 of m2 tell a rule nothing"], (document) => { for (const key of document.marks("start").keys()) document.edit((draft) => draft.set("start", key, undefined)); }, ["none of m1 left", "none of m2 left"]],
];

describe("a damaged file", () => {
  it.each(REFUSED)("with %s is refused", (_, change, reason) => {
    const file = JSON.parse(CAGES);
    if (typeof change !== "string") change(file);
    expect(() => readDesign(typeof change === "string" ? change : JSON.stringify(file))).toThrow(reason);
  });

  it.runIf(withEngine).each(OPENED)("with %s opens", (_, change, sight, mend, left = []) => {
    const file = JSON.parse(CAGES);
    change(file);
    const document = opened(JSON.stringify(file));
    const { rules } = document.meaning;
    expect(inSight(document)).toEqual(sight);
    expect(rules).toHaveLength(file.meaning.rules.length);

    // Saving it loses nothing more.
    const text = saved(document);
    expect(opened(text).meaning).toEqual(document.meaning);
    expect(saved(opened(text))).toBe(text);

    // Whatever is drawn next, no rule is about it.
    const drawnOn = opened(text);
    drawnOn.edit((draft) => draft.set("start", "area|#9", { look: { outline: "sides", ink: "auto", width: 0.1 }, cells: ["g1/f:0,0", "g1/f:1,0"] }));
    expect(opened(saved(drawnOn)).meaning).toEqual(document.meaning);

    if (typeof mend === "number") removeRule(document, mend);
    else mend(document);
    expect(inSight(document)).toEqual(left);
    expect(document.meaning.rules).toEqual(typeof mend === "number" ? rules.toSpliced(mend, 1) : rules);
  });

  it("never stops the program, whatever is damaged", () => {
    const first = Number(process.env.DAMAGED_FROM ?? 0);
    let count = 0;
    for (let seed = first; seed < first + Number(process.env.DAMAGED ?? 500); seed++) {
      const dice = new Dice(seed);
      const text = damage(dice.pick(FILES), dice);
      let document: DesignDocument;
      try {
        document = opened(text);
      } catch (error) {
        expect(error instanceof VersionError ? Error : (error as Error).constructor, `${seed}: ${(error as Error).stack}`).toBe(Error);
        continue;
      }
      count++;
      const again = opened(saved(document));
      expect(saved(again), `${seed}`).toBe(saved(document));
      expect(again.meaning, `${seed}`).toEqual(document.meaning);
      expect(again.marks("start").size, `${seed}`).toBe(document.marks("start").size);
      if (!withEngine || "why" in entriesOf(document)) continue;
      expect(() => inSight(document), `${seed}`).not.toThrow();
      // Each rule stands with some marks in the list, or with none of them.
      const listed = meaningOf(document).drawn.map(({ id }) => id);
      expect(listed, `${seed}`).toEqual(expect.arrayContaining(document.meaning.rules.flatMap(marksOfRule)));
      while (document.meaning.rules.length) {
        const { rules } = document.meaning;
        removeRule(document, 0);
        expect(document.meaning.rules, `${seed}`).toEqual(rules.slice(1));
      }
    }
    expect(count).toBeGreaterThan(100);
  }, 0);
});
