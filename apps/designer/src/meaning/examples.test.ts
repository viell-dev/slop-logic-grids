/**
 * Our own puzzles get their rules as an author would give them: with ready-made ones that the engine offers and fills in,
 * and with those that have to be built. That each of these can be built from what fits is tested with the engine. The files
 * have the same rules. After a change here, `npx vitest run src/meaning/examples.test.ts -u` writes them anew.
 */
import { describe, expect, it } from "vitest";
import type { DesignDocument } from "../document/document";
import { readFileSync } from "node:fs";
import type { Check, Offer, Proof } from "@logic-grids/engine";
import { writeDesign } from "../document/writeFile";
import type { About, Meaning, OwnRule, Play, Tree } from "../document/design";
import { engine, withEngine } from "../testing/engine";
import { mean, meaningOf, offersFor, take } from "../testing/meaning";
import { withoutRules } from "../testing/pictures";
import { addRule, beginWith, setNumbers, type Entry } from "./edits";

/** The name of a rule, and the mark that it is about. Without one it is about the answer. Then which of several offers is meant. */
type Added = [use: string, about?: string, blanks?: Record<string, Tree>];
/** What some marks are about, where it isn't what usually is meant. */
type Meant = [about: string, subject: About];
interface Given { rules: (Added | OwnRule)[]; play?: Play; meant?: Meant[] }
/** For a puzzle whose End is still empty, what the author says that the player enters. */
interface Begun { entry: Entry; numbers?: Meaning["numbers"]; rules: Added[] }

const pathOf = (name: string) => `../../examples/${name}.json`;

/** A cell is shaded exactly where this holds for it. */
const shadedWhere = (holds: Tree): OwnRule => ({ each: ["$a", ["every", "cell"]], must: ["=", ["value", "@Shade", "$a"], holds] });

const PUZZLES: Record<string, Given> = {
  "binary-strip": { rules: [["as often as"], ["never three alike"]] },
  "crowded-board": { meant: [["text clue", 2]], rules: [
    ["no repeats"],
    ["in order", "line bulb"], ["add up", "area dashes"], ["add up around", "text corner"], ["add up", "text clue"],
    ["without a gap", "area round"], ["at least apart", "border"], ["points to", "symbol chevron"], ["so many times", "symbol dot"],
  ] },
  "diagonal-sums": { rules: [["add up", "text part"], ["no repeats", "text part"]] },
  "edge-loop": { rules: [["one loop around cells"], ["count the sides", "text"], ["never uses", "symbol side"]] },
  fireflies: { rules: [["so many in each"], shadedWhere(["some", "$b", ["at", "$a", "cell"], ["value", "@Write", "$b"]])] },
  "four-elements": { rules: [["no repeats"], ["no repeats", "border heavy"]] },
  "gutter-inequalities": { rules: [["no repeats"], ["points to", "symbol"]] },
  "nine-boxes-play": { rules: [["no repeats"], ["no repeats", "border heavy"]] },
  "one-star-per-region": { rules: [["so many in each"], ["so many in each", "area"], ["never touch", undefined, { touch: "by side or corner" }]] },
  "pearl-loop": { rules: [
    ["one loop"],
    ["turns or not", "symbol open"], ["turns beside", "symbol open"],
    ["turns or not", "symbol"], ["turns beside", "symbol"],
  ] },
  // Each block shape is a sort of its own. No piece holds two of them, as their shapes differ.
  "perforated-window": { play: { borders: "divide", answers: { Divide: { locks: [{ look: { ink: "auto", width: 0.12, dash: "solid" }, role: "given" }] } } }, rules: [
    ["every size", undefined, { size: 4 }],
    ["shape of the area", "symbol [1,3],[2,3]"], ["shape of the area", "symbol [2,2],[1,3]"], ["shape of the area", "symbol [1,3],[1,4]"],
    ["shapes on both sides", "symbol open", { have: "have different shapes" }], ["shapes on both sides", "symbol diamond !open"],
  ] },
  "rectangle-division": { rules: [["rectangles"], ["one in each", "text"], ["size of the area", "text"]] },
  "seven-by-seven-loop": { rules: [["one loop around cells"], ["count the sides", "text"]] },
  skyline: { rules: [["no repeats"], ["visible from the start", "text clue"]] },
  "split-colour-picture": { rules: [["coloured runs", "text clue"]] },
  "shaded-latin-board": { rules: [
    ["no repeats"],
    shadedWhere(["or", ["=", ["value", "@Write", "$a"], 2], ["=", ["value", "@Write", "$a"], 4]]),
  ] },
  "shaded-latin-square": { rules: [["no repeats"], ["even or odd", "fill #cdc7ba"], ["even or odd", "fill #2f9c95"]] },
  "three-axis-picture": { rules: [["coloured runs", "text clue"]] },
  "three-axis-with-zero": { rules: [["coloured runs", "text clue"]] },
  "two-cage-styles": { rules: [["no repeats"], ["add up", "area dashes"], ["multiply", "area #c8452f"]] },
  "two-grids": { rules: [["no repeats"], ["all the same", "line"]] },
  "up-and-away": { rules: [["coloured runs", "text clue"]] },
};

