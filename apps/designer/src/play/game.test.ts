import { describe, expect, it } from "vitest";
import { keyOf, type Key, type Mark, type TextMark } from "../document/design";
import { DesignDocument } from "../document/document";
import { newDesign } from "../document/newDesign";
import { writeDesign } from "../document/writeFile";
import { centres, lineOf, samples } from "../testing/kinds";
import { example } from "../testing/pictures";
import { answerRows } from "../help/answerRows";
import { Game } from "./game";
import { answerText, extraMarks, keypadFor, matches, propose } from "./proposal";

const text = (value: string): TextMark => ({ text: value, look: { ink: "auto", weight: 400, size: 0.6, face: "sans" } });
function puzzle(...values: string[]) {
  const design = newDesign({ kind: "square", columns: 4, rows: 1 });
  values.forEach((value, i) => design.end.set(`text|g1/f:${i},0`, text(value)));
  return new DesignDocument(design);
}
const play = (document: DesignDocument) => new Game(document, propose(document));

describe("proposing Write", () => {
  it("offers spare digit keys for symbols without shadowing digits, spaces or letters", () => {
    expect([...keypadFor(["★", "1", "x", "é", " ", "🜂", "3"]).shortcuts]).toEqual([["★", "2"], ["🜂", "4"]]);
    expect(keypadFor([..."★0123456789"]).shortcuts.size).toBe(0);
  });

  it.each([
    ["binary-strip", "0123456789", 7, 0],
    ["four-elements", "🜁🜂🜃🜄", 6, 0],
    ["skyline", "123456789", 0, 0],
    ["gutter-inequalities", "123456789", 0, 0],
    ["two-cage-styles", "123456789", 0, 0],
    ["shaded-latin-square", "123456789", 4, 0],
    ["diagonal-sums", "123456789", 0, 17],
    ["crowded-board", "123456789", 0, 0],
    ["two-grids", "123456789", 6, 0],
  ] as const)("%s offers its choices in order, wherever they were used", (name, choices, given, skip) => {
    const document = example(name);
    const proposal = propose(document);
    const tool = proposal.write!;
    expect(tool.choices.join("")).toBe(choices);
    expect(tool.given.size).toBe(given);
    expect(tool.skip.size).toBe(skip);
    expect(tool.long).toBe(false);
    expect(tool.grids).toEqual(name === "two-grids" ? ["g1", "g2"] : ["g1"]);
    expect(matches(proposal, document.marks("end"))).toBe(true);
    const game = new Game(document, proposal);
    for (let i = 0; i < proposal.total; i++) {
      game.nextEmpty();
      game.type(proposal.answer.get(game.cursor!)!);
    }
    game.check();
    expect(game.result).toBe("match");
  });

  it("keeps all cells of a look open when any one takes an answer", () => {
    const doc = puzzle("1");
    doc.edit((draft) => {
      for (let x = 0; x < 4; x++) draft.set("start", `fill|g1/f:${x},0`, { look: { paint: "#111111" } });
    });
    expect(propose(doc).write!.skip.size).toBe(0);
  });

  it.each([
    ["0", "1", false, "0123456789", "0"],
    ["10", "12", true, "0123456789", "10"],
    // Where every cell gets one digit, 10 is none that the player could enter.
    ["10", "1", false, "123456789", undefined],
    // Beside letters, a 0 says something else.
    ["0", "A", false, "ABCDEFGHIJKLMNOPQRSTUVWXYZ", undefined],
  ])("reads a printed %s as what a player enters, or as a part of the drawing, when End has %s", (printed, entered, long, choices, given) => {
    const doc = puzzle(entered);
    doc.edit((draft) => { draft.set("start", "text|g1/f:1,0", text(printed)); });
    const { write } = propose(doc);
    expect(write!.long).toBe(long);
    expect(write!.choices.join("")).toBe(choices);
    expect(write!.given.get("g1/f:1,0")).toBe(given);
  });

  it("counts a given put under an answer once, and reports conflicts, unseen places and extra texts", () => {
    const doc = puzzle("5", "2");
    doc.edit((draft) => {
      draft.set("start", "text|g1/f:0,0", text("5"));
      draft.set("start", "text|g1/f:1,0", text("6"));
      draft.set("end", "text|g1/f:2,0", text("3"));
      draft.set("end", "text|g1/f:2,0~1", text("4"));
      draft.set("end", "text|g1/f:4,0", text("A"));
      draft.set("end", "text|g1/f:3,0#0", text("1"));
    });
    const proposal = propose(doc);
    expect(proposal.total).toBe(5);
    expect([...proposal.missing.values()].flat().sort()).toEqual(["text|g1/f:1,0", "text|g1/f:2,0~1", "text|g1/f:3,0#0", "text|g1/f:4,0"]);
    expect(proposal.write!.choices.join("")).toBe("123456789");
    const game = play(doc);
    game.nextEmpty();
    expect(game.cursor).toBe("g1/f:2,0");
    game.type("3");
    game.check();
    expect(game.result).toBe("nothing");
  });

  it("never solves a puzzle with no answer tools", () => {
    for (const doc of [puzzle(), puzzle(" ")]) {
      const game = play(doc);
      game.tellWhenSolved(true);
      expect(game.result).toBeNull();
      game.check();
      expect(game.result).toBe("nothing");
    }
  });
});

