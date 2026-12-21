import { expect, it } from "vitest";
import { keyOf, type TextMark } from "../document/design";
import { DesignDocument } from "../document/document";
import { newDesign } from "../document/newDesign";
import { readDesign } from "../document/readFile";
import { writeDesign } from "../document/writeFile";
import { centreOf, sidesOf } from "../geometry/shape";
import { answerSelection } from "../sheet/answerSelection";
import { noteShapes } from "../sheet/playingNotes";
import { centres, lineOf, samples } from "../testing/kinds";
import { example } from "../testing/pictures";
import { Game } from "./game";
import { puzzleKey } from "./progress";
import { propose } from "./proposal";

const text = (value: string): TextMark => ({ text: value, look: { face: "sans", weight: 400, ink: "auto", size: 0.6 } });
const play = (doc: DesignDocument) => new Game(doc, propose(doc));
const key = (doc: DesignDocument) => puzzleKey(doc, propose(doc));

it.each(samples())("uses the same selection for every note and answer on $name", (sample) => {
  const { field, document, start } = sample;
  Object.assign(document.fields.get(field.id)!, field);
  document.edit((draft) => draft.set("end", keyOf("text", start), text("0")));
  const game = play(document);
  Object.assign(game.sheet.fields.get(field.id)!, field);
  const cells = lineOf(sample, 2);
  const [a, b] = centres(sample, cells);
  game.drag(field, a!, false, false)!.finish();
  expect(game.mode).toBe("Answer");
  game.type("0", "Corner");
  game.drag(field, b!, false, true)!.finish();
  expect(game.mode).toBe("Corner");
  game.type("0");
  expect(game.sheet.notes.size).toBe(2);
  game.type("0");
  expect(game.sheet.notes.size).toBe(0);
  game.history("undo");
  game.cycle();
  game.type("1");
  game.setMode("Colour");
  game.type("3");
  expect(game.selected).toEqual(cells);
  expect(noteShapes(game)).toHaveLength(6);
  game.cycle();
  game.check();
  expect(game.result).toBe("different");
  game.type("0");
  expect(game.marks.size).toBe(2);
  expect(noteShapes(game)).toHaveLength(2);
  game.clear();
  expect(noteShapes(game)).toHaveLength(6);
  game.setMode("Centre");
  game.drag(field, b!, true, false)!.finish(true);
  expect(noteShapes(game)).toHaveLength(6);
  game.drag(field, b!, true, false)!.finish();
  expect(noteShapes(game)).toHaveLength(5);
  game.hideNotes = true;
  expect(noteShapes(game)).toHaveLength(0);
  game.hideNotes = false;
  game.history("restart");
  expect(game.sheet.notes.size).toBe(0);
  game.history("undo");
  expect(noteShapes(game)).toHaveLength(5);
  game.setMode("Answer");
  game.deselect();
  game.drag(field, a!, false, false)!.finish();
  game.type("0");
  game.check();
  expect(game.result).toBe("match");
  expect(noteShapes(game)).toHaveLength(0);
  game.clear();
  expect(noteShapes(game)).toHaveLength(5);
});

it.each(samples())("Shift adds or subtracts the whole path, even when doubled back on $name", (sample) => {
  const { field, document, start } = sample;
  Object.assign(document.fields.get(field.id)!, field);
  document.edit((draft) => draft.set("end", keyOf("text", start), text("0")));
  const game = play(document);
  Object.assign(game.sheet.fields.get(field.id)!, field);
  const pair = lineOf(sample, 2);
  const [a, b] = centres(sample, pair);
  const retrace = (cancel = false) => {
    const stroke = game.drag(field, a!, false, true)!;
    stroke.move(b!);
    stroke.move(a!);
    stroke.finish(cancel);
  };
  retrace();
  expect(new Set(game.selected)).toEqual(new Set(pair));
  const cursor = game.cursor;
  retrace(true);
  expect(game.cursor).toBe(cursor);
  expect(new Set(game.selected)).toEqual(new Set(pair));
  retrace();
  expect(game.selected).toEqual([]);
  expect(game.cursor).toBeUndefined();
  game.drag(field, a!, false, true)!.finish();
  game.drag(field, b!, false, true)!.finish();
  game.drag(field, a!, false, false)!.finish();
  expect(game.selected).toEqual([]);
  expect(game.sheet.canUndo).toBe(false);
});

