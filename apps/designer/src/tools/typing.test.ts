/** Typing with Text, on every kind of grid: where it lands, how the caret moves on, and what each key does. */
import { describe, expect, it } from "vitest";
import { keyOf, type BorderLook, type Grid, type TextMark } from "../document/design";
import { DesignDocument } from "../document/document";
import { freeName, readPlace, type Cell, type Place, type Point } from "../geometry/names";
import { centreOf, middle, outlineOf, sidesOf, spokeEnd } from "../geometry/shape";
import { centres, samples } from "../testing/kinds";
import { borderTool } from "./border";
import { cutsIn } from "../document/pieces";
import { firstWay, piecesInOrder, turnsOf } from "./places";
import { textTool, type TextSettings } from "./text";
import { NO_KEYS, type Ground, type Keys } from "./tool";
import { slantOf, type Arrow } from "../geometry/arrows";
import { Typing } from "./typing";

const SETTINGS: TextSettings = { ink: "auto", size: 0.6, weight: 400, face: "sans", lands: "auto", turn: 0, single: true };
const NONE = { alt: false, ctrl: false };

describe.each(samples())("Typing on $name", (sample) => {
  const { field, start, axis } = sample;
  const { lattice } = field;
  const line = printedLine();
  const [begin] = line as [Cell];
  const text = (place: Place) => keyOf("text", place);
  /** A point a little inside the cell from a point of its outline. */
  const inside = (p: Point, share = 0.9): Point => {
    const centre = centreOf(lattice, start);
    return [centre[0] + (p[0] - centre[0]) * share, centre[1] + (p[1] - centre[1]) * share];
  };

  /** Three printed cells in a row along the sample's line, from where that line begins. */
  function printedLine(): Cell[] {
    let first = start;
    for (let next = lattice.step(first, axis, -1); next && field.cells.has(next.cell); next = lattice.step(first, axis, -1)) first = next.cell;
    const cells = [first];
    for (let next = lattice.step(first, axis, 1); next && field.cells.has(next.cell) && cells.length < 3; next = lattice.step(next.cell, axis, 1)) cells.push(next.cell);
    if (cells.length < 3) throw new Error(`No three printed cells in a row from ${start}.`);
    return cells;
  }

  function sheet(over: Partial<TextSettings> = {}) {
    const document = new DesignDocument(sample.document.toDesign());
    const settings = { ...SETTINGS, ...over };
    const typing = new Typing(document, settings);
    const tool = textTool(settings);
    const ground: Ground = { document, drawing: "start", field };
    const aim = (point: Point, held: Partial<Keys> = {}) => tool.aim(ground, point, { ...NO_KEYS, ...held });
    const texts = () => Object.fromEntries([...document.marks("start")]
      .filter(([key]) => key.startsWith("text|"))
      .map(([key, mark]) => [key, (mark as TextMark).text]));
    /** The pointer rests on a cell, and typing goes along the sample's line. */
    const rest = (cell: Cell) => {
      typing.point(field, aim(centreOf(lattice, cell)));
      typing.caret!.way = { axis, dir: 1 };
    };
    const caretAt = () => typing.caret?.targets.map(({ place }) => place);
    const undoAll = () => { while (document.undo()); };
    return { document, typing, tool, ground, aim, texts, rest, caretAt, undoAll };
  }

  it("lands on the cell in its middle, on a corner or a side near them, and on spots with Shift", () => {
    const { aim } = sheet();
    const outline = outlineOf(lattice, start);
    expect(aim(centreOf(lattice, start))).toBe(start);
    expect(aim(inside(outline[0]!))).toBe(lattice.corners(start)[0]);
    expect(aim(inside(middle(outline[0]!, outline[1]!)))).toBe(sidesOf(lattice, start)[0]);
    expect(readPlace(aim(inside(outline[0]!, 0.5), { shift: true })!)?.kind).toBe("spot");
    expect(readPlace(aim([40, 40], { alt: true })!)?.kind).toBe("free");
  });

  it("lands on the piece of a cut cell", () => {
    const { document, ground, aim } = sheet();
    const outline = outlineOf(lattice, start);
    const across = outline.length;
    const draft = document.begin();
    const look: BorderLook = { ink: "#1a2030", width: 0.02, dash: "solid" };
    const stroke = borderTool(look).start(ground, draft, spokeEnd(outline, 0), { ...NO_KEYS, shift: true });
    for (const point of [centreOf(lattice, start), spokeEnd(outline, across)]) stroke.move(point, true);
    draft.commit();
    const slice = middle(spokeEnd(outline, 0), spokeEnd(outline, 1));
    expect(readPlace(aim(inside(slice, 0.4))!)?.kind).toBe("part");
  });

  it("writes one character to a place and moves on along the line, a step back each", () => {
    const { document, typing, texts, rest, caretAt } = sheet();
    rest(begin);
    typing.type("12");
    typing.type("3");
    expect(texts()).toEqual({ [text(line[0]!)]: "1", [text(line[1]!)]: "2", [text(line[2]!)]: "3" });
    expect(caretAt()).not.toContain(line[2]);
    document.undo();
    expect(texts()).toEqual({ [text(line[0]!)]: "1", [text(line[1]!)]: "2" });
  });

  it("keeps an accent with its letter, and a skin tone with its sign", () => {
    const { typing, texts, rest } = sheet();
    rest(begin);
    typing.type("e\u0301👍🏽");
    expect(texts()).toEqual({ [text(line[0]!)]: "e\u0301", [text(line[1]!)]: "👍🏽" });
  });

  it("replaces what is there, and Ctrl starts a second text beside it", () => {
    const { typing, texts, rest } = sheet();
    rest(begin);
    typing.type("1");
    typing.click(field, begin, NONE, 0);
    typing.type("2");
    expect(texts()).toEqual({ [text(begin)]: "2" });
    typing.click(field, begin, { alt: false, ctrl: true }, 1000);
    typing.type("3");
    expect(texts()).toEqual({ [text(begin)]: "2", [`${text(begin)}~1`]: "3" });
  });

  it("lets the click that ends typing start a second text with Ctrl and a free text with Alt", () => {
    const { typing, texts, rest } = sheet();
    rest(begin);
    typing.type("1");
    const ctrl = { alt: false, ctrl: true };
    expect(typing.press(field, begin, ctrl)).toBe(false);
    typing.click(field, begin, ctrl, 0);
    typing.type("2");
    expect(texts()).toEqual({ [text(begin)]: "1", [`${text(begin)}~1`]: "2" });
    const alt = { alt: true, ctrl: false };
    const at = freeName([40, 40]);
    expect(typing.press(field, at, alt)).toBe(false);
    typing.click(field, at, alt, 1000);
    typing.show("hi");
    typing.write();
    expect(Object.values(texts()).toSorted()).toEqual(["1", "2", "hi"]);
  });

  it("turns the way on a click on the caret, through every line, and a double click turns once", () => {
    const { typing, rest } = sheet();
    rest(begin);
    const ways = turnsOf(lattice).length;
    const seen = new Set<string>();
    for (let i = 0; i < ways; i++) {
      seen.add(typing.caret!.way.axis);
      typing.click(field, begin, NONE, 1000 * (i + 1));
    }
    expect(seen.size).toBe(ways);
    const before = typing.caret!.way;
    typing.click(field, begin, NONE, 10_000);
    typing.click(field, begin, NONE, 10_100);
    expect(typing.caret!.way).not.toEqual(before);
    typing.edit(field, begin);
    expect(typing.caret!.way).toEqual(before);
  });

  it("writes the way the interface reads wherever the pointer puts the caret, whichever way the last run went", () => {
    const { typing, rest } = sheet();
    rest(begin);
    const reading = typing.caret!.way;
    typing.click(field, begin, NONE, 1000);
    expect(typing.caret!.way).not.toEqual(reading);
    typing.type("1");
    typing.point(field, line[2]!);
    expect(typing.caret!.way).toEqual(firstWay(lattice));
    typing.point(null, null);
    typing.point(field, begin);
    expect(typing.caret!.way).toEqual(firstWay(lattice));
  });

  it.runIf(!field.block)("goes along every line both ways with one arrow or two held together", () => {
    const { typing, aim } = sheet();
    const reached = new Set<string>();
    const pairs: Arrow[][] = [["ArrowLeft"], ["ArrowRight"], ["ArrowUp"], ["ArrowDown"], ["ArrowUp", "ArrowLeft"], ["ArrowUp", "ArrowRight"], ["ArrowDown", "ArrowLeft"], ["ArrowDown", "ArrowRight"]];
    for (const keys of pairs) {
      typing.point(null, null);
      typing.point(field, aim(centreOf(lattice, start)));
      const after: Place[] = [];
      keys.forEach((key, i) => {
        typing.key(key, false, slantOf(keys.slice(0, i + 1)));
        after.push(typing.caret!.targets[0]!.place);
      });
      // Where no line runs slantwise, the second arrow goes on from where the first went.
      const { axis, dir } = typing.caret!.way;
      const from = [start, ...after.slice(0, -1)].map((one) => lattice.step(one, axis, dir)?.cell);
      expect(from).toContain(after.at(-1));
      reached.add(`${axis}${dir}`);
    }
    // Lines that run the same way on the sheet, as across stacked layers, count once.
    expect(reached.size).toBe(2 * new Set(lattice.axes.map((axis) => lattice.heading(axis).join())).size);
  });

  it.runIf(!field.block)("goes with Shift and an arrow to places of every sort, a spot, a side or a corner, then the next cell", () => {
    const { typing, aim } = sheet();
    typing.point(field, aim(centreOf(lattice, start)));
    const kinds = new Set<string>();
    for (let i = 0; i === 0 || (i < 6 && readPlace(typing.caret!.targets[0]!.place)?.kind !== "cell"); i++) {
      typing.key("ArrowRight", true);
      kinds.add(readPlace(typing.caret!.targets[0]!.place)!.kind);
    }
    expect(kinds).toContain("spot");
    expect([...kinds].some((kind) => kind === "side" || kind === "corner")).toBe(true);
    expect(typing.caret!.targets[0]!.place).not.toBe(start);
    expect(readPlace(typing.caret!.targets[0]!.place)?.kind).toBe("cell");
  });

  it("swallows a click elsewhere while typing, but not one on the caret", () => {
    const { typing, rest } = sheet();
    rest(begin);
    expect(typing.press(field, begin)).toBe(false);
    typing.type("1");
    expect(typing.press(field, line[1]!)).toBe(false);
    expect(typing.press(field, line[2]!)).toBe(true);
    expect(typing.typing).toBe(false);
  });

  it("skips a place with Space, takes back the last one with Backspace and clears the caret's place with Delete", () => {
    const { typing, texts, rest, caretAt } = sheet();
    rest(begin);
    typing.type("1");
    typing.key(" ", false);
    typing.type("3");
    expect(texts()).toEqual({ [text(line[0]!)]: "1", [text(line[2]!)]: "3" });
    typing.key("Backspace", false);
    expect(texts()).toEqual({ [text(line[0]!)]: "1" });
    expect(caretAt()).toEqual([line[2]]);
    typing.key("Backspace", false);
    expect(texts()).toEqual({});
    typing.type("4");
    typing.click(field, line[0]!, NONE, 0);
    typing.key("Delete", false);
    expect(texts()).toEqual({});
  });

  it("keeps longer text at its place until a key writes it, as one step", () => {
    const { document, typing, texts, rest } = sheet({ single: false });
    rest(begin);
    typing.show("a");
    typing.show("ab");
    expect(texts()).toEqual({ [text(begin)]: "ab" });
    typing.point(field, line[2]!);
    expect(typing.caret!.targets[0]!.place).toBe(begin);
    expect(typing.key("Enter", true)).toBe(false);
    typing.key("Enter", false);
    expect(texts()).toEqual({ [text(begin)]: "ab" });
    document.undo();
    expect(texts()).toEqual({});
  });

  it("never throws typed text away: a click elsewhere or Esc writes it", () => {
    const { typing, texts, rest } = sheet({ single: false });
    rest(begin);
    typing.show("ab");
    expect(typing.press(field, line[2]!)).toBe(true);
    expect(texts()).toEqual({ [text(begin)]: "ab" });
    rest(line[1]!);
    typing.show("cd");
    typing.key("Escape", false);
    expect(texts()).toEqual({ [text(begin)]: "ab", [text(line[1]!)]: "cd" });
    expect(typing.caret).toBe(null);
    typing.point(field, line[2]!);
    expect(typing.caret).toBe(null);
    typing.click(field, line[2]!, NONE, 0);
    expect(typing.caret?.targets[0]!.place).toBe(line[2]);
  });

  it("edits a text with a double click", () => {
    const { typing, texts, rest } = sheet();
    rest(begin);
    typing.type("1");
    typing.edit(field, begin);
    expect(typing.text).toBe("1");
    expect(typing.single).toBe(false);
    typing.show("12");
    typing.write();
    expect(texts()).toEqual({ [text(begin)]: "12" });
    typing.edit(field, begin);
    typing.show("");
    typing.key("Backspace", false);
    expect(texts()).toEqual({});
  });

  it("shows what an input method composes, and writes it once when it has finished", () => {
    const { document, typing, texts, rest } = sheet();
    rest(begin);
    typing.show("k");
    typing.show("か");
    expect(texts()).toEqual({ [text(begin)]: "か" });
    typing.type("か");
    expect(texts()).toEqual({ [text(begin)]: "か" });
    expect(typing.caret!.targets[0]!.place).toBe(line[1]);
    document.undo();
    expect(texts()).toEqual({});
  });

  it("pastes as one step, a character to a place", () => {
    const { document, typing, texts, rest } = sheet();
    rest(begin);
    typing.paste("1 3");
    expect(texts()).toEqual({ [text(line[0]!)]: "1", [text(line[2]!)]: "3" });
    document.undo();
    expect(texts()).toEqual({});
  });

  it("writes into every place that a drag picked, and backing up drops them again", () => {
    const { typing, tool, ground, texts } = sheet();
    const [first, ...rest] = centres(sample, line);
    const { stroke, picked } = tool.pick(ground, first!, NO_KEYS);
    for (const point of rest) stroke.move(point);
    expect(picked).toEqual(line);
    for (const point of [rest[0]!, first!]) stroke.move(point);
    expect(picked).toEqual([line[0]]);
    for (const point of rest) stroke.move(point);
    typing.pick(field, picked);
    typing.type("5");
    expect(texts()).toEqual(Object.fromEntries(line.map((cell) => [text(cell), "5"])));
  });

  it("erases one text at each place that the right button passes", () => {
    const { document, typing, tool, ground, texts, rest } = sheet();
    rest(begin);
    typing.type("123");
    typing.click(field, begin, { alt: false, ctrl: true }, 0);
    typing.type("4");
    const draft = document.begin();
    const [first, ...others] = centres(sample, line);
    const stroke = tool.start(ground, draft, first!, { ...NO_KEYS, erase: true });
    for (const point of others) stroke.move(point);
    draft.commit();
    expect(texts()).toEqual({ [text(begin)]: "1" });
  });

  it("follows the pointer again once something is written into the places a drag picked", () => {
    const { typing, texts } = sheet();
    typing.pick(field, line);
    typing.type("4");
    const elsewhere = [...field.cells].sort().find((cell) => !line.includes(cell) && !typing.caret!.targets.some(({ place }) => place === cell))!;
    typing.point(field, elsewhere);
    typing.type("9");
    expect(texts()).toEqual({ ...Object.fromEntries(line.map((cell) => [text(cell), "4"])), [text(elsewhere)]: "9" });
  });

  it("brings the caret back on the first click or drag after Esc, with Ctrl and Alt as always", () => {
    const { typing, texts, rest } = sheet();
    rest(begin);
    typing.type("1");
    typing.key("Escape", false);
    typing.click(field, begin, { alt: false, ctrl: true }, 0);
    typing.type("9");
    expect(texts()).toEqual({ [text(begin)]: "1", [`${text(begin)}~1`]: "9" });
    typing.key("Escape", false);
    const at = freeName([40, 40]);
    typing.click(field, at, { alt: true, ctrl: false }, 0);
    typing.show("hi");
    typing.write();
    expect(Object.values(texts()).toSorted()).toEqual(["1", "9", "hi"]);
    typing.key("Escape", false);
    typing.pick(field, line);
    typing.type("8");
    expect(line.map((cell) => texts()[text(cell)])).toEqual(["8", "8", "8"]);
  });

  it("edits the text that was double-clicked, and keeps its look", () => {
    const { document, typing, texts, rest } = sheet();
    const ringed: TextMark = { look: { ink: "#c8452f", size: 0.5, weight: 700, face: "book", backing: "ring" }, text: "2", turn: 30 };
    rest(begin);
    typing.type("1");
    document.edit((draft) => draft.set("start", `${text(begin)}~1`, ringed));
    typing.edit(field, begin, `${text(begin)}~1`);
    typing.show("2z");
    typing.write();
    expect(texts()).toEqual({ [text(begin)]: "1", [`${text(begin)}~1`]: "2z" });
    expect(document.get("start", `${text(begin)}~1`)).toEqual({ ...ringed, text: "2z" });
  });

  it("goes with Enter from a piece of a cut cell to the next piece of it, one character to a place as well", () => {
    const { document, ground, typing, aim } = sheet();
    const outline = outlineOf(lattice, start);
    const draft = document.begin();
    const stroke = borderTool({ ink: "#1a2030", width: 0.02, dash: "solid" }).start(ground, draft, spokeEnd(outline, 0), { ...NO_KEYS, shift: true });
    for (const point of [centreOf(lattice, start), spokeEnd(outline, outline.length)]) stroke.move(point, true);
    draft.commit();
    const [piece, next] = piecesInOrder(lattice, cutsIn([document.marks("start")]), start);
    expect(next).toBeDefined();
    typing.point(field, piece!);
    typing.key("Enter", false);
    expect(typing.caret!.targets[0]!.place).toBe(next);
  });

  it("lands on the whole cell with Piece where nothing cuts it", () => {
    const { aim } = sheet({ lands: "piece" });
    const outline = outlineOf(lattice, start);
    expect(aim(inside(middle(spokeEnd(outline, 0), spokeEnd(outline, 1)), 0.4))).toBe(start);
  });

  it("puts a free text where Alt clicks, and Enter goes on below it", () => {
    const { document, typing, texts } = sheet();
    const at = freeName([40, 40]);
    typing.click(field, at, { alt: true, ctrl: false }, 0);
    expect(typing.single).toBe(false);
    typing.show("Hi");
    typing.key("Enter", false);
    const [key, mark] = [...document.marks("start")][0] as [string, TextMark];
    expect(texts()).toEqual({ [key]: "Hi" });
    expect(mark.at).toBe(at);
    expect(readPlace(typing.caret!.targets[0]!.place)?.kind).toBe("free");
    expect(typing.caret!.targets[0]!.place).not.toBe(at);
  });
});