const WITHOUT_END: Record<string, Begun> = {
  "coloured-picture": { entry: "paint", rules: [["coloured runs", "text clue"]] },
  "nine-boxes": { entry: "numbers", rules: [["no repeats"], ["no repeats", "border heavy"]] },
  "split-sums": { entry: "numbers", numbers: { from: 1, to: 9 }, rules: [["add up", "text part"], ["no repeats", "text part"]] },
};
/** The answer of a puzzle that is kept with the engine, which knows its rules in the words of its own file. */
function answerOf(name: string): Record<string, number> {
  const { answer } = JSON.parse(readFileSync(new URL(`../../../../crates/engine/puzzles/examples/${name}.json`, import.meta.url), "utf8")) as { answer: Record<string, Record<string, number>> };
  return Object.values(answer)[0]!;
}

/** The marks that a few words describe: their kind, and the colour or the place where that isn't enough. `!open` are filled. */
function idOf(document: DesignDocument, words: string): string {
  const [kind, ...more] = words.split(" ");
  const all = meaningOf(document).drawn.filter(({ sort }) => sort.kind === kind);
  const found = all.find(({ sort }) => more.every((word) => JSON.stringify(sort).includes(word.replace("!", "")) !== word.startsWith("!")));
  if (!found) throw new Error(`${words}: ${JSON.stringify(all.map(({ sort }) => sort))}`);
  return found.id;
}

function withChanges(offer: Offer): { offer: Offer; isOffered: boolean }[] {
  const others = offer.parts.flatMap((part) => {
    if (typeof part === "string") return [];
    const now = offer.with[part.blank];
    const choices = part.choices ?? (part.number && typeof now === "number" ? [now - 1, now + 1].filter((number) => number >= 0) : []);
    return choices.filter((choice) => choice !== now).map((choice) => ({ offer: { ...offer, with: { ...offer.with, [part.blank]: choice } }, isOffered: false }));
  });
  return [{ offer, isOffered: true }, ...others];
}