it("keeps a separate mode for several cells and lets a single note mode override it", () => {
  const doc = example("nine-boxes-play");
  const game = play(doc);
  game.nextEmpty();
  game.setMultipleMode("Centre");
  expect(game.mode).toBe("Answer");
  game.arrow("ArrowRight", true);
  expect(game.mode).toBe("Centre");
  game.cycle(true);
  expect(game.mode).toBe("Corner");
  game.cycle(true);
  expect(game.mode).toBe("Answer");
  game.cycle(true);
  expect(game.mode).toBe("Centre");
  const again = new Game(doc, propose(doc), game.progress());
  expect(again.mode).toBe("Centre");
  again.arrow("ArrowLeft", false);
  expect(again.mode).toBe("Answer");
  again.setMode("Corner");
  again.arrow("ArrowRight", true);
  expect(again.mode).toBe("Corner");
  again.nextEmpty();
  again.setMode("Answer");
  expect(again.multipleMode).toBe("Centre");
  again.history("restart");
  expect(again.mode).toBe("Answer");
  expect(again.multipleMode).toBe("Corner");
});

it("finds matching givens, answers and visible notes without revealing the solution", () => {
  const game = play(example("nine-boxes-play"));
  const field = game.sheet.fields.list[0]!;
  const at = (col: number) => field.lattice.cellAt([col + 0.5, 0.5])!;
  const click = (col: number) => game.drag(field, [col + 0.5, 0.5], false, false)!.finish();
  click(1);
  game.type("8");
  click(2);
  game.type("8", "Corner");
  game.type("8", "Centre");
  click(3);
  game.type("8", "Centre");
  game.type("1");
  click(0);
  expect(game.cursor).toBe(at(0));
  expect(game.selected).toEqual([]);
  game.type("3");
  expect(game.text(at(0))).toBe("");
  expect(game.matchingCells()).toEqual([]);
  game.guides.helpers.matching = true;
  const given = [...game.proposal.write!.given].filter(([, value]) => value === "8").map(([cell]) => cell);
  expect(game.matchingCells()).toEqual([...given, at(1), at(2)]);
  click(1);
  expect(game.matchingCells()).toEqual([...given, at(1), at(2)]);
  game.hideNotes = true;
  expect(game.matchingCells()).toEqual([...given, at(1)]);
  game.hideNotes = false;
  game.clear();
  expect(game.matchingCells()).toEqual([]);
  game.history("undo");
  expect(game.matchingCells()).toEqual([...given, at(1), at(2)]);
  game.deselect();
  expect(game.matchingCells()).toEqual([]);
  click(0);
  const add = game.drag(field, [0.5, 0.5], false, true)!;
  add.move([2.5, 0.5]);
  add.finish();
  expect(game.selected).toEqual([at(1), at(2)]);
  expect(game.matchingCells()).toEqual([]);
});

it.each(samples())("follows every printed line and its clues on $name", (sample) => {
  const { document, field, start } = sample;
  const game = play(document);
  Object.assign(game.sheet.fields.get(field.id)!, field);
  const axes = field.block ? [field.block.axis] : field.lattice.axes;
  const bands = game.guides.through([start]);
  expect(bands.filter((band) => band.field.id === field.id)).toHaveLength(axes.length);
  for (const axis of axes) {
    const lane = field.lattice.lane(start, axis);
    const grid = field.owner ?? field;
    const cells = [...grid.cells].filter((cell) => grid.lattice.lane(cell, axis) === lane);
    expect(bands.some((band) => band.field.id === grid.id && band.cells.join() === cells.join())).toBe(true);
  }
  game.guides.hover = start;
  expect(answerSelection(game)).toEqual([]);
  game.guides.helpers.pointer = true;
  expect(answerSelection(game)).toHaveLength(1);
});

it("adds just what every selected cell shares, including a box with no common line", () => {
  const { guides } = play(example("nine-boxes-play"));
  const at = (x: number, y: number) => `g1/f:${x},${y}`;
  expect(guides.hasRegions).toBe(true);
  expect(guides.through([at(1, 0), at(2, 0), at(3, 0)]).map((band) => band.cells)).toEqual([
    Array.from({ length: 9 }, (_, i) => at(i, 0)),
  ]);
  expect(guides.through([at(1, 0), at(2, 1)])).toHaveLength(0);
  guides.helpers.regions = true;
  const [box, extra] = guides.through([at(1, 0), at(2, 1)]);
  expect(extra).toBeUndefined();
  expect(new Set(box!.cells)).toEqual(new Set(Array.from({ length: 9 }, (_, i) => at(i % 3, Math.floor(i / 3)))));
  expect(guides.through([at(1, 0), at(5, 1)])).toHaveLength(0);
  expect(guides.through([at(2, 6)])).toHaveLength(3);
  expect(play(example("one-star-per-region")).guides.hasRegions).toBe(true);
});

