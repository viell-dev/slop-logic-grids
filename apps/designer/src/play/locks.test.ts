import { expect, it } from "vitest";
import { keyOf, type Design, type Lock, type Mark, type Play } from "../document/design";
import { DesignDocument } from "../document/document";
import { newDesign } from "../document/newDesign";
import { readDesign } from "../document/readFile";
import { writeDesign } from "../document/writeFile";
import { partName, spokeName } from "../geometry/names";
import { centreOf, sidesOf } from "../geometry/shape";
import { brushRows } from "../help/answerRows";
import { pathRows } from "../help/pathRows";
import { lineOf, samples } from "../testing/kinds";
import { recolour, usesOf } from "../tools/recolour";
import { Game } from "./game";
import { puzzleKey } from "./progress";
import { matches, propose } from "./proposal";

const digit = { ink: "auto", weight: 400, size: 0.6, face: "sans" } as const;
const blue = { paint: "#2f6fbf" } as const;
const red = { paint: "#c8452f" } as const;
const dot = { shape: "dot", ink: "auto", size: 0.3 } as const;
const line = { ink: "#22335c", width: 0.08, dash: "solid", ends: ["none", "none"] } as const;
const border = { ink: "#2f6fbf", width: 0.07, dash: "solid" } as const;
const one = "g1/f:0,0";
const two = "g1/f:1,0";
const three = "g1/f:2,0";
const row = () => newDesign({ kind: "square", columns: 3, rows: 1 });
function gameOf(design: Design, play: Play) {
  const file = writeDesign({ ...design, play });
  const doc = new DesignDocument(readDesign(file));
  expect(writeDesign(doc.toDesign())).toBe(file);
  return new Game(doc, propose(doc));
}

it.each(samples())("uses the same printed looks for all the tools on $name", (sample) => {
  const design = sample.document.toDesign();
  const { field } = sample;
  const [a, b] = lineOf(sample, 2) as [string, string];
  const side = sidesOf(field.lattice, a)[0]!;
  design.start.set(keyOf("text", a), { look: digit, text: "1" });
  design.start.set(keyOf("fill", a), { look: blue });
  design.start.set(keyOf("symbol", a), { look: dot });
  design.start.set(keyOf("border", side), { look: border });
  design.start.set("line|#1", { look: { ...line, ends: ["none", "none"] }, runs: [[a, b]] });
  const make = (role: "given" | "scenery") => {
    const grids = [field.id];
    const doc = new DesignDocument({ ...design, play: { answers: {
      Write: { grids, choices: "12", locks: [{ role, look: digit }] },
      Shade: { grids, choices: [blue], locks: [{ role, look: blue }] },
      Place: { grids, choices: [{ look: dot }], locks: [{ role, look: dot }] },
      Trace: { grids, choices: [border], locks: [{ role, look: border }] },
      Connect: { grids, choices: [{ ...line, ends: ["none", "none"] }], locks: [{ role, look: { ...line, ends: ["none", "none"] } }] },
    } } });
    Object.assign(doc.fields.get(field.id)!, field);
    return new Game(doc, propose(doc));
  };
  const given = make("given");
  const free = make("scenery");
  expect(given.proposal.write!.given.get(a)).toBe("1");
  expect(free.proposal.write!.given.has(a)).toBe(false);
  for (const tool of [...given.proposal.brushes, ...given.proposal.pens]) expect(tool.given.size).toBeGreaterThan(0);
  for (const tool of [...free.proposal.brushes, ...free.proposal.pens]) expect(tool.given.size).toBe(0);
  const point = centreOf(field.lattice, a);
  for (const game of [given, free]) {
    game.use("Place");
    // A printed dot can act as a pipette instead of starting a stroke.
    game.drag(field, point, false, false)?.finish();
    game.use("Connect");
    const drag = game.drag(field, point, false, false)!;
    drag.move(centreOf(field.lattice, b));
    drag.finish();
  }
  expect(given.marks.size).toBe(0);
  expect(free.marks.size).toBe(2);
});

