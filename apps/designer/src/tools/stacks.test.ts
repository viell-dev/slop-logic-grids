/** Typing clues that make room: from the grid or from any slot further out, on each side of squares and triangles. */
import { describe, expect, it } from "vitest";
import { BARE } from "../document/clueBlocks";
import { keyOf, type ClueBlock, type Grid, type GridEntry, type Ink, type Mark, type SymbolMark, type TextMark } from "../document/design";
import { DesignDocument } from "../document/document";
import { hexagon, rectangle } from "../document/newDesign";
import { hiddenClues } from "../document/reshape";
import { reachOf } from "../document/stacks";
import { spokeName, spotName, type Place } from "../geometry/names";
import { centreOf } from "../geometry/shape";
import { chance } from "../testing/kinds";
import { closeClueGaps, makeRoom } from "../ui/gridEdits";
import { firstWay } from "./places";
import { textTool, type TextSettings } from "./text";
import { NO_KEYS, type Ground } from "./tool";
import { TextPress, Typing } from "./typing";

/** Longer text that continues, as the clue tools have it, and one character per place. */
const CLUES: TextSettings = { ink: "auto", size: 0.5, weight: 400, face: "sans", lands: "cell", turn: 0, single: false, continues: true };
const SINGLE: TextSettings = { ...CLUES, single: true };
/** Clues that fill their whole slot, as those of Picture clues do. */
const TILES: TextSettings = { ...CLUES, backing: "place", backingPaint: "#c8452f" };
const NONE = { alt: false, ctrl: false };
const KEY = /^(Enter|Escape|Tab|Backspace|Delete|Arrow\w+)$/;

const grid = (over: Partial<Grid>): Grid =>
  ({ kind: "square", name: "Grid", at: [0, 0], unit: 1, cells: rectangle(4, 4), gaps: [], look: { dots: true, lines: "none", frame: "none" }, ...over });
const block = (axis: string, end: "start" | "end", over: Partial<ClueBlock> = {}): ClueBlock =>
  ({ kind: "clues", name: "Clues", of: "g", axis, end, depth: 1, slot: 1, gap: 0.12, shifts: true, look: BARE, ...over });

/** A design with a clue block `c`, and typing in it. */
function sheet(clues: ClueBlock, over: Partial<Grid> = {}, settings = CLUES, more: Record<string, GridEntry> = {}) {
  const grids = new Map<string, GridEntry>(Object.entries({ g: grid(over), ...more, c: clues }));
  const document = new DesignDocument({ id: "test", title: "", rules: "", colours: [], grids, start: new Map(), end: new Map() });
  const own = { ...settings };
  const typing = new Typing(document, own);
  const tool = textTool(own);
  const field = () => document.fields.get("c")!;
  const slot = (line: number, at: number): Place => field().lattice.cell(line, at);
  const ground = (): Ground => ({ document, drawing: "start", field: field() });
  /** The lines that have a stack, in the order that Enter goes. */
  const { lines } = field().clues!;
  return {
    document, settings: own, typing, field, slot, lines,
    depth: () => field().block!.depth,
    click: (line: number, at: number) => typing.click(field(), slot(line, at), NONE),
    /** Where Text lands on a slot, and a press of it there. */
    aim: (line: number, at: number) => tool.aim(ground(), centreOf(field().lattice, slot(line, at)), NO_KEYS),
    press: (line: number, at: number) => new TextPress(typing, tool, ground(), centreOf(field().lattice, slot(line, at)), NO_KEYS).release(),
    /** The caret's slot, counted from the grid. */
    caret: () => typing.caret && field().lattice.position(typing.caret.target.place),
    /** The clues of a line from the grid outward, with a dash for an empty slot between them and a dot for a clue without a number. */
    stack: (line: number) => Array.from({ length: reachOf(document, field(), line) }, (_, at) => {
      const [key] = document.at("start", "text", slot(line, at));
      return key ? (document.get("start", key) as TextMark).text || "·" : "-";
    }).join(" "),
    put: (key: string, mark: Mark, drawing: "start" | "end" = "start") => document.edit((draft) => draft.set(drawing, key, mark)),
    /** Types words, and presses the keys that are given by their names. */
    type(...keys: string[]) {
      for (const key of keys) {
        if (key === "Space") typing.key(" ", false);
        else if (KEY.test(key)) typing.key(key, false);
        else if (typing.single) typing.type(key);
        else for (const character of key) typing.show(typing.text + character);
      }
    },
  };
}