it.each(samples().filter(({ field }) => !field.block))("only printed borders stop a region on $name", ({ field, document, start }) => {
  const game = play(document);
  Object.assign(game.sheet.fields.get(field.id)!, field);
  const sides = sidesOf(field.lattice, start);
  const wall = { look: { ink: "auto", dash: "solid", width: 0.05 } } as const;
  const sizes = (game: Game) => {
    game.guides.helpers.regions = true;
    return game.guides.through([start]).map((band) => band.cells.length);
  };
  game.sheet.edit((draft) => { for (const side of sides) draft.set("walls", keyOf("border", side), wall); });
  expect(sizes(game)).not.toContain(1);
  document.edit((draft) => { for (const side of sides) draft.set("start", keyOf("border", side), wall); });
  const boxed = play(document);
  Object.assign(boxed.sheet.fields.get(field.id)!, field);
  expect(sizes(boxed)).toContain(1);
});

it("a clicked clue is a note, a nearby side still takes a cross, and a cancelled click does neither", () => {
  const game = play(example("edge-loop"));
  const field = game.sheet.fields.list[0]!;
  const cell = [...field.cells].find((cell) => game.sheet.get("start", keyOf("text", cell)))!;
  const [x, y] = centreOf(field.lattice, cell);
  const click = (offset: number, cancel = false) => game.drag(field, [x + offset, y], true, false)!.finish(cancel);
  click(0, true);
  expect(game.sheet.canUndo).toBe(false);
  click(0);
  expect(game.sheet.crossed.size).toBe(1);
  click(0.39);
  expect(game.sheet.crosses.size).toBe(1);
  click(0);
  expect(game.sheet.crossed.size).toBe(0);
  expect(game.sheet.crosses.size).toBe(1);
});

it("greys out a character from givens and answers only, even when the answer is wrong", () => {
  const game = play(example("nine-boxes-play"));
  game.nextEmpty();
  game.guides.helpers.grey = true;
  expect(game.usedUp().size).toBe(0);
  for (let i = 0; i < 5; i++) game.arrow("ArrowDown", true);
  game.type("1", "Corner");
  expect(game.usedUp().size).toBe(0);
  game.selected = [...game.sheet.fields.list[0]!.cells].filter((cell) => !game.proposal.write!.given.has(cell)).slice(0, 6);
  game.type("1", "Answer");
  expect([...game.usedUp()]).toEqual(["1"]);
  game.history("undo");
  expect(game.usedUp().size).toBe(0);
});

it("keys a solve by the printed puzzle and available moves, never by rule spelling or the expected answer", () => {
  const doc = example("nine-boxes-play");
  const original = key(doc);
  const copy = () => new DesignDocument(readDesign(writeDesign(doc.toDesign())));
  doc.edit((d) => {
    d.set("about", "title", "New title");
    d.set("about", "rules", "Corrected");
    d.set("play", "settings", { greyAfter: 8 });
    d.set("end", "text|g1/f:1,0", text("9"));
  });
  expect(key(doc)).toBe(original);
  expect(key(copy())).toBe(original);
  const puzzle = propose(doc);
  puzzle.write!.skip.add("g1/f:1,0");
  expect(puzzleKey(doc, puzzle)).not.toBe(original);
  doc.edit((d) => d.set("end", "text|g1/f:1,0", text("A")));
  expect(key(doc)).not.toBe(original);
  doc.undo();
  doc.edit((d) => d.set("start", "text|g1/f:0,0", text("1")));
  expect(key(doc)).not.toBe(original);
  doc.undo();
  doc.renew("example-another");
  expect(key(doc)).not.toBe(original);
});

it("keeps paint, borders and crosses in one game with independent undo and redo after reopening", () => {
  const doc = example("rectangle-division");
  const game = play(doc);
  const field = game.sheet.fields.list[0]!;
  game.drag(field, [0.5, 0.5], false, false)!.finish();
  const wall = game.drag(field, [2, 0], false, false)!;
  wall.move([2, 2]);
  wall.finish();
  game.drag(field, [3, 2.5], true, false)!.finish();
  game.divider.mode = "Border";
  game.pick(4);
  game.history("restart");
  game.history("undo");
  const again = new Game(doc, propose(doc), JSON.parse(JSON.stringify(game.progress())));
  expect(again.sheet.walls.size).toBeGreaterThan(0);
  expect(again.sheet.crosses.size).toBe(1);
  expect(again.marks.size).toBe(1);
  expect(again.choice).toBe(4);
  expect(again.divider.mode).toBe("Border");
  expect(again.progress()).toEqual(game.progress());
  again.history("redo");
  expect(again.marks.size + again.sheet.walls.size + again.sheet.crosses.size).toBe(0);
  again.history("undo");
  expect(again.progress()).toEqual(game.progress());
});

it("rejects out-of-range counts in Play", () => {
  const design = newDesign({ kind: "square", columns: 2, rows: 1 });
  for (const greyAfter of [0, -1, 2.5, 250001]) {
    expect(() => readDesign(writeDesign({ ...design, play: { greyAfter } }))).toThrow(/Grey out after/);
  }
});