describe("A run on squares", () => {
  const sample = samples().find(({ name }) => name === "squares")!;
  const { field } = sample;
  const cell = (column: number, row: number) => field.lattice.cell(row, column);

  function sheet() {
    const document = new DesignDocument(sample.document.toDesign());
    const typing = new Typing(document, SETTINGS);
    typing.point(field, cell(4, 2));
    const texts = () => Object.fromEntries([...document.marks("start")].map(([key, mark]) => [key.replace(/^text\|g\//, ""), (mark as TextMark).text]));
    return { typing, texts };
  }

  it("ends where the line of cells ends and goes on in the next line, below where it began", () => {
    const { typing, texts } = sheet();
    typing.type("123");
    expect(texts()).toEqual({ "f:4,2": "1", "f:5,2": "2", "f:4,3": "3" });
  });

  it("goes to the start of the next line with Enter, from where the run began", () => {
    const { typing, texts } = sheet();
    typing.type("1");
    typing.key("Enter", false);
    typing.type("2");
    expect(texts()).toEqual({ "f:4,2": "1", "f:4,3": "2" });
  });

  it("pastes lines below each other, and a space keeps its column", () => {
    const { typing, texts } = sheet();
    typing.paste("12\n 3\n");
    expect(texts()).toEqual({ "f:4,2": "1", "f:5,2": "2", "f:5,3": "3" });
  });

  it("pastes longer text with tabs between places", () => {
    const document = new DesignDocument(sample.document.toDesign());
    const typing = new Typing(document, { ...SETTINGS, single: false });
    typing.point(field, cell(3, 2));
    typing.paste("ab\tcd\nef");
    const texts = Object.fromEntries([...document.marks("start")].map(([key, mark]) => [key.replace(/^text\|g\//, ""), (mark as TextMark).text]));
    expect(texts).toEqual({ "f:3,2": "ab", "f:4,2": "cd", "f:3,3": "ef" });
  });

  it("pastes an empty column as a place left as it is", () => {
    const { typing, texts } = sheet();
    typing.point(field, cell(1, 1));
    typing.paste("1\t\t3\n4\t5\t6");
    expect(texts()).toEqual({ "f:1,1": "1", "f:3,1": "3", "f:1,2": "4", "f:2,2": "5", "f:3,2": "6" });
  });

  it("pastes into the caret's own text after Ctrl-click, beside what is there", () => {
    const { typing, texts } = sheet();
    typing.type("1");
    typing.click(field, cell(4, 2), { alt: false, ctrl: true }, 0);
    typing.paste("7");
    expect(texts()).toEqual({ "f:4,2": "1", "f:4,2~1": "7" });
  });

  it("steps with Shift from the middle of a cell to a spot, the side, the spot across and the next cell, and slantwise to a corner", () => {
    const { typing } = sheet();
    const kinds: string[] = [];
    for (let i = 0; i < 4; i++) {
      typing.key("ArrowRight", true);
      kinds.push(readPlace(typing.caret!.targets[0]!.place)!.kind);
    }
    expect(kinds).toEqual(["spot", "side", "spot", "cell"]);
    expect(typing.caret!.targets[0]!.place).toBe(cell(5, 2));
    typing.key("ArrowUp", true, null);
    typing.key("ArrowRight", true, slantOf(["ArrowUp", "ArrowRight"]));
    typing.key("ArrowRight", true, slantOf(["ArrowUp", "ArrowRight"]));
    expect(typing.caret!.targets[0]!.place).toBe(field.lattice.corners(cell(5, 2)).find((corner) => field.lattice.cells(corner).includes(cell(6, 1))));
  });

  it("moves with the arrows and turns the way to theirs", () => {
    const { typing } = sheet();
    typing.key("ArrowDown", false);
    expect(typing.caret!.targets[0]!.place).toBe(cell(4, 3));
    expect(typing.caret!.way).toEqual({ axis: "y", dir: 1 });
    typing.type("5");
    expect(typing.caret!.targets[0]!.place).toBe(cell(4, 4));
  });
});

describe("A run over holes", () => {
  /** A square grid with only these runs of cells printed, each a row and its first and last column. */
  function sheet(cells: [number, number, number][], settings: TextSettings = SETTINGS) {
    const grid: Grid = { kind: "square", name: "Grid", at: [0, 0], unit: 1, cells, gaps: [], look: { dots: true, lines: "none", frame: "none" } };
    const document = new DesignDocument({ id: "test", title: "", rules: "", colours: [], grids: new Map([["g", grid]]), start: new Map(), end: new Map() });
    const field = document.fields.get("g")!;
    const typing = new Typing(document, settings);
    typing.point(field, field.lattice.cell(0, 0));
    const texts = () => Object.fromEntries([...document.marks("start")].map(([key, mark]) => [key.replace(/^text\|g\//, ""), (mark as TextMark).text]));
    return { typing, texts };
  }

  it("skips holes however wide they are", () => {
    const { typing, texts } = sheet([[0, 0, 0], [0, 10, 10]]);
    typing.type("12");
    expect(texts()).toEqual({ "f:0,0": "1", "f:10,0": "2" });
  });

  it("does not start a line in a hole", () => {
    const { typing, texts } = sheet([[0, 0, 0], [1, 9, 9]]);
    typing.type("1");
    typing.key("Enter", false);
    typing.type("2");
    expect(texts()).toEqual({ "f:0,0": "1", "f:9,1": "2" });
  });

  it("pastes each character in its column, a hole taking one as well", () => {
    const { typing, texts } = sheet([[0, 0, 1], [0, 3, 4]]);
    typing.paste("12 45");
    expect(texts()).toEqual({ "f:0,0": "1", "f:1,0": "2", "f:3,0": "4", "f:4,0": "5" });
  });

  it("leaves out what a paste puts on a hole, as what lies past the end of a line", () => {
    const { typing, texts } = sheet([[0, 0, 1], [0, 3, 4], [1, 0, 1]]);
    typing.paste("12345\n678");
    expect(texts()).toEqual({ "f:0,0": "1", "f:1,0": "2", "f:3,0": "4", "f:4,0": "5", "f:0,1": "6", "f:1,1": "7" });
    expect(typing.caret?.targets[0]?.place).not.toBe("g/f:2,0");
  });
});