const triangles: Partial<Grid> = { kind: "triangle", cells: hexagon(2) };
/** Every side that clues can stand on, and whether they are read toward the grid there. */
const SIDES: { name: string; clues: ClueBlock; over: Partial<Grid>; toward: boolean }[] = [
  { name: "above squares", clues: block("y", "start"), over: {}, toward: true },
  { name: "to the left of squares", clues: block("x", "start"), over: {}, toward: true },
  { name: "below squares", clues: block("y", "end"), over: {}, toward: false },
  { name: "to the right of squares", clues: block("x", "end"), over: {}, toward: false },
  { name: "to the left of triangles", clues: block("r", "start"), over: triangles, toward: true },
  { name: "to the right of triangles", clues: block("r", "end"), over: triangles, toward: false },
  { name: "at the upper right of triangles", clues: block("s", "end"), over: triangles, toward: true },
  { name: "at the lower right of triangles", clues: block("q", "end"), over: triangles, toward: false },
];

describe.each(SIDES)("Clues $name", ({ clues, over, toward }) => {
  const open = (settings = CLUES, more: Partial<ClueBlock> = {}) => sheet({ ...clues, ...more }, over, settings);
  /** The clues as they are read, written from the grid outward. */
  const read = (...words: string[]) => (toward ? words.toReversed() : words).join(" ");
  /** One of them, by its place in reading order among so many, as its slot. */
  const nth = (i: number, of: number) => (toward ? of - 1 - i : i);

  it("go on with Enter to the row below, and to the column or strip on the right", () => {
    const { field } = open();
    const { rims } = field().clues!;
    const [[first], [last]] = [rims[0]!, rims.at(-1)!];
    const way = clues.axis === "x" || clues.axis === "r" ? 1 : 0;
    expect(last[way]).toBeGreaterThan(first[way] + 1);
  });

  it("are typed in reading order, end against the grid, and make the block deeper when a line needs it", () => {
    const { typing, type, stack, lines, click, depth, caret } = open();
    click(lines[0]!, 0);
    expect(typing.caret!.way).toEqual(firstWay(typing.caret!.field.lattice));
    type("3", "Space", "1", "Space", "12", "Enter", "2", "Enter", "Enter", "4", "Enter");
    expect(lines.slice(0, 4).map(stack)).toEqual([read("3", "1", "12"), "2", "", "4"]);
    expect(depth()).toBe(3);
    // A line begins with its first clue, which typing replaces, and Space goes on to the one after it.
    click(lines[0]!, nth(0, 3));
    type("5", "Space", "6", "Escape");
    expect(stack(lines[0]!)).toBe(read("5", "6", "12"));
    click(lines[1]!, 0);
    type("2", "Space", "7", "Space", "8", "Escape");
    click(lines[0]!, nth(2, 3));
    type("Enter");
    expect(caret()).toEqual({ line: lines[1], at: nth(0, 3) });
  });

  it("are typed from as many slots out as there are clues without any of them moving, and the next line begins as far out", () => {
    for (const settings of [CLUES, SINGLE, TILES]) {
      const { type, stack, lines, click, slot, document, depth, caret } = open(settings, { depth: 3 });
      const [line, other, third] = lines as [number, number, number];
      click(line, nth(0, 3));
      type("3");
      for (const key of ["Space", "1", "Space", "2"]) {
        // With one character to a slot the caret goes on by itself.
        if (key !== "Space" || !settings.single) type(key);
        expect((document.get("start", keyOf("text", slot(line, nth(0, 3)))) as TextMark).text).toBe("3");
      }
      type("Enter");
      expect([stack(line), depth(), caret()]).toEqual([read("3", "1", "2"), 3, { line: other, at: nth(0, 3) }]);
      // Fewer clues leave a gap where clues are read toward the grid, and one more than there are slots moves the others out.
      type("4", "Enter");
      expect([stack(other), caret()]).toEqual([toward ? "- - 4" : "4", { line: third, at: nth(0, 3) }]);
      type("5", ...(settings.single ? ["6", "7", "8"] : ["Space", "6", "Space", "7", "Space", "8"]), "Escape");
      expect([stack(third), depth()]).toEqual([read("5", "6", "7", "8"), 4]);
      // A line that has clues begins with its first one, and the line after it as far out as the first began.
      click(lines[3]!, nth(0, 3));
      type("Escape");
      click(line, nth(0, 3));
      type("Enter");
      expect(caret()).toEqual({ line: other, at: nth(0, 3) });
      type("Enter");
      expect(caret()).toEqual({ line: third, at: nth(0, 4) });
      type("Enter");
      expect(caret()).toEqual({ line: lines[3], at: nth(0, 3) });
    }
  });

  it("can be put in any slot one by one, also without Continue, and leave gaps", () => {
    const { document, type, stack, lines: [line], click, depth, typing, caret } = open({ ...CLUES, continues: false }, { depth: 4 });
    for (const [at, word] of [[3, "1"], [1, "2"]] as const) {
      click(line!, at);
      type(word);
    }
    type("Enter");
    expect([stack(line!), depth(), typing.caret]).toEqual(["- 2 - 1", 4, null]);
    const close = () => closeClueGaps("c")(document, document.fields.get("g")!);
    expect(close()).toBe("Gaps closed");
    expect(stack(line!)).toBe("2 1");
    expect(close()).toBe("There are no gaps between these clues");
    document.undo();
    expect(stack(line!)).toBe("- 2 - 1");
    // Only the clues up to the next empty slot move when one is deleted.
    click(line!, 1);
    type("Delete");
    expect([stack(line!), caret()]).toEqual(["- - - 1", { line, at: 1 }]);
  });

  it("are passed with Space in an empty slot, as long as the block has another, and Backspace goes back to the clue before", () => {
    const { type, stack, lines: [line], click, caret, depth } = open(CLUES, { depth: 4 });
    const at = (i: number) => ({ line, at: nth(i, 4) });
    click(line!, nth(0, 4));
    type("Space", "3", "Space", "Space");
    expect(caret()).toEqual(at(3));
    type("Space", "Space");
    expect([stack(line!), caret(), depth()]).toEqual([toward ? "- - 3" : "- 3", at(3), 4]);
    type("Backspace");
    expect(caret()).toEqual(at(1));
    type("Backspace", "Backspace");
    expect([stack(line!), caret()]).toEqual(["", at(1)]);
  });

  it("are one step to undo each, with the slot that a clue has got", () => {
    const { document, type, stack, lines: [line], click, depth } = open();
    click(line!, 0);
    type("3", "Space", "1", "Space", "2", "Escape");
    const steps = [[read("3", "1", "2"), 3], [read("3", "1"), 2], ["3", 1], ["", 1]];
    for (const [i, step] of steps.entries()) {
      expect([stack(line!), depth(), document.canUndo]).toEqual([...step, i < 3]);
      document.undo();
    }
    for (const step of steps.toReversed().slice(1)) {
      document.redo();
      expect([stack(line!), depth()]).toEqual(step);
    }
  });

  it("show a slot for the next clue after Space, which closes again when nothing is typed in it", () => {
    for (const leave of ["Escape", "Enter", "Backspace"]) {
      const { type, stack, lines: [line, next], click, depth, caret, document } = open();
      click(line!, 0);
      type("3", "Space");
      expect([stack(line!), depth(), caret()]).toEqual([toward ? "- 3" : "3", 2, { line, at: nth(1, 2) }]);
      // Another Space finds it empty, and stays.
      type("Space", leave);
      expect([stack(line!), depth()]).toEqual(["3", 1]);
      expect(caret()).toEqual({ Escape: null, Enter: { line: next, at: 0 }, Backspace: { line, at: 0 } }[leave]);
      document.undo();
      expect([stack(line!), document.canUndo]).toEqual(["", false]);
    }
  });

  it.each([["in longer text", TILES], ["with one character to a slot", { ...TILES, single: true }]])("need no number %s where they fill their slot", (_, settings) => {
    const { document, type, stack, lines, click, depth, caret } = open(settings);
    const [line, other, third] = lines as [number, number, number];
    click(line, 0);
    // Space after a number goes on, and in the slot that is still empty it leaves the paint alone. The last one is not needed.
    type("3", "Space", "Space", "2", "Space", "Enter");
    expect([stack(line), caret()]).toEqual([read("3", "·", "2"), { line: other, at: 0 }]);
    type("Space", "Space", "Enter", "Enter");
    expect([stack(other), stack(third), depth()]).toEqual(["· ·", "", 3]);
    document.undo();
    expect(stack(other)).toBe("·");
    document.undo();
    // Backspace takes it away like any other, and a number can be typed over it.
    click(line, nth(1, 3));
    type("Backspace", "Escape");
    expect(stack(line)).toBe(read("3", "2"));
    document.undo();
    click(line, nth(1, 3));
    type("7", "Escape");
    expect(stack(line)).toBe(read("3", "7", "2"));
  });

  it("lose only their number when it is edited away, where they fill their slot, and go with one more Backspace", () => {
    const { document, type, stack, lines: [line], click, typing, field, slot } = open(TILES);
    click(line!, 0);
    type("3", "Space", "1", "Escape");
    const clue = slot(line!, nth(1, 2));
    const edit = () => {
      typing.edit(field(), clue, keyOf("text", clue));
      typing.show("");
    };
    edit();
    expect(stack(line!)).toBe(read("3", "·"));
    type("Escape");
    expect(stack(line!)).toBe(read("3", "·"));
    document.undo();
    edit();
    type("Backspace", "Escape");
    expect(stack(line!)).toBe("3");
    document.undo();
    expect(stack(line!)).toBe(read("3", "1"));
    // A double click on a clue without a number leaves it as it is, and what is typed there becomes its number.
    edit();
    type("Escape");
    typing.edit(field(), clue, keyOf("text", clue));
    type("Escape");
    expect(stack(line!)).toBe(read("3", "·"));
    typing.edit(field(), clue, keyOf("text", clue));
    typing.show("2");
    type("Escape");
    expect(stack(line!)).toBe(read("3", "2"));
  });

  it("with one character to a slot are taken back one by one, also those without a number", () => {
    const { type, stack, lines: [line], click } = open({ ...TILES, single: true });
    click(line!, 0);
    // The slot where the caret waits is open at the grid, where clues are read toward it.
    const waits = toward ? ["-"] : [];
    type("3", "Space", "Space", "Space");
    expect(stack(line!)).toBe([...waits, read("3", "·", "·")].join(" "));
    type("Backspace");
    expect(stack(line!)).toBe([...waits, read("3", "·")].join(" "));
    type("Backspace");
    expect(stack(line!)).toBe([...waits, "3"].join(" "));
  });

  it("are left by an arrow for the clue that lies that way, where it is once the open slot has closed", () => {
    const { type, stack, lines: [line], click, typing, caret } = open();
    click(line!, 0);
    type("3", "Space", "1", "Space");
    // Back along the line, against the way that clues are read.
    const { way, field } = typing.caret!;
    const back = field.lattice.heading(way.axis).map((part) => Math.round(part * -way.dir * 10) / 10) as [number, number];
    type(Math.abs(back[0]) >= Math.abs(back[1]) ? (back[0] < 0 ? "ArrowLeft" : "ArrowRight") : back[1] < 0 ? "ArrowUp" : "ArrowDown");
    expect([stack(line!), caret()]).toEqual([read("3", "1"), { line, at: nth(1, 2) }]);
  });

  it("are typed one character to a slot as well, where a character makes the block deeper and the caret alone does not", () => {
    const { type, stack, lines, click, depth } = open(SINGLE);
    const line = lines[0]!;
    click(line, 0);
    type("3");
    expect(depth()).toBe(1);
    type("12");
    expect([stack(line), depth()]).toEqual([read("3", "1", "2"), 3]);
    // Backspace takes them back one by one, and another can be typed there.
    type("Backspace", "Backspace", "7", "Enter", "4", "Backspace", "5", "Escape");
    expect(lines.slice(0, 2).map(stack)).toEqual([read("3", "7"), "5"]);
    click(line, nth(1, 2));
    type("Space", "8", "9", "Backspace", "Backspace", "Backspace", "Escape");
    expect(stack(line)).toBe(read("3", "7"));
  });

  it("close up when one is deleted, and another can be typed there as long as the caret stays", () => {
    const { document, typing, type, stack, lines: [line], click, slot, field, caret } = open();
    click(line!, 0);
    type("1", "Space", "2", "Space", "3", "Escape");
    click(line!, 1);
    type("Delete");
    expect([stack(line!), caret()]).toEqual([toward ? "3 - 1" : "1 - 3", { line, at: 1 }]);
    type("Delete", "9", "Escape");
    expect(stack(line!)).toBe(read("1", "9", "3"));
    for (const at of [1, 1, 0]) {
      click(line!, at);
      type("Backspace", "Escape");
    }
    expect(stack(line!)).toBe("");
    for (let i = 0; i < 3; i++) document.undo();
    expect(stack(line!)).toBe(read("1", "9", "3"));
    // An edited clue that loses all its text goes in the same way, by a key as well as by a click elsewhere.
    for (const leave of [() => type("Backspace", "Escape"), () => typing.press(field(), null)]) {
      typing.edit(field(), slot(line!, 1));
      typing.show("");
      leave();
      expect(stack(line!)).toBe(read("1", "3"));
      document.undo();
    }
  });

  it("let a click land on the slot it is on, and on the one just beyond the block", () => {
    const { type, stack, lines, press, aim, slot, depth, caret } = open();
    const [line, other] = lines as [number, number];
    press(line, 0);
    type("1", "Escape");
    press(line, 1);
    expect(caret()).toEqual({ line, at: 1 });
    expect(depth()).toBe(1);
    type("2");
    expect([stack(line), depth()]).toEqual(["1 2", 2]);
    expect(aim(other, 2)).toBe(slot(other, 2));
    press(other, 1);
    expect(caret()).toEqual({ line: other, at: 1 });
    // Nothing typed leaves the block as deep as it was.
    press(line, 2);
    type("Escape");
    expect(depth()).toBe(2);
  });

  it("keep the open slot while another clue of the line is clicked, so that a double click hits the same clue twice", () => {
    const { typing, type, stack, lines: [line], click, press, field, slot, caret } = open();
    click(line!, 0);
    type("35", "Space");
    const at = toward ? 1 : 0;
    for (let i = 0; i < 2; i++) {
      press(line!, at);
      expect([stack(line!), caret()]).toEqual([toward ? "- 35" : "35", { line, at }]);
    }
    typing.edit(field(), slot(line!, at), keyOf("text", slot(line!, at)));
    expect([typing.text, stack(line!)]).toEqual(["35", "35"]);
    typing.show("34");
    type("Escape");
    expect(stack(line!)).toBe("34");
    // A click back into the open slot goes on there, and a key on the other clue closes it.
    click(line!, 0);
    type("Space");
    press(line!, at);
    press(line!, nth(1, 2));
    type("1", "Escape");
    expect(stack(line!)).toBe(read("34", "1"));
    click(line!, nth(1, 2));
    type("Space");
    press(line!, toward ? 2 : 0);
    type("2", "Escape");
    expect(stack(line!)).toBe(read("2", "1"));
  });

  it("go on behind the last clue after the keyboard was elsewhere, with the look that Text has then", () => {
    const { document, settings, typing, type, stack, lines: [line], click, slot, depth } = open();
    click(line!, 0);
    type("3", "Space");
    typing.write();
    expect(depth()).toBe(1);
    const red: Ink = "#c8452f";
    settings.ink = red;
    type("1");
    typing.write();
    type("2", "Escape");
    expect(stack(line!)).toBe(read("3", "1", "2"));
    const inks = [0, 1, 2].map((i) => (document.get("start", keyOf("text", slot(line!, nth(i, 3)))) as TextMark).look.ink);
    expect(inks).toEqual(["auto", red, red]);
  });

  it("are pasted as a list, a line of text to each line, in one step", () => {
    for (const [settings, list, from] of [[CLUES, "3 1 12\r\n\r\n1  2\r\n", 0], [CLUES, "3\t1\t12\n\n1\t2", 1], [SINGLE, "316\n\n1 2", 1]] as const) {
      const { document, typing, type, stack, lines, click } = open(settings);
      // However far out the caret is, a list ends against the grid.
      click(lines[0]!, from);
      expect(typing.spreads(list)).toBe(true);
      typing.paste(list);
      const long = read("3", "1", settings.single ? "6" : "12");
      expect(lines.slice(0, 3).map(stack)).toEqual([long, "", read("1", "2")]);
      type("4", "Escape");
      expect(stack(lines[2]!)).toBe(read("1", "2", "4"));
      document.undo();
      document.undo();
      expect(document.canUndo).toBe(false);
      // Behind a clue that is there a paste goes on with the next one.
      click(lines[0]!, 0);
      type("7");
      typing.paste("8 9");
      expect(stack(lines[0]!)).toBe(read("7", "8", "9"));
    }
    // One line of clues begins at the caret, as they do when they are typed.
    const { typing, stack, lines: [line], click } = open(CLUES, { depth: 4 });
    click(line!, nth(1, 4));
    typing.paste("5 6");
    expect(stack(line!)).toBe(toward ? "- 6 5" : "- 5 6");
  });

  it("stay where they are while they make no room", () => {
    const { document, type, stack, lines: [line], click, depth, field } = open(CLUES, { depth: 3, shifts: false });
    click(line!, nth(0, 3));
    type("3", "Space", "Space", "1", "Space");
    expect([stack(line!), depth()]).toEqual([toward ? "1 - 3" : "3 - 1", 3]);
    click(line!, nth(0, 3));
    type("Delete", "Escape");
    expect(stack(line!)).toBe(toward ? "1" : "- - 1");
    expect(makeRoom("c", true)(document, document.fields.get("g")!)).toBe("Clues make room as you type");
    expect([stack(line!), field().block!.shifts]).toEqual([toward ? "1" : "- - 1", true]);
  });

  it("are the same again after any typing is undone", () => {
    const keys = ["1", "2", "34", "Space", "Space", "Enter", "Tab", "Backspace", "Delete", "Escape", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];
    for (let seed = 1; seed <= 12; seed++) {
      const random = chance(seed);
      const pick = (count: number) => Math.floor(random() * count);
      const { document, typing, type, stack, lines, press, depth, field, slot } = open([CLUES, SINGLE, TILES, { ...TILES, single: true }][seed % 4]!);
      const before = document.toDesign();
      const pressed: string[] = [];
      for (let i = 0; i < 60; i++) {
        const way = random();
        if (way < 0.2 || !typing.caret) {
          const [line, at] = [lines[pick(3)]!, pick(depth() + 1)];
          pressed.push(`${line};${at}`);
          press(line, at);
        } else if (way < 0.25) typing.write();
        else if (way < 0.3) typing.paste(["5 6\n7", "\n5\t6", " ", "\t8"][pick(4)]!);
        else {
          pressed.push(keys[pick(keys.length)]!);
          type(pressed.at(-1)!);
        }
        if (typing.caret) expect(typing.caret.field, pressed.join(" ")).toBe(field());
      }
      typing.end();
      const after = document.toDesign();
      while (document.canUndo) document.undo();
      expect(document.toDesign().start).toEqual(before.start);
      expect(document.toDesign().grids).toEqual(before.grids);
      while (document.canRedo) document.redo();
      expect(document.toDesign().start).toEqual(after.start);
      expect(slot(lines[0]!, 0)).toBeTruthy();
    }
  });
});

