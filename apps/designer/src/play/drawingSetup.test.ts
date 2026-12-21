import { expect, it } from "vitest";
import { keyOf, type Answers, type BorderLook, type LineLook, type Mark, type SymbolMark } from "../document/design";
import { paintChoice } from "../document/choices";
import { DesignDocument } from "../document/document";
import { newDesign } from "../document/newDesign";
import { readDesign } from "../document/readFile";
import { writeDesign } from "../document/writeFile";
import { pointOf, sidesOf } from "../geometry/shape";
import { centres, lineOf, samples } from "../testing/kinds";
import { recolour, usesOf } from "../tools/recolour";
import { Game } from "./game";
import { offer, withoutChoice } from "./offers";
import { directionHelp } from "./paths";
import { matches, propose } from "./proposal";

const red = "#c8452f";
const blue = "#2f6fbf";
const custom = "#123456";
const arrow: SymbolMark = { look: { shape: "arrow", ink: blue, size: 0.6 } };
const border = { ink: blue, dash: "solid", width: 0.1 } satisfies BorderLook;
const line: LineLook = { ...border, ends: ["none", "arrow"] };
const cells = ["g1/f:0,0", "g1/f:1,0", "g1/f:2,0"];
const fresh = () => newDesign({ kind: "square", columns: 3, rows: 2 });

it.each(samples())("can enter changed choices all together on $name, with each switch doing its own job", (sample) => {
  const design = sample.document.toDesign();
  const path = lineOf(sample, 2);
  const a = path[0]!, b = path[1]!;
  const side = sidesOf(sample.field.lattice, a)[0]!;
  const fill = keyOf("fill", a);
  const symbol = keyOf("symbol", b);
  const edge = keyOf("border", side);
  design.end.set(fill, { look: { paint: red } });
  design.end.set(symbol, arrow);
  design.end.set(edge, { look: border });
  design.end.set("line|#1", { look: line, runs: [path] });
  const answers: Answers = {
    Shade: { choices: [{ paint: blue }] },
    Place: { choices: [{ ...arrow, turn: 180 }] },
    Trace: { choices: [{ ...border, ink: red }], anyLook: false },
    Connect: { choices: [{ ...line, ink: red }] },
  };
  design.play = { answers };
  const make = () => {
    const doc = new DesignDocument(design);
    Object.assign(doc.fields.get(sample.field.id)!, sample.field);
    return new Game(doc, propose(doc));
  };
  const strict = make();
  expect(strict.proposal.ready).toBe(false);
  expect([...strict.proposal.missing.values()].flat().sort()).toEqual([...design.end.keys()].sort());
  answers.Shade!.anyLook = answers.Place!.ignoreDirection = answers.Trace!.anyLook = answers.Connect!.anyLook = true;
  const game = make();
  expect(game.proposal.ready).toBe(true);
  const [start, end] = centres(sample, path);
  game.drag(sample.field, start!, false, false)!.finish();
  game.use("Place");
  game.drag(sample.field, end!, false, false)!.finish();
  game.use("Trace");
  const [from, to] = sample.field.lattice.ends(side);
  const stroke = game.drag(sample.field, pointOf(sample.field.lattice, from), false, false)!;
  stroke.move(pointOf(sample.field.lattice, to));
  stroke.finish();
  expect(matches(game.proposal, game.marks)).toBe(false);
  game.use("Connect");
  const join = game.drag(sample.field, end!, false, false)!;
  join.move(start!);
  join.finish();
  expect(matches(game.proposal, game.marks)).toBe(true);
  expect(game.proposal.extraDrawings(game.marks).size).toBe(0);
  expect(game.proposal.extraPaths(game.marks)).toEqual([]);
  const extra = new Map(game.marks);
  extra.set(keyOf("fill", b), { look: { paint: blue } });
  expect(matches(game.proposal, extra)).toBe(false);
  for (const [kind, key] of [["Shade", fill], ["Place", symbol], ["Trace", edge], ["Connect", "line|#1"]] as const) {
    design.play.answers = { ...answers, [kind]: { anyLook: false } };
    const exact = make();
    expect(exact.proposal.ready).toBe(true);
    expect(matches(exact.proposal, game.marks)).toBe(false);
    expect([...exact.proposal.extraDrawings(game.marks)]).toEqual(kind === "Shade" || kind === "Place" ? [key] : []);
    expect(exact.proposal.extraPaths(game.marks)).toHaveLength(kind === "Trace" ? 2 : kind === "Connect" ? 1 : 0);
    expect(matches(exact.proposal, design.end)).toBe(true);
    const missing = new Map(design.end);
    missing.delete(key);
    expect(matches(game.proposal, missing)).toBe(false);
  }
});

function connect(look: LineLook, options: Answers["Connect"], runs = [cells]) {
  const design = fresh();
  design.end.set("line|#1", { look, runs });
  design.play = { answers: { Connect: options! } };
  const doc = new DesignDocument(readDesign(writeDesign(design)));
  return new Game(doc, propose(doc));
}

function drag(game: Game, ...indices: number[]) {
  const field = game.sheet.fields.list[0]!;
  const points = indices.map((i) => pointOf(field.lattice, cells[i]!));
  const stroke = game.drag(field, points[0]!, false, false)!;
  for (const point of points.slice(1)) stroke.move(point);
  stroke.finish();
}

