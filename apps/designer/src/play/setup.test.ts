import { expect, it } from "vitest";
import { ANSWERS, keyOf, placeOf, type TextMark } from "../document/design";
import { DesignDocument } from "../document/document";
import { newDesign } from "../document/newDesign";
import { readDesign } from "../document/readFile";
import { writeDesign } from "../document/writeFile";
import { centres, lineOf, samples } from "../testing/kinds";
import { Game } from "./game";
import { puzzleKey } from "./progress";
import { extraMarks, matches, propose, toolName } from "./proposal";

const text = (value: string): TextMark => ({ text: value, look: { ink: "auto", weight: 400, size: 0.6, face: "sans" } });
const fresh = () => newDesign({ kind: "square", columns: 3, rows: 1 });
const first = "text|g1/f:0,0";
const second = "text|g1/f:1,0";

it("keeps all six names in one undo step, without freezing the proposed characters or losing a game", () => {
  const design = fresh();
  design.end.set(first, text("7"));
  design.play = { greyAfter: 3, borders: "trace" };
  const doc = new DesignDocument(design);
  const old = writeDesign(design);
  const key = puzzleKey(doc, propose(doc));
  const draft = doc.begin(null);
  const answers = Object.fromEntries(ANSWERS.map((name) => [name, { name: "My " + name }]));
  draft.set("play", "settings", { ...doc.play, answers });
  expect(writeDesign(doc.asOfLastStep())).toBe(old);
  draft.commit();
  const file = writeDesign(doc.toDesign());
  expect(JSON.parse(file).version).toBe(8);
  const copy = new DesignDocument(readDesign(file));
  expect(writeDesign(copy.toDesign())).toBe(file);
  expect(puzzleKey(copy, propose(copy))).toBe(key);
  for (const kind of ANSWERS) expect(toolName(propose(copy), kind)).toBe("My " + kind);
  copy.edit((d) => d.set("end", second, text("0")));
  expect(propose(copy).write!.choices).toEqual([..."0123456789"]);
  expect(puzzleKey(copy, propose(copy))).not.toBe(key);
  doc.undo();
  expect(writeDesign(doc.toDesign())).toBe(old);
  doc.redo();
  expect(writeDesign(doc.toDesign())).toBe(file);
});

it.each(samples())("can reach the answer with a changed set of keys on $name", (sample) => {
  const design = sample.document.toDesign();
  const cells = lineOf(sample, 2);
  const a = keyOf("text", cells[0]!);
  const b = keyOf("text", cells[1]!);
  design.start.set(a, text("É"));
  design.end.set(b, text("É🜄"));
  design.play = { greyAfter: 2, answers: { Write: { choices: "🜄e\u0301🜄★", long: true, ignoreCase: true } } };
  const doc = new DesignDocument(design);
  // The stacked test grid supplies its own field, as it has no file representation.
  Object.assign(doc.fields.get(sample.field.id)!, sample.field);
  const proposal = propose(doc);
  expect(proposal.ready).toBe(true);
  expect(proposal.write!.given.get(cells[0]!)).toBe("É");
  expect(proposal.write!.choices).toEqual(["é", "★", "🜄"]);
  const game = new Game(doc, proposal);
  game.guides.helpers.grey = game.guides.helpers.matching = true;
  game.drag(sample.field, centres(sample, cells)[1]!, false, false)!.finish();
  game.type("É");
  expect(game.text(cells[1]!)).toBe("é");
  expect(game.usedUp()).toEqual(new Set(["é"]));
  expect(game.matchingCells().sort()).toEqual(cells.toSorted());
  game.type("🜄");
  game.check();
  expect(game.result).toBe("match");
  game.clear(true);
  game.type("★");
  expect(matches(proposal, game.marks)).toBe(false);
});

it("checks both directions of case, length and character restrictions with a key for each missing mark", () => {
  for (const [upper, lower] of [["Å", "å"], ["å", "Å"]] as const) {
    const design = fresh();
    design.end.set(first, text(upper));
    design.end.set(second, text(lower + "1"));
    const write = { choices: lower + "1", ignoreCase: false, long: false };
    design.play = { answers: { Write: write } };
    const proposal = () => propose(new DesignDocument(readDesign(writeDesign(design))));
    const problems = proposal();
    expect(problems.ready).toBe(false);
    expect([...problems.missing.values()]).toEqual([[first], [second]]);
    write.long = true;
    expect([...proposal().missing.values()]).toEqual([[first]]);
    write.ignoreCase = true;
    const valid = proposal();
    expect(valid.ready).toBe(true);
    const written = new Map([[first, text(lower)], [second, text(upper + "1")]]);
    expect(matches(valid, written)).toBe(true);
    expect(extraMarks(valid, written).size).toBe(0);
    written.set(second, text(upper));
    expect(matches(valid, written)).toBe(false);
    expect(extraMarks(valid, written, [placeOf(second)]).size).toBe(0);
    expect([...extraMarks(valid, written)]).toEqual([second]);
  }
});

it("a manually offered keypad works on a painted grid even without End, and cannot announce a match", () => {
  const design = fresh();
  for (let i = 0; i < 3; i++) design.start.set("fill|g1/f:" + i + ",0", { look: { paint: "#cccccc" } });
  design.play = { answers: { Write: { choices: "21" } } };
  const doc = new DesignDocument(readDesign(writeDesign(design)));
  const game = new Game(doc, propose(doc));
  game.tellWhenSolved(true);
  expect(game.result).toBeNull();
  game.nextEmpty();
  game.type("1");
  expect(game.marks.size).toBe(1);
  game.check();
  expect(game.result).toBe("nothing");
});