it.each(samples())("keeps answers and lines out of skipped cells on $name", (sample) => {
  const design = sample.document.toDesign();
  const { field } = sample;
  const path = lineOf(sample, 2);
  const a = path[0]!;
  design.start.set(keyOf("fill", a), { look: red });
  design.end.set(keyOf("text", a), { text: "5", look: digit });
  design.end.set(keyOf("fill", a), { look: blue });
  design.end.set(keyOf("symbol", a), { look: dot });
  design.end.set("line|#1", { look: { ...line, ends: ["none", "none"] }, runs: [path] });
  const stop = { locks: [{ role: "skip", look: red }] } satisfies { locks: Lock[] };
  const doc = new DesignDocument({ ...design, play: { answers: { Write: stop, Shade: stop, Place: stop, Connect: stop } } });
  Object.assign(doc.fields.get(field.id)!, field);
  const game = new Game(doc, propose(doc));
  expect(game.proposal.ready).toBe(false);
  expect([...game.proposal.missing.values()].flat().sort()).toEqual([...design.end.keys()].sort());
  for (const tool of game.tools) {
    game.use(tool);
    const drag = game.drag(field, centreOf(field.lattice, a), false, false);
    if (tool === "Connect") drag!.move(centreOf(field.lattice, path[1]!));
    drag?.finish();
    if (tool === "Write") game.type("5");
    expect(game.marks.size).toBe(0);
  }
});

it("keeps mixed suggestions visible and changes all texts of one look together", () => {
  const design = row();
  design.start.set(keyOf("text", one), { look: digit, text: "1" });
  design.start.set(keyOf("text", two), { look: digit, text: "A" });
  design.end.set(keyOf("text", one), { look: digit, text: "2" });
  const auto = gameOf(design, { answers: { Write: { choices: "12" } } });
  expect([...auto.proposal.groups.get("Write")!.values()]).toMatchObject([{
    fixed: [keyOf("text", one)], free: [keyOf("text", two)],
  }]);
  expect(auto.proposal.ready).toBe(false);
  const free = gameOf(design, { answers: { Write: { choices: "12", locks: [{ look: digit, role: "scenery" }] } } });
  expect(free.proposal.ready).toBe(true);
  expect(free.proposal.write!.given.size).toBe(0);
  free.nextEmpty();
  free.type("2");
  expect(matches(free.proposal, free.marks)).toBe(true);
  const fixed = gameOf(design, { answers: { Write: { choices: "12", locks: [{ look: digit, role: "given" }] } } });
  expect(fixed.proposal.write!.given.get(two)).toBe("A");
  expect(puzzleKey(fixed.sheet, fixed.proposal)).not.toBe(puzzleKey(free.sheet, free.proposal));
});

it("applies a fill rule to a coloured text backing, independently of whether that text is a given", () => {
  const design = row();
  const look = { ...digit, backing: "place", backingPaint: red.paint } as const;
  design.start.set(keyOf("text", one), { look, text: "1" });
  design.end.set(keyOf("text", two), { look: digit, text: "2" });
  const game = gameOf(design, { answers: { Write: { locks: [{ look, role: "scenery" }, { look: red, role: "skip" }] } } });
  expect(game.proposal.write!.skip).toEqual(new Set([one]));
  expect(game.proposal.write!.given.size).toBe(0);
  expect(game.proposal.ready).toBe(true);
});

it("can open a suggested stop and still checks the extra answer there", () => {
  const design = row();
  design.start.set(keyOf("fill", one), { look: red });
  for (const cell of [two, three]) design.end.set(keyOf("text", cell), { look: digit, text: "2" });
  expect(propose(new DesignDocument(design)).write!.skip.has(one)).toBe(true);
  const game = gameOf(design, { answers: { Write: { locks: [{ look: red, role: "open" }] } } });
  expect(game.proposal.write!.skip.size).toBe(0);
  const extra = new Map(design.end);
  extra.set(keyOf("text", one), { look: digit, text: "2" });
  expect(matches(game.proposal, design.end)).toBe(true);
  expect(matches(game.proposal, extra)).toBe(false);
});