describe.runIf(withEngine)("Our own puzzles", () => {
  it.each(Object.entries(PUZZLES))("%s has the one answer in End", async (name, { rules, play, meant = [] }) => {
    const document = withoutRules(name);
    if (play) document.edit((draft) => draft.set("play", "settings", play));
    for (const [about, subject] of meant) mean(document, idOf(document, about), subject);
    // Whoever takes one of the first three gets the rule that was meant.
    for (const rule of rules) {
      if (Array.isArray(rule)) expect(take(document, rule[0], rule[1] && idOf(document, rule[1]), rule[2]), rule[0]).toBeLessThan(3);
      else addRule(document, rule, meaningOf(document).drawn, meaningOf(document).puzzle.sights);
    }
    const { puzzle, entered: { layers } } = meaningOf(document);
    const text = puzzle.file(document.meaning.rules);
    expect(engine.read(text).problems).toEqual([]);
    expect(engine.check(text, puzzle.answer(), { ms: 20_000 })).toEqual({ verdict: "right" });
    const proof = engine.prove(text, { ms: 20_000 });
    if ("problems" in proof) throw new Error(JSON.stringify(proof.problems));
    expect(proof.verdict).toBe("one");
    const found = puzzle.values(proof.answers[0]!).map((values) => new Map([...values].filter(([, value]) => value !== false)));
    expect(found.map((values) => [...values].sort())).toEqual(layers.map(({ printed, end }) => [...printed, ...end].filter(([, value]) => value !== false).sort()));
    await expect(writeDesign(document.toDesign())).toMatchFileSnapshot(pathOf(name));
  }, 60_000);

  /** Every rule on offer is one that somebody could take by mistake, and so is each with another choice or number in one of its blanks. */
  it.each(Object.entries(PUZZLES))("%s: End finds every wrong rule that it breaks", (name, { play }) => {
    const document = withoutRules(name);
    if (play) document.edit((draft) => draft.set("play", "settings", play));
    const { drawn, entered: { layers }, puzzle } = meaningOf(document);
    const answer = puzzle.answer();
    // Whatever End leaves out isn't there. An empty cell can't be printed, so a rule says that it is one.
    const known = puzzle.answer(layers.map(({ places, printed, end }) => new Map(places.map((place) => [place, printed.get(place) ?? end.get(place) ?? false]))));
    const rules: object[] = [], marks: Record<string, object> = {};
    for (const [i, [layer, values]] of Object.entries(known).entries()) {
      if (!layers[i]!.numbers) continue;
      const empty = Object.keys(values).filter((cell) => values[cell] === false);
      if (!empty.length) continue;
      for (const cell of empty) delete values[cell];
      marks[`no ${layer}`] = { on: "cell", at: empty };
      rules.push({ each: ["c", ["given", `no ${layer}`]], must: ["not", ["has", layer, "c"]] });
    }
    for (const id of [undefined, ...drawn.map(({ id }) => id)]) {
      for (const { offer, isOffered } of offersFor(puzzle, id).flatMap(withChanges)) {
        const file = puzzle.file([puzzle.keep(offer, new Set())]);
        const board = JSON.parse(file) as { marks: object; rules: object[] };
        const words = `${offer.use} ${JSON.stringify(offer.with)}`;
        const { verdict } = engine.check(file, answer, { ms: 20_000 }) as Check;
        expect(["right", "wrong"], words).toContain(verdict);
        const isBroken = verdict === "wrong";
        if (isOffered) expect(offer.fit!.broken + offer.fit!.places.length > 0, words).toBe(isBroken);
        // The solver goes another way: with all of End printed, there is no answer.
        const printed = { ...board, known, marks: { ...board.marks, ...marks }, rules: [...board.rules, ...rules] };
        const proof = engine.prove(JSON.stringify(printed), { ms: 20_000 }) as Proof;
        expect(proof.verdict, words).toBe(isBroken ? "none" : "one");
      }
    }
  }, 120_000);

  it.each(Object.entries(WITHOUT_END))("%s has one answer before End holds it", async (name, { entry, numbers, rules }) => {
    const document = withoutRules(name);
    beginWith(document, entry);
    if (numbers) setNumbers(document, numbers, true);
    for (const [use, about] of rules) take(document, use, about && idOf(document, about));
    const { puzzle } = meaningOf(document);
    const text = puzzle.file(document.meaning.rules);
    expect(engine.check(text, puzzle.answer(), { ms: 20_000 })).toMatchObject({ verdict: "open" });
    const proof = engine.prove(text, { ms: 20_000 }) as Proof;
    expect(proof.verdict).toBe("one");
    const found = [...puzzle.values(proof.answers[0]!)[0]!].map(([cell, value]) => [cell.slice("g1/".length), value]);
    expect(Object.fromEntries(found)).toEqual(answerOf(name));
    await expect(writeDesign(document.toDesign())).toMatchFileSnapshot(pathOf(name));
  }, 60_000);
});
