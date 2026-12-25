/** Goes the way of an author with a random drawing, from the marks to the verdict, and compares that with what trying everything gave. */
import type { Tree } from "../../document/design";
import { DesignDocument } from "../../document/document";
import { same } from "../../document/same";
import { readDesign } from "../../document/readFile";
import { writeDesign } from "../../document/writeFile";
import { addRule, changeMeaning, fillIn, setNumbers, tellApart } from "../../meaning/edits";
import type { Layer, Value } from "../../meaning/entered";
import { engine } from "../engine";
import { mean, meaningOf } from "../meaning";
import type { Drawing } from "./drawing";
import { emptyOf, PAINTS, SHAPES, type Told } from "./sketch";

const VERDICTS = ["none", "one", "more"] as const;
const wrong = (words: string) => ({ wrong: words });

/** The sort of a mark. Lines and areas get other numbers when a file is opened, so they are known by what they look like. */
function idOf(document: DesignDocument, drawing: Drawing, about: string): string {
  const mark = drawing.design.start.get(about);
  const { drawn } = meaningOf(document);
  const found = drawn.find(({ sort, keys }) => (about === "heavy" ? sort.on === "heavy" : about.includes("#") && !about.includes("/") ? keys.some((key) => same(document.get("start", key), mark)) : keys.includes(about)));
  if (!found) throw new Error(`Nothing was found for ${about}`);
  return found.id;
}

/** Takes up a rule as a click does, and changes what its blanks usually say. */
function takeUp(document: DesignDocument, drawing: Drawing, { use, about, subject, offered = {}, blanks = {}, bare, isApart }: Told): void {
  if (isApart) {
    const { drawn } = meaningOf(document);
    const clues = drawn.find(({ keys }) => keys.includes(about!))!;
    if (!clues.sort.side) tellApart(document, clues, drawn);
  }
  if (about !== undefined && subject !== undefined) {
    const id = idOf(document, drawing, about);
    const sight = meaningOf(document).puzzle.sights.get(id)!;
    // Where they could only mean one thing, the author isn't asked.
    if (sight.subjects.length && sight.subject !== subject) mean(document, id, subject);
  }
  // What marks are called depends on what is said about them.
  const id = about === undefined ? undefined : idOf(document, drawing, about);
  const { drawn, puzzle } = meaningOf(document);
  const asked = puzzle.about(id);
  const question = bare ? asked[1] : asked[0];
  if (!question) throw new Error("There are no lines without a clue");
  const told = engine.offer(puzzle.file([]), { ...question, answer: puzzle.answer() }, { ms: 20_000 });
  if ("problems" in told) throw new Error(told.problems.map(({ text }) => text).join("\n"));
  const offer = told.offers.find((one) => one.use === use && Object.entries(offered).every(([blank, word]) => one.with[blank] === word));
  if (!offer) throw new Error(`“${use}” isn't offered`);
  const choices = new Set(offer.parts.flatMap((part) => (typeof part === "object" && part.choices ? [part.blank] : [])));
  addRule(document, puzzle.keep(offer, choices), drawn, puzzle.sights);
  const index = document.meaning.rules.length - 1;
  for (const [blank, value] of Object.entries(blanks)) {
    const rule = document.meaning.rules[index] as { with: Record<string, Tree> };
    if (!(blank in rule.with) && !offer.parts.some((part) => typeof part === "object" && part.blank === blank)) throw new Error(`“${use}” has no blank for “${blank}”`);
    if (JSON.stringify(rule.with[blank]) !== JSON.stringify(value)) fillIn(document, index, blank, value);
  }
}

/** What the engine has for a place, in the numbers of the drawing. */
function valueOf({ entry }: Drawing, { names, looks }: Layer, value: Value | undefined): number {
  if (value === undefined) return emptyOf(entry);
  if (typeof value !== "number") return value ? 1 : 0;
  const look = looks?.[value - 1];
  if (entry === "letters") return names!.length ? "ABC".indexOf(names![value - 1]!) + 1 : value;
  if (entry === "paints") return PAINTS.indexOf((look as { paint: typeof PAINTS[number] }).paint) + 1;
  return entry === "symbols" ? SHAPES.indexOf((look as { look: { shape: typeof SHAPES[number] } }).look.shape) + 1 : value;
}

/** What the engine makes of a drawing that isn't so. It is `untold` if the engine can't tell, as with a very large product. */
export function judge(drawing: Drawing): { wrong?: string; untold?: true } {
  const document = new DesignDocument(readDesign(writeDesign(drawing.design)));
  if (drawing.numbers) setNumbers(document, drawing.numbers, true);
  if (drawing.saysEmpty) changeMeaning(document, (meaning) => ({ ...meaning, empty: true }));
  for (const told of drawing.told) takeUp(document, drawing, told);
  const { rules } = document.meaning;
  const { puzzle, entered } = meaningOf(document);
  const [layer] = entered.layers as [Layer];
  const { solutions, answer, isRight, places } = drawing;

  const proof = engine.prove(puzzle.question(rules), { ms: 20_000 });
  if ("problems" in proof) throw new Error(proof.problems.map(({ text }) => text).join("\n"));
  if (proof.verdict === "cannot say" || proof.verdict === "stopped") return { untold: true };
  const verdict = VERDICTS[solutions.length]!;
  if (proof.verdict !== verdict) return wrong(`The verdict is “${proof.verdict}”, but there ${verdict === "none" ? "is no answer" : verdict === "one" ? `is one: ${solutions[0]!.join(" ")}` : `are several: ${solutions.map((one) => one.join(" ")).join(" and ")}`}`);
  if (verdict === "one") {
    const [found] = puzzle.values(proof.answers[0]!) as [ReadonlyMap<string, Value>];
    const held = places.map((place) => valueOf(drawing, layer, found.get(place)));
    if (held.join() !== solutions[0]!.join()) return wrong(`The answer is ${solutions[0]!.join(" ")}, but it says ${held.join(" ")}`);
  }
  const check = engine.check(puzzle.file(rules), puzzle.answer(), { ms: 20_000 });
  if ("problems" in check) throw new Error(check.problems.map(({ text }) => text).join("\n"));
  if (check.verdict !== (isRight ? "right" : "wrong")) return wrong(`End has ${answer.join(" ")}, which is ${isRight ? "right" : "wrong"}, but it is called ${check.verdict}`);
  return {};
}