it("lets the author print a seam or ask the solver to draw over a printed one", () => {
  const design = row();
  const side = sidesOf(new DesignDocument(design).fields.list[0]!.lattice, one)[1]!;
  const key = keyOf("border", side);
  design.start.set(key, { look: border });
  const area = (cells: string[]): Mark => ({ look: { ink: "auto", width: 0.1, outline: "sides" }, cells });
  design.end.set("area|#1", area([one, two, three]));
  const fixed = gameOf(design, { answers: { Divide: { locks: [{ role: "given", look: border }] } } });
  expect(fixed.proposal.division!.count).toBe(2);
  expect(matches(fixed.proposal, new Map())).toBe(true);
  design.end.set("area|#1", area([one]));
  design.end.set("area|#2", area([two, three]));
  const free = gameOf(design, { answers: { Divide: { locks: [{ role: "scenery", look: border }] } } });
  expect(matches(free.proposal, new Map())).toBe(false);
  const stroke = free.drag(free.sheet.fields.list[0]!, [1, 0], false, false)!;
  stroke.move([1, 1]);
  stroke.finish();
  expect(matches(free.proposal, free.marks, free.sheet.walls)).toBe(true);
});

it("recolours locks with Start, restores conflicting decisions to Auto and undoes both", () => {
  const design = row();
  design.start.set(keyOf("fill", one), { look: red });
  design.start.set(keyOf("fill", two), { look: blue });
  design.play = { answers: {
    Write: { locks: [{ look: red, role: "skip" }, { look: blue, role: "open" }] },
    Shade: { locks: [{ look: red, role: "given" }] },
  } };
  const doc = new DesignDocument(design);
  expect(usesOf(doc, red.paint).choices).toBe(2);
  const original = writeDesign(design);
  doc.edit((draft) => recolour(doc, draft, red.paint, blue.paint), null);
  const saved = readDesign(writeDesign(doc.toDesign()));
  expect(saved.play?.answers).toEqual({ Shade: { locks: [{ look: blue, role: "given" }] } });
  doc.undo();
  expect(writeDesign(doc.toDesign())).toBe(original);
});

it("rejects unknown roles, double decisions and locks of the wrong kind", () => {
  const design = row();
  design.play = { answers: { Write: { locks: [{ look: digit, role: "given" }] } } };
  const data = JSON.parse(writeDesign(design));
  expect(data.version).toBe(11);
  const list = data.play.answers.Write.locks;
  const look = list[0].look;
  list.push({ role: "scenery", look });
  expect(() => readDesign(JSON.stringify(data))).toThrow(/two settings/);
  list.pop();
  list[0].role = "wrong";
  expect(() => readDesign(JSON.stringify(data))).toThrow(/Role in Start/);
  list[0].role = "skip";
  expect(() => readDesign(JSON.stringify(data))).toThrow(/look "l1"/);
});

it("keeps the puzzle's blocked places off the separate sheets used for the picture help", () => {
  const design = row();
  for (const from of [0, 4]) design.start.set(keyOf("border", spokeName(one, from)), { look: border });
  design.start.set(keyOf("fill", partName(one, 0, 3)), { look: red });
  design.start.set(keyOf("fill", two), { look: blue });
  const game = gameOf(design, { answers: {
    Shade: { on: ["cell", "piece"], choices: [red] },
    Connect: { choices: [{ ...line, ends: ["none", "none"] }], locks: [{ role: "skip", look: blue }] },
  } });
  expect(game.brush!.partial?.has(one)).toBe(true);
  expect(brushRows(game.brush!)[0]!.marks.size).toBe(2);
  game.use("Connect");
  expect(pathRows(game.pen!, 1)[0]!.marks.size).toBe(1);
});

it.each([true, false])("prevents painting through a given between whole cells and pieces (whole given %s)", (whole) => {
  const design = row();
  for (const from of [0, 4]) design.start.set(keyOf("border", spokeName(one, from)), { look: border });
  const piece = partName(one, 0, 3);
  design.start.set(keyOf("fill", whole ? one : piece), { look: red });
  const key = keyOf("fill", whole ? piece : one);
  design.end.set(key, { look: blue });
  const game = gameOf(design, { answers: { Shade: { on: ["cell", "piece"], locks: [{ role: "given", look: red }] } } });
  expect([...game.proposal.missing.values()]).toEqual([[key]]);
  game.aimAt(whole ? "piece" : "cell");
  const field = game.sheet.fields.list[0]!;
  game.drag(field, [0.8, 0.2], false, false)?.finish();
  expect(game.marks.size).toBe(0);
  if (!whole) {
    game.aimAt("piece");
    game.drag(field, [0.2, 0.8], false, false)!.finish();
    expect(game.marks.size).toBe(1);
  }
});
