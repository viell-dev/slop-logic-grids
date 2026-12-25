/** What was proven stays while a puzzle asks the engine the same, so nothing that its answers depend on may be missing from that. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Proof } from "@logic-grids/engine";
import { DesignDocument } from "../document/document";
import { readDesign } from "../document/readFile";
import { engine, withEngine } from "../testing/engine";
import { entriesOf, meaningOf } from "../testing/meaning";

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
/** Something else in the place of a part. Without it the part goes, or gets another key. */
interface Change { path: (string | number)[]; to?: Json; as?: string }

/** What can stand in a file, some of it in the wrong place. Files that make no sense any more are left out later. */
const WORDS = ["l1", "l2", "l3", "auto", "none", "solid", "dashes", "heavy", "square", "dot", "@Write", "@m1", "@m2", "Other words"];
const PLACE = /(?<=\/[fev]:)\d+/;
const moved = (place: string) => place.replace(PLACE, (at) => `${Number(at) + 1}`);

/** Changes every part of a file in turn. */
function* changesOf(tree: Json, path: Change["path"] = []): Generator<Change> {
  if (path.length) yield { path };
  if (typeof tree === "number") yield* [tree + 1, tree - 1].map((to) => ({ path, to }));
  if (typeof tree === "boolean") yield { path, to: !tree };
  if (typeof tree === "string") {
    const others = PLACE.test(tree) ? [moved(tree)] : /^\d$/.test(tree) ? [`${(Number(tree) + 1) % 10}`] : /^#[0-9a-f]{6}$/.test(tree) ? ["#b1a2c3"] : WORDS;
    yield* others.filter((other) => other !== tree).map((to) => ({ path, to }));
  }
  if (Array.isArray(tree)) for (const [i, part] of tree.entries()) yield* changesOf(part, [...path, i]);
  else if (tree && typeof tree === "object") for (const [key, part] of Object.entries(tree)) {
    yield* changesOf(part, [...path, key]);
    if (PLACE.test(key)) yield { path: [...path, key], as: moved(key) };
  }
}
function changed(tree: Json, { path: [step, ...rest], to, as }: Change): Json {
  if (step === undefined) return to!;
  const copy = (Array.isArray(tree) ? [...tree] : { ...(tree as object) }) as Record<string | number, Json>;
  if (rest.length || to !== undefined) copy[step] = changed(copy[step]!, { path: rest, to, as });
  else if (Array.isArray(copy)) copy.splice(step as number, 1);
  else {
    if (as) copy[as] = copy[step]!;
    delete copy[step];
  }
  return copy as Json;
}

/**
 * What can change without another question: names, looks, and all that Play and End are about. A mark in Start is only among
 * them if no rule reads it, or not all of it, as with the words on a cage.
 */
const FREE = /^(id|title|rules|colours|looks|end|play|grids\/\*(\/(name|at|unit|look|depth|gap|shifts|slot))?|start\/\*(\/look|\/text)?)( |$|\/)/;
const kindOfPart = ({ path, to, as }: Change) => {
  const [first, second, ...rest] = path;
  const way = first === "start" || first === "end" || first === "grids" ? [first, ...(second === undefined ? [] : ["*"]), ...rest] : path;
  return `${way.join("/")}${to !== undefined ? "" : as ? " moves" : " goes"}`;
};

function read(design: Json) {
  let document: DesignDocument;
  try {
    document = new DesignDocument(readDesign(JSON.stringify(design)));
  } catch {
    return null;
  }
  if ("why" in entriesOf(document)) return null;
  const { puzzle } = meaningOf(document);
  const { rules } = document.meaning;
  return { puzzle, question: puzzle.question(rules), file: puzzle.file(rules) };
}
const proofOf = (text: string) => engine.prove(text, { ms: 20_000 }) as Proof;

/** With all that a player can enter, on squares and triangles, and with one, several or no answers. */
const PUZZLES = {
  "../../examples": ["dots-and-cages", "one-of-each"],
  "../../../../docs/trials/rules-view/puzzles": ["birch-hill", "breakwater", "clay-tablet", "eaves", "harbour", "pinwheel", "plasterwork", "slate-roof", "stonefruit", "waymark"],
};
const puzzles = Object.entries(PUZZLES).flatMap(([folder, names]) => names.map((name) => [name, folder] as const));

describe.skipIf(!withEngine)("The question about a puzzle", () => {
  it.each(puzzles)("is another one after any change that matters: %s", (name, folder) => {
    const design = JSON.parse(readFileSync(new URL(`${folder}/${name}.json`, import.meta.url), "utf8")) as Json;
    const { puzzle, question, file } = read(design)!;
    const { verdict, answers } = proofOf(file);
    const values = answers.map((answer) => puzzle.values(answer));
    const { verdict: same, answers: found } = proofOf(question);
    expect([same, found.map((answer) => puzzle.values(answer))]).toEqual([verdict, values]);
    const known = new Set([file]);
    let [kept, others] = [0, 0];
    for (const change of changesOf(design)) {
      const now = read(changed(design, change));
      if (!now) continue;
      if (now.question !== question) { others++; continue; }
      kept++;
      expect(kindOfPart(change)).toMatch(FREE);
      if (known.has(now.file)) continue;
      known.add(now.file);
      // The file has all that is left out of the question.
      const proof = proofOf(now.file);
      expect([proof.verdict, proof.answers.map((answer) => now.puzzle.values(answer))], kindOfPart(change)).toEqual([verdict, values]);
    }
    expect(Math.min(kept, others)).toBeGreaterThan(50);
  }, 60_000);
});