describe("The slots of clues that make room", () => {
  const symbol: SymbolMark = { look: { shape: "cross", ink: "auto", size: 0.3 } };
  const word = (text: string): TextMark => ({ look: { ink: "auto", size: 0.5, weight: 400, face: "sans" }, text });
  const painted = (paint: Ink): Mark => ({ look: { paint } });

  it("take all that is in them along, in Start and in End, and write nothing over", () => {
    const { document, type, click, put, slot } = sheet(block("y", "start", { depth: 2 }));
    const place = slot(1, 0);
    put(keyOf("text", place), word("3"));
    put(`${keyOf("text", place)}~1`, word("b"));
    put(keyOf("text", spotName(place, 1)), word("s"));
    put(keyOf("fill", place), painted("#cdc7ba"));
    put(keyOf("border", spokeName(place, 1)), { look: { ink: "auto", width: 0.02, dash: "solid" } });
    put(keyOf("symbol", place), symbol, "end");
    put(keyOf("fill", slot(1, 1)), painted("#2f6fbf"));
    click(1, 0);
    type("Space");
    type("1", "Escape");
    const keys = [...document.marks("start").keys()].toSorted();
    const out = slot(1, 1);
    expect(keys).toEqual([
      keyOf("border", spokeName(out, 1)), keyOf("fill", place), keyOf("fill", out), keyOf("text", place),
      keyOf("text", spotName(out, 1)), keyOf("text", out), `${keyOf("text", out)}~1`,
    ].toSorted());
    // The empty slot that has come in from outside has kept its paint.
    expect(document.get("start", keyOf("fill", place))).toEqual(painted("#2f6fbf"));
    expect([...document.marks("end").keys()]).toEqual([keyOf("symbol", out)]);
  });

  it("hold a clue with a symbol in them as well, and a border between two clues stays", () => {
    const { document, type, click, put, slot, field, caret, stack } = sheet(block("x", "start", { depth: 2 }));
    put(keyOf("symbol", slot(2, 0)), symbol);
    const border = keyOf("border", field().lattice.side(...(field().lattice.corners(slot(2, 0)).slice(0, 2) as [string, string]))!);
    put(border, { look: { ink: "auto", width: 0.1, dash: "solid" } });
    click(2, 1);
    expect(caret()).toEqual({ line: 2, at: 1 });
    type("4", "Space", "Space", "5", "Escape");
    expect([document.at("start", "symbol", slot(2, 1)).length, stack(2)]).toEqual([1, "5 - 4"]);
    expect(document.get("start", border)).toBeDefined();
  });

  it("get no deeper where the line has no room for that", () => {
    // The clues of the first row lie above the first column, with room for one clue in between.
    const cells: Grid["cells"] = [[0, 2, 3], [2, 0, 3]];
    const { typing, type, click, stack, depth, document, caret, field } = sheet(
      block("y", "start", { gap: 0 }), { cells }, CLUES, { left: block("x", "start", { gap: 0, depth: 2 }) },
    );
    click(0, 0);
    for (const key of ["1", "Space", "2"]) {
      type(key);
      expect([typing.full, stack(0), depth(), typing.text, caret()]).toEqual([key !== "1", "1", 1, key === "1" ? "1" : "", { line: 0, at: 0 }]);
    }
    typing.paste("2 3\n4");
    expect([typing.full, stack(0), stack(1)]).toEqual([true, "1", "4"]);
    typing.end();
    for (let i = 0; i < 2; i++) document.undo();
    expect([document.canUndo, depth()]).toEqual([false, 1]);
    // A column with more room makes every stack deeper, which hides the clue of the first until there is room again.
    click(0, 0);
    type("1", "Escape");
    click(2, 0);
    type("1", "Space", "2", "Escape");
    expect([stack(2), depth(), field().clues!.leftOut, hiddenClues(document)]).toEqual(["2 1", 2, [0, 1], 1]);
    document.undo();
    expect([depth(), stack(0), hiddenClues(document)]).toEqual([1, "1", 0]);
  });

  it("pass over lines that have no stack, with Enter and from line to line", () => {
    const { typing, type, click, caret, field } = sheet(block("x", "start"), { cells: [[0, 0, 3], [1, 0, 3], [4, 0, 3]] });
    expect(field().clues!.lines).toEqual([0, 1, 4]);
    click(0, 0);
    type("1", "Enter", "2", "Enter", "3");
    expect(caret()).toEqual({ line: 4, at: 0 });
    typing.click(field(), field().lattice.cell(0, 0), NONE, { axis: "across", dir: 1 });
    type("4", "Space", "5", "Space", "6", "Enter");
    expect(caret()).toEqual({ line: 4, at: 0 });
  });
});
