import { expect, it } from "vitest";
import { ANSWERS, keyOf, type Answers, type Design, type SymbolMark } from "../document/design";
import { DesignDocument } from "../document/document";
import { newDesign, newGrid } from "../document/newDesign";
import { readDesign } from "../document/readFile";
import { reshape } from "../document/reshape";
import { writeDesign } from "../document/writeFile";
import { gridOf, partName, spokeName, type Point } from "../geometry/names";
import { centreOf, pointOf, sidesOf } from "../geometry/shape";
import { brushRows } from "../help/answerRows";
import { lineOf, samples } from "../testing/kinds";
import { Game } from "./game";
import { puzzleKey } from "./progress";
import { matches, propose } from "./proposal";
import { gridNames, whereFor } from "./where";

const dot: SymbolMark = { look: { shape: "dot", ink: "auto", size: 0.3 } };
const border = { look: { ink: "#2f6fbf", dash: "solid", width: 0.1 } } as const;
const blue = { look: { paint: "#2f6fbf" } } as const;
const digit = { text: "4", look: { ink: "auto", size: 0.6, weight: 400, face: "sans" } } as const;
const size = { kind: "square", columns: 3, rows: 2 } as const;
const a = "g1/f:0,0";
const b = "g1/f:1,0";
const play = (design: Design) => {
  const doc = new DesignDocument(readDesign(writeDesign(design)));
  return new Game(doc, propose(doc));
};

