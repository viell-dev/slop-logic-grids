import { expect, it } from "vitest";
import { writeBorder } from "../document/cuts";
import { keyOf, type Mark } from "../document/design";
import { DesignDocument } from "../document/document";
import { setFill, writePaint } from "../document/fills";
import { writeWithout } from "../document/lines";
import { newDesign } from "../document/newDesign";
import { readDesign } from "../document/readFile";
import { openSlot } from "../document/stacks";
import { writeDesign } from "../document/writeFile";
import { halfName, partName } from "../geometry/names";
import { centreOf, sidesOf } from "../geometry/shape";
import { lineOf, samples } from "../testing/kinds";
import { Selecting } from "../tools/select";
import { Game } from "./game";
import { matches, propose } from "./proposal";

const text = (value: string): Mark => ({ text: value, look: { ink: "auto", weight: 400, face: "sans", size: 0.6 } });
const blue = { look: { paint: "#2f6fbf" } } as const;
const stroke = { ink: "auto", width: 0.08, dash: "solid" } as const;
const a = "text|g1/f:0,0";
const b = "text|g1/f:1,0";
const c = "text|g1/f:2,0";
const row = () => newDesign({ kind: "square", columns: 3, rows: 1 });

function checkStep(doc: DesignDocument, before: ReturnType<DesignDocument["toDesign"]>) {
  const after = doc.toDesign();
  expect(new Set(readDesign(writeDesign(after)).play?.leftOut)).toEqual(new Set(after.play?.leftOut));
  doc.undo();
  expect(doc.toDesign()).toEqual(before);
  doc.redo();
  expect(doc.toDesign()).toEqual(after);
}

it.each(samples().filter(({ field, name }) => !field.clues && name !== "two stacked layers"))("leaves every surviving piece of a line, fill and border out on $name", (sample) => {
  const design = sample.document.toDesign();
  const { lattice } = sample.field;
  const path = lineOf(sample, 4);
  const cell = path[0]!;
  const side = sidesOf(lattice, cell)[0]!;
  design.end.set("line|#1", { runs: [path], look: { ...stroke, ends: ["none", "none"] } });
  design.end.set(keyOf("fill", cell), blue);
  design.end.set(keyOf("border", side), { look: stroke });
  design.play = { leftOut: [...design.end.keys()] };
  design.end.set(keyOf("text", path[1]!), text("4"));
  const doc = new DesignDocument(design);
  doc.edit((draft) => {
    writeWithout(draft, "end", "line|#1", path[1]!, path[2]!, () => doc.nextNumber());
    const erase = (i: number) => writePaint(draft, "end", lattice, setFill((key) => draft.get("end", key), lattice, partName(cell, i, i), undefined));
    erase(0);
    erase(2);
    writeBorder(doc, draft, "end", lattice, halfName(side, 0), undefined);
  }, "end");
  expect(doc.play.leftOut?.map((key) => key.split("|")[0]).sort()).toEqual(["border", "fill", "fill", "line", "line"]);
  expect(propose(doc).total).toBe(1);
  expect(propose(doc).answer.get(path[1]!)).toBe("4");
  checkStep(doc, design);
});

it.each(samples().filter(({ field }) => field.clues && field.block!.depth >= 3))("moves the choice with a clue pushed out from Start on $name", ({ document, field }) => {
  const design = document.toDesign();
  const line = field.clues!.lines[0]!;
  const key = (at: number) => keyOf("text", field.lattice.cell(line, at));
  const same = text("7");
  design.end.set(key(0), same);
  design.end.set(key(1), same);
  design.play = { leftOut: [key(0)] };
  const doc = new DesignDocument(design);
  doc.edit((draft) => {
    openSlot(doc, draft, doc.fields.get(field.id)!, { line, at: 0 });
    draft.set("start", key(0), text("3"));
  }, "start");
  expect(doc.play.leftOut).toEqual([key(1)]);
  expect(doc.marks("end").has(key(2))).toBe(true);
  expect(propose(doc).total).toBe(1);
  checkStep(doc, design);
});