describe("comparing the whole answer", () => {
  it.each([
    ["é", " e\u0301\u200b ", true], ["A1", "Ａ１", true], ["🗺️", "🗺", true],
    ["0", "", false], ["07", "7", false], ["a", "A", false], ["①", "1", false],
  ] as const)("%s and %s", (a, b, same) => {
    for (const [left, right] of [[a, b], [b, a]] as const) {
      expect(answerText(left) === answerText(right)).toBe(same);
      if (!left) continue;
      const mark = text(right);
      mark.look = { ...mark.look, face: "book", ink: "#bc1234" };
      const proposal = propose(puzzle(left));
      const marks = new Map([["text|g1/f:0,0", mark]]);
      expect(matches(proposal, marks)).toBe(same);
      expect(extraMarks(proposal, marks).size).toBe(same || !right ? 0 : 1);
    }
  });

  it.each(["binary-strip", "four-elements"])("%s needs every character but ignores its look", (name) => {
    const doc = example(name);
    const proposal = propose(doc);
    const [key, mark] = [...doc.marks("end")].find(([, m]) => "text" in m && (name !== "binary-strip" || m.text === "0"))!;
    const changed = new Map(doc.marks("end"));
    const value = (mark as TextMark).text;
    const restyled = text(value);
    restyled.look.face = "book";
    changed.set(key, restyled);
    expect(matches(proposal, changed)).toBe(true);
    expect(extraMarks(proposal, changed).size).toBe(0);
    if (name === "binary-strip") changed.delete(key);
    else changed.set(key, text(proposal.write!.choices.find((choice) => choice !== value)!));
    expect(matches(proposal, changed)).toBe(false);
    expect([...extraMarks(proposal, changed)]).toEqual(name === "binary-strip" ? [] : [key]);
  });

  it("treats a cleared cell just like one never touched", () => {
    const game = play(puzzle("3"));
    game.nextEmpty();
    game.type("3");
    game.arrow("ArrowRight", false);
    expect(matches(game.proposal, game.marks)).toBe(true);
    game.type("3");
    expect(matches(game.proposal, game.marks)).toBe(false);
    game.clear();
    expect(matches(game.proposal, game.marks)).toBe(true);
    expect(extraMarks(game.proposal, game.marks).size).toBe(0);
  });

  it("compares extras too, and only announces a match on request", () => {
    const game = play(puzzle("0"));
    game.nextEmpty();
    game.type("0");
    expect(game.result).toBeNull();
    game.tellWhenSolved(true);
    expect(game.result).toBe("match");
    game.nextEmpty();
    game.type("1");
    expect(game.result).toBeNull();
    game.check();
    expect(game.result).toBe("different");
    game.type("1");
    expect(game.result).toBe("match");
    game.history("restart");
    expect(game.result).toBeNull();
    game.history("undo");
    expect(game.result).toBe("match");
    game.history("redo");
    expect(game.marks.size).toBe(0);
  });

  it("continues in either direction when Tab leaves a given", () => {
    const doc = puzzle("1", "2", "3");
    doc.edit((draft) => draft.set("start", "text|g1/f:1,0", text("2")));
    const game = play(doc);
    game.nextEmpty();
    game.arrow("ArrowRight", false);
    game.nextEmpty();
    expect(game.cursor).toBe("g1/f:2,0");
    game.arrow("ArrowLeft", false);
    game.nextEmpty(true);
    expect(game.cursor).toBe("g1/f:0,0");
  });

  it("extends with Shift across a given, and letters never fall through to design shortcuts", () => {
    const doc = puzzle("X", "A", "X");
    doc.edit((draft) => draft.set("start", "text|g1/f:1,0", text("A")));
    const game = play(doc);
    game.nextEmpty();
    game.arrow("ArrowRight", true);
    game.arrow("ArrowRight", true);
    game.setMode("Answer");
    game.type("x");
    expect(game.marks.size).toBe(2);
    game.check();
    expect(game.result).toBe("match");
    game.arrow("ArrowLeft", false);
    game.type("z");
    expect(game.result).toBe("match");
    game.arrow("ArrowLeft", false);
    game.clear();
    expect(game.marks.size).toBe(1);
  });

  it("long text grows until the cursor moves and Backspace removes one whole character", () => {
    const game = play(puzzle("11", "🜄"));
    game.nextEmpty();
    game.type("1");
    game.type("1");
    game.nextEmpty();
    game.type("🜄");
    game.type("🜄");
    game.clear(true);
    game.check();
    expect(game.result).toBe("match");
    game.arrow("ArrowLeft", false);
    game.type("1");
    expect(game.text(game.cursor!)).toBe("1");
    game.clear();
    expect(game.text(game.cursor!)).toBe("");
  });

  it.each([["a", "A", "a"], ["A", "a", "A"], ["aA", "A", "A"], ["aA", "a", "a"]])("uses the keypad case for answers and notes on %s with %s", (keys, typed, expected) => {
    const game = play(puzzle(...keys));
    game.nextEmpty();
    const cell = game.cursor!;
    game.type(typed, "Corner");
    game.type(typed, "Centre");
    expect(game.sheet.notes.get(cell)).toMatchObject({ corner: [expected], centre: [expected] });
    game.type(typed);
    expect(game.text(cell)).toBe(expected);
  });

  it.each(["🜁", "11"])("runs every Show me row with %s", (value) => {
    const rows = answerRows(propose(puzzle(value)).write!);
    expect(rows.map((row) => row.pictures.length)).toEqual([2, 2, 2, value === "11" ? 4 : 3, 3, 3, 4, 4, 3, 2, 2, 2, 3]);
    const key = value === "11" ? "1" : value;
    const words = (marks: ReadonlyMap<Key, Mark>) => [...marks.values()].map((mark) => (mark as TextMark).text);
    expect(rows.map((row) => words(row.marks))).toEqual([[key], [key, key], [], value === "11" ? [key] : [], [], [], [], [], [], [], [], [], []]);
    expect(rows[2]!.selected).toHaveLength(2);
    expect(rows[5]!.pictures[1]!.keys).toEqual(["Shift"]);
    expect(rows[10]!.selected).toHaveLength(0);
    expect(rows[11]!.selected).toHaveLength(0);
    expect(rows[12]!.pictures[2]!.shapes.some((shape) => shape.attributes["data-guide"] === "matching")).toBe(true);
  });
});