it.each(samples())("uses the chosen grids for all six tools, including the keyboard, on $name", (sample) => {
  const design = sample.document.toDesign();
  const { field } = sample;
  design.grids.set("other", { ...newGrid(size), at: [12, 0] });
  const point = centreOf(field.lattice, sample.start);
  const end = design.end;
  const path = lineOf(sample, 2);
  end.set(keyOf("text", path[0]!), digit);
  end.set(keyOf("fill", path[0]!), blue);
  end.set(keyOf("symbol", path[1]!), dot);
  end.set(keyOf("border", sidesOf(field.lattice, path[0]!)[0]!), border);
  end.set("line|#1", { look: { ...border.look, ends: ["none", "none"] }, runs: [path] });
  // A full area keeps its internal border available to Trace.
  end.set("area|#2", { look: { ink: "auto", width: 0.1, outline: "sides" }, cells: [...field.cells] });
  const make = (grids: string[]) => {
    design.play = { answers: Object.fromEntries(ANSWERS.map((name) => [name, { grids }])) };
    const doc = new DesignDocument(design);
    Object.assign(doc.fields.get(field.id)!, field);
    return new Game(doc, propose(doc));
  };
  const away = make(["other"]);
  expect(away.tools).toEqual(ANSWERS);
  expect([...away.proposal.missing.values()].flat().sort()).toEqual([...end.keys()].sort());
  expect(away.proposal.ready).toBe(false);
  for (const kind of ANSWERS) {
    expect(whereFor(away.proposal, kind).grids).toEqual(["other"]);
    away.use(kind);
    expect(away.drag(field, point, false, false)).toBeNull();
  }
  away.use("Write");
  away.nextEmpty();
  expect(away.cursor).toMatch(/^other\//);
  const here = make([field.id]);
  expect(here.proposal.ready).toBe(true);
  for (const kind of ANSWERS) expect(whereFor(here.proposal, kind).grids).toEqual([field.id]);
  here.use("Place");
  const stop = centreOf(field.lattice, path[1]!);
  here.drag(field, stop, false, false)!.finish();
  expect(here.marks.get(keyOf("symbol", path[1]!))).toEqual(dot);
});

it.each(samples())("keeps the offered symbols when a kind of place is switched off on $name", (sample) => {
  const { field, start } = sample;
  const design = sample.document.toDesign();
  const side = sidesOf(field.lattice, start)[0]!;
  const key = keyOf("symbol", side);
  design.end.set(key, dot);
  const make = (settings: Answers) => {
    const doc = new DesignDocument({ ...design, play: { answers: settings } });
    Object.assign(doc.fields.get(field.id)!, field);
    return new Game(doc, propose(doc));
  };
  const game = make({ Place: { on: ["cell"] } });
  expect([...game.proposal.missing.values()]).toEqual([[key]]);
  expect(game.brush!.choices).toEqual([dot]);
  expect(game.proposal.ready).toBe(false);
  const both = make({ Place: { on: ["cell", "side"] } });
  expect(both.proposal.ready).toBe(true);
  both.aimAt("side");
  both.drag(field, pointOf(field.lattice, side), false, false)!.finish();
  expect(matches(both.proposal, both.marks)).toBe(true);
  both.aimAt("corner");
  expect(both.aim).toBeUndefined();
});

it.each(samples().filter(({ field }) => field.block))("respects the grid's rim from inside $name", ({ document, field }) => {
  const design = document.toDesign();
  const { lattice, owner } = field;
  const side = [...field.cells].flatMap((cell) => sidesOf(lattice, cell)).find((place) => gridOf(place) === owner!.id)!;
  const [a, b] = lattice.ends(side).map((corner) => pointOf(lattice, corner));
  design.end.set(keyOf("symbol", side), dot);
  design.end.set(keyOf("border", side), border);
  for (const grids of [[field.id], [field.id, owner!.id]]) {
    design.play = { answers: { Place: { grids }, Trace: { grids } } };
    const doc = new DesignDocument(design);
    const game = new Game(doc, propose(doc));
    game.use("Place");
    game.drag(field, pointOf(lattice, side), false, false)?.finish();
    game.use("Trace");
    const stroke = game.drag(field, a!, false, false)!;
    stroke.move(b!);
    stroke.finish();
    expect(game.marks.size).toBe(grids.length === 1 ? 0 : 2);
    expect(game.proposal.ready).toBe(grids.length === 2);
  }
});

it("distinguishes a symbol on a whole cell from a symbol on its piece and remembers the solver's aim", () => {
  const design = newDesign(size);
  const piece = partName(a, 0, 3);
  for (const from of [0, 4]) design.start.set(keyOf("border", spokeName(a, from)), border);
  design.end.set(keyOf("symbol", a), dot);
  design.end.set(keyOf("symbol", piece), dot);
  design.play = { answers: { Place: { on: ["cell", "piece"] }, Shade: { choices: [{ paint: "auto" }], on: ["piece"] } } };
  const game = play(design);
  const field = game.sheet.fields.list[0]!;
  game.use("Place");
  game.drag(field, [0.8, 0.2], false, false)!.finish();
  expect([...game.marks.keys()]).toEqual([keyOf("symbol", piece)]);
  game.aimAt("cell");
  game.drag(field, [0.8, 0.2], false, false)!.finish();
  expect(matches(game.proposal, game.marks)).toBe(true);
  const resumed = new Game(game.sheet, game.proposal, game.progress());
  expect(resumed.aim).toBe("cell");
  resumed.use("Shade");
  expect(resumed.aim).toBeUndefined();
  expect(resumed.drag(field, [1.5, 0.5], false, false)).toBeNull();
  expect(brushRows(resumed.brush!)[0]!.marks.size).toBeGreaterThan(0);
  resumed.drag(field, [0.8, 0.2], false, false)!.finish();
  expect(resumed.marks.has(keyOf("fill", piece))).toBe(true);
  expect(matches(game.proposal, resumed.marks)).toBe(false);
});

it.each(["Trace", "Divide"] as const)("can turn off cuts without losing half sides for %s", (kind) => {
  const design = newDesign(size);
  if (kind === "Divide") {
    const field = new DesignDocument(design).fields.list[0]!;
    design.end.set("area|#1", { look: { ink: "auto", width: 0.1, outline: "sides" }, cells: [...field.cells] });
  }
  const key = keyOf("border", spokeName(a, 0));
  design.end.set(key, border);
  design.play = { answers: { [kind]: { on: ["side"] } } };
  const game = play(design);
  expect([...game.proposal.missing.values()]).toEqual([[key]]);
  const move = (from: Point, to: Point) => {
    const action = game.drag(game.sheet.fields.list[0]!, from, false, true)!;
    action.move(to, true);
    action.finish();
  };
  const marks = kind === "Divide" ? game.sheet.walls : game.marks;
  move([0, 0], [0.5, 0.5]);
  expect(marks.size).toBe(0);
  move([1, 0], [1, 0.5]);
  expect(marks.size).toBe(1);
  delete design.play;
  const allowed = play(design);
  expect(allowed.proposal.ready).toBe(true);
  expect(puzzleKey(game.sheet, game.proposal)).not.toBe(puzzleKey(allowed.sheet, allowed.proposal));
});

it("keeps restrictions through a file and removes obsolete grid ids in the same undo step", () => {
  const design = newDesign(size);
  design.grids.set("other", { ...newGrid(size), at: [5, 0] });
  design.end.set(keyOf("text", b), digit);
  design.play = { answers: {
    Write: { grids: ["g1", "other"], choices: "34" },
    Connect: { grids: ["other"], name: "Join", perLine: true },
    Shade: { grids: ["other"] },
  } };
  const file = writeDesign(design);
  expect(JSON.parse(file).version).toBe(10);
  const doc = new DesignDocument(readDesign(file));
  expect(writeDesign(doc.toDesign())).toBe(file);
  expect(gridNames(doc.grids).get("other")).toBe("Main grid (2)");
  doc.edit((draft) => reshape(doc, draft, [["other", undefined]]), null);
  expect(doc.play.answers).toEqual({ Write: { grids: ["g1"], choices: "34" }, Connect: { name: "Join", perLine: true } });
  expect(readDesign(writeDesign(doc.toDesign())).play).toEqual(doc.play);
  doc.undo();
  expect(writeDesign(doc.toDesign())).toBe(file);
  doc.redo();
  doc.edit((draft) => reshape(doc, draft, [["other", newGrid(size)]]), null);
  expect(doc.play.answers?.Connect?.grids).toBeUndefined();
  expect(propose(doc).write!.grids).toEqual(["g1"]);
});
