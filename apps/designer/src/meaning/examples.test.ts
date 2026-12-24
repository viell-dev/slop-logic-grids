/** Our own puzzles get their rules as an author would give them: with ready-made ones that the engine offers for a mark. */
import { describe, expect, it } from "vitest";
import type { Tree } from "@logic-grids/engine";
import type { DesignDocument } from "../document/document";
import type { Play } from "../document/design";
import { engine, withEngine } from "../testing/engine";
import { meaningOf, take } from "../testing/meaning";
import { example } from "../testing/pictures";
import { fillIn } from "./edits";

/** The name of a rule, the mark that it is about, and what the author changes in it. Without a mark it is about the answer. */
type Added = [use: string, about?: string, change?: Record<string, Tree>];
interface Given { rules: Added[]; play?: Play }

const PUZZLES: Record<string, Given> = {
  "binary-strip": { rules: [["as often as"], ["never three alike"]] },
  "edge-loop": { rules: [["one loop around cells"], ["count the sides", "text"], ["never uses", "symbol side"]] },
  "pearl-loop": { rules: [
    ["one loop"],
    ["turns or not", "symbol open", { turns: "goes straight through" }], ["turns beside", "symbol open"],
    ["turns or not", "symbol"], ["turns beside", "symbol", { turns: "goes straight through both of" }],
  ] },
  "rectangle-division": { rules: [["rectangles"], ["one in each", "text", { group: ["areas", "@Divide"] }], ["size of the area", "text"]] },
  "seven-by-seven-loop": { rules: [["one loop around cells"], ["count the sides", "text"]] },
  "shaded-latin-square": { rules: [["no repeats"], ["even or odd", "fill #cdc7ba", { even: "odd" }], ["even or odd", "fill #2f9c95"]] },
};

/** The marks that a few words describe: their kind, and the colour or the place where that isn't enough. */
function idOf(document: DesignDocument, words: string): string {
  const [kind, ...more] = words.split(" ");
  const all = meaningOf(document).drawn.filter(({ sort }) => sort.kind === kind);
  const found = all.find(({ sort }) => more.every((word) => JSON.stringify(sort).includes(word)));
  if (!found) throw new Error(`${words}: ${JSON.stringify(all.map(({ sort }) => sort))}`);
  return found.id;
}

describe.runIf(withEngine)("Our own puzzles", () => {
  it.each(Object.entries(PUZZLES))("%s has the one answer in End", (name, { rules, play }) => {
    const document = example(name);
    if (play) document.edit((draft) => draft.set("play", "settings", play));
    for (const [use, about, change] of rules) {
      take(document, use, about && idOf(document, about));
      for (const [blank, value] of Object.entries(change ?? {})) fillIn(document, document.meaning.rules.length - 1, blank, value);
    }
    const { puzzle, entered: { layers } } = meaningOf(document);
    const file = puzzle.file(document.meaning.rules);
    expect(engine.read(file)).toEqual({ problems: [] });
    expect(engine.check(file, puzzle.answer(), { ms: 20_000 })).toEqual({ verdict: "right" });
    const proof = engine.prove(file, { ms: 20_000 });
    if ("problems" in proof) throw new Error(JSON.stringify(proof.problems));
    expect(proof.verdict).toBe("one");
    const found = puzzle.values(proof.answers[0]!).map((values) => new Map([...values].filter(([, value]) => value !== false)));
    expect(found.map((values) => [...values].sort())).toEqual(layers.map(({ printed, end }) => [...printed, ...end].filter(([, value]) => value !== false).sort()));
  }, 60_000);
});
