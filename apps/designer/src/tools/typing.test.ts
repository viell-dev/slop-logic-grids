/** Typing with Text, on every kind of grid: where it lands, how the caret moves on, and what each key does. */
import { describe, expect, it } from "vitest";
import { keyOf, type BorderLook, type Grid, type Mark, type TextMark } from "../document/design";
import { DesignDocument } from "../document/document";
import { newDesign } from "../document/newDesign";
import { toSheet } from "../geometry/fields";
import { freeName, readPlace, spotName, type Cell, type Place, type Point } from "../geometry/names";
import { add, centreOf, middle, outlineOf, scale, sidesOf, spokeEnd } from "../geometry/shape";
import { samples } from "../testing/kinds";
import { borderTool } from "./border";
import { cutsIn } from "../document/pieces";
import { firstWay, headingOf, piecesAlong, stepAlong, wayOfArrow, waysOf } from "./places";
import { textTool, type TextSettings } from "./text";
import { NO_KEYS, type Ground, type Keys } from "./tool";
import { slantOf, type Arrow } from "../geometry/arrows";
import { TextPress, Typing } from "./typing";

/** Text as it starts: one character per place, and the caret stays where a click puts it. */
const SETTINGS: TextSettings = { ink: "auto", size: 0.6, weight: 400, face: "sans", lands: "auto", turn: 0, single: true, continues: false };
/** Text that continues in the next place. */
const RUNS: TextSettings = { ...SETTINGS, continues: true };
const NONE = { ctrl: false };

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
    /** A click puts the caret on a cell, and typing goes along the sample's line. */
    const put = (cell: Cell) => typing.click(field, aim(centreOf(lattice, cell))!, NONE, { axis, dir: 1 });
    /** A press of the left button at a point, a drag to the others if there are any, and letting go. */
    const press = (from: Point, ...to: Point[]) => {
      const held = new TextPress(typing, tool, ground, from, NO_KEYS);
      for (const point of to) held.move(point);
      held.release();
    };
    const caretAt = () => typing.caret?.target.place;
    return { document, typing, tool, ground, aim, texts, put, press, caretAt };
  }

  it("lands on the cell in its middle, on a corner or a side near them, and on spots with Shift", () => {
    const { aim } = sheet();
    const outline = outlineOf(lattice, start);
    expect(aim(centreOf(lattice, start))).toBe(start);
    expect(aim(inside(outline[0]!))).toBe(lattice.corners(start)[0]);
    expect(aim(inside(middle(outline[0]!, outline[1]!)))).toBe(sidesOf(lattice, start)[0]);
    expect(readPlace(aim(inside(outline[0]!, 0.5), { shift: true })!)?.kind).toBe("spot");
    expect(readPlace(aim([40, 40], { alt: true })!)?.kind).toBe("free");
    // With Free a click lands where it is, and Shift still asks for a spot.
    const free = sheet({ lands: "free" });
    expect(free.aim(centreOf(lattice, start))).toBe(freeName(toSheet(field, centreOf(lattice, start))));
    expect(readPlace(free.aim(inside(outline[0]!, 0.5), { shift: true })!)?.kind).toBe("spot");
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

  it("puts the caret down only with a click, writing the way the interface reads", () => {
    const { typing, press, caretAt } = sheet();
    expect(typing.caret).toBe(null);
    press(centreOf(lattice, begin));
    expect(caretAt()).toBe(begin);
    expect(typing.caret!.way).toEqual(firstWay(lattice));
  });

  it("keeps the caret on its place without Continue, which keeps its character and ignores more, and Enter, Tab or Esc end the typing", () => {
    const { document, typing, texts, put, caretAt } = sheet();
    for (const ends of ["Enter", "Tab", "Escape"]) {
      put(begin);
      expect(typing.type("1")).toBe(false);
      expect(typing.caret!.held).toBe(true);
      // A second character is ignored, and is not a shortcut either.
      expect(typing.type("2")).toBe(true);
      expect(texts()).toEqual({ [text(begin)]: "1" });
      expect(caretAt()).toBe(begin);
      // Space leaves the place as it is.
      expect(typing.key(" ", false)).toBe(true);
      expect(texts()).toEqual({ [text(begin)]: "1" });
      expect(typing.key(ends, false)).toBe(true);
      expect(typing.caret).toBe(null);
      expect(typing.key("ArrowRight", false)).toBe(false);
      document.undo();
      expect(texts()).toEqual({});
    }
  });

  it("moves the caret at once with a click elsewhere, writing what was typed, and ends the typing where nothing lands", () => {
    const { typing, texts, put, press, caretAt } = sheet();
    put(begin);
    typing.type("1");
    press(centreOf(lattice, line[2]!));
    expect(caretAt()).toBe(line[2]);
    expect(typing.caret!.held).toBeFalsy();
    typing.type("3");
    expect(texts()).toEqual({ [text(begin)]: "1", [text(line[2]!)]: "3" });
    typing.press(field, null);
    expect(typing.caret).toBe(null);
    // A click on the caret leaves it as it is, also the way that it writes.
    put(line[1]!);
    press(centreOf(lattice, line[1]!));
    expect(caretAt()).toBe(line[1]);
    expect(typing.caret!.way).toEqual({ axis, dir: 1 });
  });

  it("sets the way with a drag out of the place with Continue, every way it can go, and takes a drag as a click without it", () => {
    const centre = centreOf(lattice, start);
    for (const continues of [true, false]) {
      const { typing, press, caretAt } = sheet({ continues });
      for (const way of waysOf(lattice)) {
        typing.end();
        const heading = headingOf(lattice, way);
        press(centre, add(centre, scale(heading, 0.2)), add(centre, scale(heading, 0.6)));
        expect(caretAt()).toBe(start);
        // Lines that run the same way on the sheet, as across stacked layers, count as one.
        expect(headingOf(lattice, typing.caret!.way)).toEqual(headingOf(lattice, continues ? way : firstWay(lattice)));
      }
    }
  });

  it("writes one character to a place and moves on along the line with Continue, a step back each", () => {
    const { document, typing, texts, put, caretAt } = sheet({ continues: true });
    put(begin);
    typing.type("12");
    typing.type("3");
    expect(texts()).toEqual({ [text(line[0]!)]: "1", [text(line[1]!)]: "2", [text(line[2]!)]: "3" });
    expect(caretAt()).not.toBe(line[2]);
    document.undo();
    expect(texts()).toEqual({ [text(line[0]!)]: "1", [text(line[1]!)]: "2" });
  });

  it("keeps an accent with its letter, and a skin tone with its sign", () => {
    const { typing, texts, put } = sheet({ continues: true });
    put(begin);
    typing.type("e\u0301👍🏽");
    expect(texts()).toEqual({ [text(line[0]!)]: "e\u0301", [text(line[1]!)]: "👍🏽" });
  });

  it("replaces what was there before the click, and Ctrl starts a second text beside it", () => {
    const { typing, texts, put } = sheet();
    put(begin);
    typing.type("1");
    put(begin);
    typing.type("2");
    expect(texts()).toEqual({ [text(begin)]: "2" });
    typing.click(field, begin, { ctrl: true });
    typing.type("3");
    expect(texts()).toEqual({ [text(begin)]: "2", [`${text(begin)}~1`]: "3" });
  });

  it("starts a second text with Ctrl and a free text with Alt where a click ends the typing", () => {
    const { typing, texts, put } = sheet();
    put(begin);
    typing.type("1");
    const ctrl = { ctrl: true };
    typing.press(field, line[1]!);
    typing.click(field, begin, ctrl);
    typing.type("2");
    expect(texts()).toEqual({ [text(begin)]: "1", [`${text(begin)}~1`]: "2" });
    const at = freeName([40, 40]);
    typing.press(field, at);
    typing.click(field, at, NONE);
    typing.show("hi");
    typing.write();
    expect(Object.values(texts()).toSorted()).toEqual(["1", "2", "hi"]);
  });

  it.runIf(!field.block)("goes every way it can with one arrow or two held together, slantwise across corners where no line runs", () => {
    const { typing } = sheet();
    const reached = new Set<string>();
    const named = (heading: Point) => heading.map((n) => n.toFixed(6)).join();
    const pairs: Arrow[][] = [["ArrowLeft"], ["ArrowRight"], ["ArrowUp"], ["ArrowDown"], ["ArrowUp", "ArrowLeft"], ["ArrowUp", "ArrowRight"], ["ArrowDown", "ArrowLeft"], ["ArrowDown", "ArrowRight"]];
    for (const keys of pairs) {
      typing.start(field, start);
      keys.forEach((key, i) => typing.key(key, false, slantOf(keys.slice(0, i + 1))));
      // The second of two arrows takes back the step of the first, so the caret is one step from where it began.
      const { way } = typing.caret!;
      expect(stepAlong(lattice, start, way)?.cell).toBe(typing.caret!.target.place);
      reached.add(named(headingOf(lattice, way)));
    }
    // Squares go eight ways, triangles six. Lines that run the same way on the sheet, as across stacked layers, count once.
    expect(reached.size).toBe(new Set(waysOf(lattice).map((way) => named(headingOf(lattice, way)))).size);
  });

  it.runIf(!field.block)("goes with Shift and an arrow to places of every sort, a spot, a side or a corner, then the next cell", () => {
    const { typing } = sheet();
    typing.start(field, start);
    const kinds = new Set<string>();
    for (let i = 0; i === 0 || (i < 6 && readPlace(typing.caret!.target.place)?.kind !== "cell"); i++) {
      typing.key("ArrowRight", true);
      kinds.add(readPlace(typing.caret!.target.place)!.kind);
    }
    expect(kinds).toContain("spot");
    expect([...kinds].some((kind) => kind === "side" || kind === "corner")).toBe(true);
    expect(typing.caret!.target.place).not.toBe(start);
    expect(readPlace(typing.caret!.target.place)?.kind).toBe("cell");
  });

  it("skips a place with Space with Continue, takes back the last one with Backspace and clears the caret's place with Delete", () => {
    const { typing, texts, put, caretAt } = sheet({ continues: true });
    put(begin);
    typing.type("1");
    typing.key(" ", false);
    typing.type("3");
    expect(texts()).toEqual({ [text(line[0]!)]: "1", [text(line[2]!)]: "3" });
    typing.key("Backspace", false);
    expect(texts()).toEqual({ [text(line[0]!)]: "1" });
    expect(caretAt()).toBe(line[2]);
    typing.key("Backspace", false);
    expect(texts()).toEqual({});
    typing.type("4");
    typing.start(field, line[0]!);
    typing.key("Delete", false);
    expect(texts()).toEqual({});
  });

  it("clears the caret's place with Backspace without Continue, and the place takes a character again", () => {
    const { typing, texts, put, caretAt } = sheet();
    put(begin);
    typing.type("1");
    typing.key("Backspace", false);
    expect(texts()).toEqual({});
    expect(caretAt()).toBe(begin);
    typing.type("2");
    expect(texts()).toEqual({ [text(begin)]: "2" });
  });

  it("keeps longer text at its place until a key writes it, as one step", () => {
    const { document, typing, texts, put } = sheet({ single: false });
    put(begin);
    typing.show("a");
    typing.show("ab");
    expect(texts()).toEqual({ [text(begin)]: "ab" });
    expect(typing.key("Enter", true)).toBe(false);
    typing.key("Enter", false);
    expect(texts()).toEqual({ [text(begin)]: "ab" });
    expect(typing.caret).toBe(null);
    document.undo();
    expect(texts()).toEqual({});
  });

  it("goes on to the next place with Tab after longer text with Continue, and with Enter, or from a clue to the next line", () => {
    for (const key of ["Tab", "Enter"]) {
      const { typing, texts, put, caretAt } = sheet({ single: false, continues: true });
      put(begin);
      typing.show("ab");
      typing.key(key, false);
      expect(texts()).toEqual({ [text(begin)]: "ab" });
      if (key === "Tab" || axis !== lattice.reads) expect(caretAt()).toBe(line[1]);
      else {
        const [from, to] = [begin, caretAt()!].map((cell) => lattice.position(cell));
        expect([Math.abs(to!.line - from!.line), to!.at - from!.at]).toEqual([1, 0]);
      }
    }
  });

  it("never throws typed text away: a click elsewhere or Esc writes it", () => {
    const { typing, texts, put, press, caretAt } = sheet({ single: false });
    put(begin);
    typing.show("ab");
    press(centreOf(lattice, line[2]!));
    expect(texts()).toEqual({ [text(begin)]: "ab" });
    expect(caretAt()).toBe(line[2]);
    put(line[1]!);
    typing.show("cd");
    typing.key("Escape", false);
    expect(texts()).toEqual({ [text(begin)]: "ab", [text(line[1]!)]: "cd" });
    expect(typing.caret).toBe(null);
    typing.click(field, line[2]!, NONE);
    expect(caretAt()).toBe(line[2]);
  });

  it("edits a text with a double click", () => {
    const { typing, texts, put } = sheet();
    put(begin);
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

  it("keeps the look of an edited text also after all its words were deleted, and goes on with it after a pause", () => {
    const { document, typing, texts, put } = sheet();
    put(begin);
    typing.type("1");
    const key = text(begin);
    const inked = { ...(document.get("start", key) as TextMark), look: { ...(document.get("start", key) as TextMark).look, ink: "#cc0000" as const } };
    document.edit((draft) => draft.set("start", key, inked));
    typing.edit(field, begin);
    expect(typing.edited).toBe(key);
    typing.show("");
    expect(texts()).toEqual({});
    typing.show("2");
    expect(document.get("start", key)).toEqual({ ...inked, text: "2" });
    typing.pause();
    expect(typing.edited).toBe(key);
    expect(typing.text).toBe("2");
    // What changes its look meanwhile stays when the typing goes on.
    document.edit((draft) => draft.set("start", key, { ...inked, look: { ...inked.look, weight: 700 }, text: "2" }));
    typing.show("23");
    typing.end();
    expect(document.get("start", key)).toEqual({ ...inked, look: { ...inked.look, weight: 700 }, text: "23" });
    for (const words of ["2", "2", "1"]) {
      document.undo();
      expect(texts()).toEqual({ [key]: words });
    }
    // A pause without any words left ends it.
    typing.edit(field, begin);
    typing.show("");
    typing.pause();
    expect(typing.edited).toBe(null);
    expect(texts()).toEqual({});
  });

  it("shows what an input method composes, and writes it once when it has finished", () => {
    const { document, typing, texts, put, caretAt } = sheet({ continues: true });
    put(begin);
    typing.show("k");
    typing.show("か");
    expect(texts()).toEqual({ [text(begin)]: "か" });
    typing.type("か");
    expect(texts()).toEqual({ [text(begin)]: "か" });
    expect(caretAt()).toBe(line[1]);
    document.undo();
    expect(texts()).toEqual({});
  });

  it("pastes as one step, a character to a place, and the caret stays without Continue", () => {
    const { document, typing, texts, put, caretAt } = sheet();
    put(begin);
    typing.paste("1 3");
    expect(texts()).toEqual({ [text(line[0]!)]: "1", [text(line[2]!)]: "3" });
    expect(caretAt()).toBe(begin);
    document.undo();
    expect(texts()).toEqual({});
  });

  it("erases one text at each place that the right button passes", () => {
    const { document, typing, tool, ground, texts, put } = sheet({ continues: true });
    put(begin);
    typing.type("123");
    typing.click(field, begin, { ctrl: true });
    typing.type("4");
    typing.end();
    const draft = document.begin();
    const [first, ...others] = line.map((cell) => centreOf(lattice, cell));
    const stroke = tool.start(ground, draft, first!, { ...NO_KEYS, erase: true });
    for (const point of others) stroke.move(point);
    draft.commit();
    expect(texts()).toEqual({ [text(begin)]: "1" });
  });

  it("starts a second text with Ctrl and a free text with Alt after Esc", () => {
    const { typing, texts, put } = sheet();
    put(begin);
    typing.type("1");
    typing.key("Escape", false);
    typing.click(field, begin, { ctrl: true });
    typing.type("9");
    expect(texts()).toEqual({ [text(begin)]: "1", [`${text(begin)}~1`]: "9" });
    typing.key("Escape", false);
    typing.click(field, freeName([40, 40]), { ctrl: false });
    typing.show("hi");
    typing.write();
    expect(Object.values(texts()).toSorted()).toEqual(["1", "9", "hi"]);
  });

  it("edits the text that was double-clicked, and keeps its look", () => {
    const { document, typing, texts, put } = sheet();
    const ringed: TextMark = { look: { ink: "#c8452f", size: 0.5, weight: 700, face: "book", backing: "ring" }, text: "2", turn: 30 };
    put(begin);
    typing.type("1");
    document.edit((draft) => draft.set("start", `${text(begin)}~1`, ringed));
    typing.edit(field, begin, `${text(begin)}~1`);
    typing.show("2z");
    typing.write();
    expect(texts()).toEqual({ [text(begin)]: "1", [`${text(begin)}~1`]: "2z" });
    expect(document.get("start", `${text(begin)}~1`)).toEqual({ ...ringed, text: "2z" });
  });

  it("goes with Enter from a piece of a cut cell to the next piece of it ahead, one character to a place as well", () => {
    const { document, ground, typing } = sheet({ continues: true });
    const outline = outlineOf(lattice, start);
    const draft = document.begin();
    const stroke = borderTool({ ink: "#1a2030", width: 0.02, dash: "solid" }).start(ground, draft, spokeEnd(outline, 0), { ...NO_KEYS, shift: true });
    for (const point of [centreOf(lattice, start), spokeEnd(outline, outline.length)]) stroke.move(point, true);
    draft.commit();
    const [piece, next] = piecesAlong(lattice, cutsIn([document.marks("start")]), start, firstWay(lattice));
    expect(next).toBeDefined();
    typing.click(field, piece!, NONE);
    typing.key("Enter", false);
    expect(typing.caret!.target.place).toBe(next);
  });

  it("lands on the whole cell with Piece where nothing cuts it", () => {
    const { aim } = sheet({ lands: "piece" });
    const outline = outlineOf(lattice, start);
    expect(aim(inside(middle(spokeEnd(outline, 0), spokeEnd(outline, 1)), 0.4))).toBe(start);
  });

  it("puts a free text where Alt clicks, and Enter ends it, or with Continue goes on below it", () => {
    for (const continues of [false, true]) {
      const { document, typing, texts } = sheet({ continues });
      const at = freeName([40, 40]);
      typing.click(field, at, { ctrl: false });
      expect(typing.single).toBe(false);
      typing.show("Hi");
      typing.key("Enter", false);
      const [key, mark] = [...document.marks("start")][0] as [string, TextMark];
      expect(texts()).toEqual({ [key]: "Hi" });
      expect(mark.at).toBe(at);
      if (!continues) expect(typing.caret).toBe(null);
      else {
        expect(readPlace(typing.caret!.target.place)?.kind).toBe("free");
        expect(typing.caret!.target.place).not.toBe(at);
      }
    }
  });
});

describe("A run on squares", () => {
  const sample = samples().find(({ name }) => name === "squares")!;
  const { field } = sample;
  const cell = (column: number, row: number) => field.lattice.cell(row, column);

  function sheet(settings: TextSettings = RUNS, from = cell(4, 2)) {
    const document = new DesignDocument(sample.document.toDesign());
    const typing = new Typing(document, settings);
    typing.start(field, from);
    const texts = () => Object.fromEntries([...document.marks("start")]
      .filter(([key]) => key.startsWith("text|"))
      .map(([key, mark]) => [key.replace(/^text\|g\//, ""), (mark as TextMark).text]));
    return { document, typing, texts };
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

  it("goes into a cut cell by the piece it meets first, and on from the piece ahead to the next cell", () => {
    const { document, typing, texts } = sheet(RUNS, cell(3, 2));
    // A cut from the upper left corner of the cell to the lower right one.
    const cut: Mark = { look: { ink: "#1a2030", width: 0.04, dash: "solid" } };
    document.edit((draft) => ["r:4,2,0", "r:4,2,4"].forEach((spoke) => draft.set("start", `border|g/${spoke}`, cut)));
    typing.type("123");
    expect(texts()).toEqual({ "f:3,2": "1", "p:4,2,4-7": "2", "p:4,2,0-3": "3" });
    expect(typing.caret!.target.place).toBe("g/f:5,2");
    // From the piece to the upper right, typing goes on to the right and not back to the other piece.
    typing.start(field, "g/p:4,2,0-3");
    typing.type("4");
    expect(typing.caret!.target.place).toBe("g/f:5,2");
  });

  it("goes on from a cut cell to the next cell, cut or not, and with Enter from a piece to the next cut cell", () => {
    const { document, typing, texts } = sheet(RUNS, cell(1, 2));
    const cut: Mark = { look: { ink: "#1a2030", width: 0.04, dash: "solid" } };
    document.edit((draft) => ["r:2,2,0", "r:2,2,4", "r:4,2,0", "r:4,2,4"].forEach((spoke) => draft.set("start", `border|g/${spoke}`, cut)));
    typing.type("1234567");
    expect(texts()).toEqual({ "f:1,2": "1", "p:2,2,4-7": "2", "p:2,2,0-3": "3", "f:3,2": "4", "p:4,2,4-7": "5", "p:4,2,0-3": "6", "f:5,2": "7" });
    typing.start(field, "g/p:2,2,0-3");
    typing.key("Enter", false);
    expect(typing.caret!.target.place).toBe("g/p:4,2,4-7");
  });

  it("goes slantwise across corners, and from the end of a slanted line to the cell below where it began", () => {
    const { typing, texts } = sheet(RUNS, cell(3, 3));
    const lattice = field.lattice;
    typing.click(field, cell(3, 3), { ctrl: false }, wayOfArrow(lattice, [1, 1]));
    typing.type("1234");
    expect(texts()).toEqual({ "f:3,3": "1", "f:4,4": "2", "f:5,5": "3", "f:3,4": "4" });
    expect(typing.caret!.target.place).toBe(cell(4, 5));
    typing.click(field, cell(1, 4), { ctrl: false }, wayOfArrow(lattice, [1, -1]));
    typing.type("56");
    expect(texts()).toMatchObject({ "f:1,4": "5", "f:2,3": "6" });
  });

  it("pastes lines below each other, and a space keeps its column", () => {
    const { typing, texts } = sheet();
    typing.paste("12\n 3\n");
    expect(texts()).toEqual({ "f:4,2": "1", "f:5,2": "2", "f:5,3": "3" });
  });

  it("pastes longer text with tabs between places", () => {
    const { typing, texts } = sheet({ ...RUNS, single: false }, cell(3, 2));
    typing.paste("ab\tcd\nef");
    expect(texts()).toEqual({ "f:3,2": "ab", "f:4,2": "cd", "f:3,3": "ef" });
  });

  it("pastes an empty column as a place left as it is", () => {
    const { typing, texts } = sheet(RUNS, cell(1, 1));
    typing.paste("1\t\t3\n4\t5\t6");
    expect(texts()).toEqual({ "f:1,1": "1", "f:3,1": "3", "f:1,2": "4", "f:2,2": "5", "f:3,2": "6" });
  });

  it("pastes into the caret's own text after Ctrl-click, beside what is there", () => {
    const { typing, texts } = sheet();
    typing.type("1");
    typing.click(field, cell(4, 2), { ctrl: true });
    typing.paste("7");
    expect(texts()).toEqual({ "f:4,2": "1", "f:4,2~1": "7" });
  });

  it("steps with Shift from the middle of a cell to a spot, the side, the spot across and the next cell, and slantwise to a corner", () => {
    const { typing } = sheet();
    const kinds: string[] = [];
    for (let i = 0; i < 4; i++) {
      typing.key("ArrowRight", true);
      kinds.push(readPlace(typing.caret!.target.place)!.kind);
    }
    expect(kinds).toEqual(["spot", "side", "spot", "cell"]);
    expect(typing.caret!.target.place).toBe(cell(5, 2));
    typing.key("ArrowUp", true, null);
    typing.key("ArrowRight", true, slantOf(["ArrowUp", "ArrowRight"]));
    typing.key("ArrowRight", true, slantOf(["ArrowUp", "ArrowRight"]));
    expect(typing.caret!.target.place).toBe(field.lattice.corners(cell(5, 2)).find((corner) => field.lattice.cells(corner).includes(cell(6, 1))));
  });

  it("moves with the arrows and turns the way to theirs", () => {
    const { typing } = sheet();
    typing.key("ArrowDown", false);
    expect(typing.caret!.target.place).toBe(cell(4, 3));
    expect(typing.caret!.way).toEqual({ axis: "y", dir: 1 });
    typing.type("5");
    expect(typing.caret!.target.place).toBe(cell(4, 4));
  });
});

describe("A run over holes", () => {
  /** A square grid with only these runs of cells printed, each a row and its first and last column. */
  function sheet(cells: [number, number, number][], settings: TextSettings = RUNS) {
    const grid: Grid = { kind: "square", name: "Grid", at: [0, 0], unit: 1, cells, gaps: [], look: { dots: true, lines: "none", frame: "none" } };
    const document = new DesignDocument({ id: "test", title: "", rules: "", colours: [], grids: new Map([["g", grid]]), start: new Map(), end: new Map() });
    const field = document.fields.get("g")!;
    const typing = new Typing(document, settings);
    typing.start(field, field.lattice.cell(0, 0));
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
    expect(typing.caret?.target.place).not.toBe("g/f:2,0");
  });
});

describe.each(samples())("Typing in End on $name", (sample) => {
  const { field, start, axis } = sample;
  const { lattice } = field;
  const given = (text: string): TextMark => ({ look: { ink: "auto", size: 0.6, weight: 700, face: "book" }, text });

  /** The printed cells of the sample's line, from where it begins, and those of the line that Enter goes to. */
  const line = (() => {
    let first = start;
    for (let next = lattice.step(first, axis, -1); next && field.cells.has(next.cell); next = lattice.step(first, axis, -1)) first = next.cell;
    const cells = [first];
    for (let next = lattice.step(first, axis, 1); next && field.cells.has(next.cell); next = lattice.step(next.cell, axis, 1)) cells.push(next.cell);
    return cells;
  })();

  function end(givens: Record<Place, TextMark>, over: Partial<TextSettings> = {}) {
    const start = Object.entries(givens).map(([place, mark]): [string, Mark] => [keyOf("text", place), mark]);
    const document = new DesignDocument({ ...sample.document.toDesign(), start: new Map(start) });
    const typing = new Typing(document, { ...RUNS, ...over }, "end");
    const texts = () => Object.fromEntries([...document.marks("end")].map(([key, mark]) => [key.slice("text|".length), (mark as TextMark).text]));
    typing.click(field, line[0]!, NONE, { axis, dir: 1 });
    return { document, typing, texts };
  }

  it("goes on past the cells whose text belongs to Start, and stops at none for a small label", () => {
    const { typing, texts } = end({ [line[1]!]: given("7"), [spotName(line[2]!, 0)]: given("12") });
    typing.type("34");
    expect(texts()).toEqual({ [line[0]!]: "3", [line[2]!]: "4" });
  });

  it("writes nothing where a whole line is pasted over its givens, and a given that is corrected is corrected in End", () => {
    const words = line.map((_, i) => String((i % 9) + 1));
    const { document, typing, texts } = end({ [line[0]!]: given(words[0]!), [line[2]!]: given(words[2]!) });
    typing.paste(words.join(""));
    const added = Object.fromEntries(line.map((cell, i) => [cell, words[i]]).filter((_, i) => i !== 0 && i !== 2));
    expect(texts()).toEqual(added);
    document.edit((draft) => draft.set("start", keyOf("text", line[2]!), given("8")));
    expect(texts()).toEqual(added);
  });

  it("goes past a line that Start has filled, and stays where nothing is left", () => {
    const below = new Typing(new DesignDocument(sample.document.toDesign()), RUNS);
    const places = [line[0]!];
    below.click(field, line[0]!, NONE, { axis, dir: 1 });
    for (let key = 0; key < 2; key++) {
      below.key("Enter", false);
      places.push(below.caret!.target.place);
    }
    const [, second, third] = places;
    if (second === third) return;
    const full = [second!];
    for (let next = lattice.step(second!, axis, 1); next && field.cells.has(next.cell); next = lattice.step(next.cell, axis, 1)) full.push(next.cell);
    const { typing } = end(Object.fromEntries(full.map((cell) => [cell, given("1")])));
    typing.key("Enter", false);
    expect(typing.caret!.target.place).toBe(third);
    const all = end(Object.fromEntries([...field.cells].map((cell) => [cell, given("1")])));
    all.typing.type("2");
    expect(all.typing.caret!.target.place).toBe(line[0]);
  });
});

describe("Typing clues in End", () => {
  it("leaves the clues of Start where they are, and goes on to the slots without one", () => {
    const design = newDesign({ kind: "square", columns: 3, rows: 3 }, undefined, { sides: [{ axis: "x", end: "start" }], slots: 3 });
    const clue: TextMark = { look: { ink: "auto", size: 0.5, weight: 400, face: "sans" }, text: "2" };
    const [block] = [...design.grids.keys()].filter((id) => id.includes("."));
    for (const key of [`text|${block}/f:0;0`, `text|${block}/f:0;1`]) design.start.set(key, clue);
    const document = new DesignDocument(design);
    const before = [...document.marks("start")];
    const typing = new Typing(document, RUNS, "end");
    const field = document.fields.get(block!)!;
    expect(field.block!.shifts).toBe(true);
    typing.start(field, `${block}/f:0;2`);
    typing.type("45");
    typing.key("Backspace", false);
    typing.end();
    expect([...document.marks("start")]).toEqual(before);
    expect([...document.marks("end").keys()]).toEqual([`text|${block}/f:0;2`]);
    expect(document.fields.get(block!)!.block!.depth).toBe(3);
  });
});