it.each(samples())("leaves all six kinds out before suggesting tools on $name", (sample) => {
  const design = sample.document.toDesign();
  const { field } = sample;
  const path = lineOf(sample, 2);
  const first = path[0]!;
  design.end.set(keyOf("text", first), text("★0abc"));
  design.end.set(keyOf("fill", first), blue);
  design.end.set(keyOf("symbol", first), { look: { shape: "dot", size: 0.4, ink: "auto" } });
  design.end.set(keyOf("border", sidesOf(field.lattice, first)[0]!), { look: stroke });
  design.end.set("line|#1", { runs: [path], look: { ...stroke, ends: ["none", "none"] } });
  design.end.set("area|#2", { cells: [first], look: { ink: "auto", width: 0.1, outline: "sides" } });
  design.play = { leftOut: [...design.end.keys()] };
  const expected = keyOf("text", path[1]!);
  design.end.set(expected, text("4"));
  const doc = new DesignDocument(design);
  Object.assign(doc.fields.get(field.id)!, field);
  const game = new Game(doc, propose(doc));
  expect(game.tools).toEqual(["Write"]);
  expect(game.proposal.write?.choices).toEqual([..."123456789"]);
  expect(game.proposal.write?.long).toBe(false);
  expect(game.proposal.total).toBe(1);
  expect(game.proposal.missing.size).toBe(0);
  expect(game.proposal.questions.size).toBe(0);
  game.drag(field, centreOf(field.lattice, path[1]!), false, false)!.finish();
  game.type("4");
  expect(matches(game.proposal, game.marks)).toBe(true);
  game.drag(field, centreOf(field.lattice, first), false, false)!.finish();
  game.type("1");
  expect(matches(game.proposal, game.marks)).toBe(false);
  expect(doc.marks("end").size).toBe(7);
});

it("keeps a custom tool without a saved answer when the last mark is left out", () => {
  const design = row();
  design.end.set(a, text("A"));
  design.play = { leftOut: [a], answers: { Write: { choices: "12" } } };
  const doc = new DesignDocument(readDesign(writeDesign(design)));
  const proposal = propose(doc);
  expect(proposal.total).toBe(0);
  expect(proposal.write?.choices).toEqual(["1", "2"]);
  expect(proposal.ready).toBe(false);
  expect(matches(proposal, new Map())).toBe(false);
});

it("does not give away the first occurrence of a digit, letter or special key", () => {
  const design = row();
  design.end.set(a, text("7★Z"));
  design.end.set(b, text("A0"));
  design.end.set(c, text("é"));
  const make = () => propose(new DesignDocument(design)).write!.choices;
  const keys = [..."0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZé★"];
  expect(make()).toEqual(keys);
  design.end = new Map([...design.end].reverse());
  expect(make()).toEqual(keys);
  design.play = { leftOut: [b] };
  expect(make()).toEqual(keys.slice(1));
});

it("deleting an omitted mark forgets that decision in the same step, even on a reused key", () => {
  const design = row();
  design.end.set(a, text("7"));
  design.play = { leftOut: [a] };
  const doc = new DesignDocument(design);
  const draft = doc.begin("end");
  draft.set("end", a, undefined);
  expect(doc.asOfLastStep()).toEqual(design);
  draft.commit();
  expect(doc.toDesign().play).toBeUndefined();
  doc.undo();
  expect(doc.toDesign()).toEqual(design);
  doc.redo();
  doc.edit((edit) => edit.set("end", a, text("2")), "end");
  expect(propose(doc).ready).toBe(true);
  expect(JSON.parse(writeDesign(doc.toDesign())).version).toBe(6);
});

it("moves the omission with its mark when a selection shifts into its old place", () => {
  const design = row();
  design.end.set(a, text("7"));
  design.end.set(b, text("8"));
  design.play = { leftOut: [b], greyAfter: 3 };
  const doc = new DesignDocument(design);
  const select = new Selecting(doc, "end");
  select.take([a, b]);
  expect(select.nudge([1, 0], false)).toBe(true);
  expect(doc.play).toEqual({ leftOut: [c], greyAfter: 3 });
  expect(propose(doc).answer).toEqual(new Map([["g1/f:1,0", "7"]]));
  doc.undo();
  expect(doc.toDesign()).toEqual(design);
  select.take([b]);
  expect(select.duplicate()).toBe(true);
  expect(doc.play).toEqual(design.play);
  expect(propose(doc).total).toBe(2);
});