it.each(["arrow", "bulb"] as const)("reads a directed path from its %s even with the ends swapped", (marker) => {
  for (const perLine of [true, false]) {
    const look: LineLook = { ...line, ends: [marker, "none"] };
    const opposite: LineLook = { ...look, ends: ["none", marker] };
    const game = connect(look, { choices: [opposite], directed: true, perLine });
    expect(game.proposal.ready).toBe(true);
    expect(directionHelp(game.proposal.pens[0]!, 1)).toContain("towards the " + marker);
    drag(game, 0, 1, 2);
    expect(matches(game.proposal, game.marks)).toBe(false);
    expect(game.proposal.extraPaths(game.marks)).toHaveLength(perLine ? 1 : 2);
    game.history("undo");
    drag(game, 2, 1, 0);
    expect(matches(game.proposal, game.marks)).toBe(true);
    expect(game.proposal.extraPaths(game.marks)).toEqual([]);
    drag(game, 0, 1, 2);
    expect(game.marks.size).toBe(0);
    const loose = connect(look, { perLine });
    drag(loose, 2, 1, 0);
    expect(matches(loose.proposal, loose.marks)).toBe(true);
  }
});

it("changes how drags join as well as how they compare, without silently splitting a branch", () => {
  for (const perLine of [true, false]) {
    const game = connect(perLine ? line : { ...line, apart: true }, { perLine });
    drag(game, 0, 1);
    drag(game, 1, 2);
    expect(game.marks.size).toBe(perLine ? 2 : 1);
    expect(matches(game.proposal, game.marks)).toBe(!perLine);
    expect(game.proposal.extraPaths(game.marks)).toEqual([]);
  }
  const split = connect(line, { perLine: true }, [cells, [cells[1]!, "g1/f:1,1"]]);
  expect(split.proposal.ready).toBe(false);
  expect([...split.proposal.missing.keys()].join()).toContain("branches");
  expect(split.tools).toEqual(["Connect"]);
  const plain: LineLook = { ...line, ends: ["none", "none"] };
  expect(connect(plain, {}).proposal.canDirect).toBe(false);
  expect(connect(line, { choices: [plain], directed: true, anyLook: true }).proposal.ready).toBe(false);
});

it("keeps the original line grouping when adding or removing choices under an override", () => {
  const apart = { ...line, apart: true as const };
  const game = connect(apart, { perLine: false });
  const added = offer(game.proposal, { tool: "line", settings: { ...line, ink: red, through: "cell" } })!;
  expect(added.choices).toEqual([apart, { ...line, ink: red }]);
  const edited = connect(apart, { perLine: false, choices: added.choices });
  expect(withoutChoice(edited.proposal, "Connect", edited.pen!.choices, added.choice)).toEqual([apart]);
});

it("keeps a second directed drag from reversing itself at the beginning of a line", () => {
  const game = connect(line, { directed: true }, [[cells[1]!, cells[0]!], [cells[1]!, cells[2]!]]);
  drag(game, 1, 0);
  drag(game, 1, 2);
  expect(matches(game.proposal, game.marks)).toBe(true);
});

it("recognises the same rounded tile in the answer, a given and the clue picker", () => {
  const design = fresh();
  const paint = { split: [blue, red] as [typeof blue, typeof red] };
  design.start.set(keyOf("fill", cells[0]!), { look: { paint } });
  design.end.set(keyOf("fill", cells[1]!), { look: { paint } });
  design.play = { answers: { Shade: { choices: [{ paint: red }, { paint, facing: 30 }] } } };
  const doc = new DesignDocument(readDesign(writeDesign(design)));
  const game = new Game(doc, propose(doc));
  expect(game.proposal.ready).toBe(true);
  expect(game.brush!.given.has(cells[0]!)).toBe(true);
  const field = game.sheet.fields.list[0]!;
  expect(game.drag(field, [0.5, 0.5], false, false)).toBeNull();
  expect(game.choice).toBe(2);
  game.drag(field, [1.5, 0.5], false, false)!.finish();
  expect(matches(game.proposal, game.marks)).toBe(true);
});

it("saves all six tools without a drawing, recolours their choices together and undoes it", () => {
  const design = fresh();
  design.play = { answers: {
    Write: { name: "Number", choices: "07" },
    Shade: { choices: [{ paint: custom }, { paint: blue }, { paint: { split: [custom, blue] }, facing: 45 }] },
    Place: { choices: [{ look: { ...arrow.look, ink: custom }, turn: 90 }] },
    Trace: { choices: [{ ...border, ink: custom }], anyLook: false },
    Connect: { choices: [{ ...line, ink: custom }], directed: true, perLine: false },
    Divide: { added: true },
  } };
  const file = writeDesign(new DesignDocument(design).toDesign());
  expect(JSON.parse(file).version).toBe(9);
  const doc = new DesignDocument(readDesign(file));
  expect(doc.play).toEqual(design.play);
  expect(doc.colours).toContain(custom);
  expect(writeDesign(doc.toDesign())).toBe(file);
  const game = new Game(doc, propose(doc));
  expect(game.tools).toEqual(["Write", "Shade", "Place", "Trace", "Connect", "Divide"]);
  expect(matches(game.proposal, new Map<string, Mark>())).toBe(false);
  expect(usesOf(doc, custom)).toEqual({ marks: 0, papers: 0, choices: 5 });
  doc.edit((draft) => recolour(doc, draft, custom, blue));
  expect(doc.play.answers?.Shade?.choices).toEqual([{ paint: blue }]);
  expect(writeDesign(doc.toDesign())).not.toContain(custom);
  doc.undo();
  expect(writeDesign(doc.toDesign())).toBe(file);
  expect(paintChoice({ paint: { split: [red, blue] } }, 225)).toEqual({ paint: { split: [blue, red] }, facing: 45 });
});