it.each(samples())("selects, writes, erases, backs up and cancels on $name", (sample) => {
  const { field, document } = sample;
  const before = writeDesign(document.toDesign());
  // Drawing can continue a slot beyond a clue block. Playing takes only its printed slots.
  const line = lineOf(sample, 3);
  if (!field.cells.has(line[2]!)) {
    expect(field.block).toBeDefined();
    line.unshift(field.lattice.step(sample.start, sample.axis, -1)!.cell);
  }
  const cells = line.slice(0, 3);
  const [a, b, c] = centres(sample, cells);
  // The test-only stacked lattice, like any new grid, supplies the field to the same stroke.
  const proposal = propose(puzzle("1"));
  proposal.write!.grids = [field.id];
  const game = new Game(document, proposal);
  if (line.length === 4) expect(game.drag(field, centres(sample, line)[3]!, false, false)).toBeNull();
  const drag = game.drag(field, a!, false, false)!;
  drag.move(c!);
  drag.move(b!);
  drag.finish();
  expect(game.selected).toEqual(cells.slice(0, 2));
  game.drag(field, c!, false, true)!.finish();
  game.setMode("Answer");
  game.type("1");
  expect(game.marks.size).toBe(3);
  const erase = game.drag(field, a!, true, false)!;
  erase.move(c!);
  erase.move(b!);
  erase.finish();
  expect([...game.marks.keys()]).toEqual([keyOf("text", cells[2]!)]);
  game.history("undo");
  const cancel = game.drag(field, a!, true, false)!;
  cancel.move(c!);
  cancel.finish(true);
  expect(game.marks.size).toBe(3);
  game.history("undo");
  expect(game.marks.size).toBe(0);
  expect(writeDesign(document.toDesign())).toBe(before);
});
