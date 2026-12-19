import { describe, expect, it } from "vitest";
import { keyOf, type Key, type LineMark, type Mark, type TextLook, type TextMark } from "../document/design";
import { DesignDocument } from "../document/document";
import { newDesign } from "../document/newDesign";
import { placedOf } from "../document/placed";
import { writeText } from "../document/texts";
import { putOn } from "../document/together";
import { toSheet } from "../geometry/fields";
import type { Place, Point } from "../geometry/names";
import { centreOf, sidesOf } from "../geometry/shape";
import { bodiesOf, overlap } from "../sheet/bodies";
import { sceneOf } from "../sheet/scene";
import { samples } from "../testing/kinds";
import { Selecting, type Held } from "./select";

const NONE: Held = { shift: false, alt: false };
/** Nothing is held while it moves. */
const LEFT = { alt: false, ctrl: false };
const SHIFT: Held = { shift: true, alt: false };
const ALT: Held = { shift: false, alt: true };
const REACH = 0.07;

const fill = (paint = "#ffcc00"): Mark => ({ look: { paint } }) as Mark;
const border = (ink = "#111111"): Mark => ({ look: { ink, width: 0.1, dash: "solid" } }) as Mark;
const text = (words: string, look: Partial<TextLook> = {}): Mark => ({ look: { ink: "auto", size: 0.6, weight: 400, face: "sans", ...look }, text: words });
const symbol = (shape = "dot", size = 0.3): Mark => ({ look: { shape, ink: "auto", size } });
const line = (runs: Place[][], ink = "#cdc7ba"): Mark => ({ look: { ink, width: 0.3, dash: "solid", ends: ["bulb", "none"] }, runs }) as Mark;
const area = (cells: Place[]): Mark => ({ look: { outline: "dashes", ink: "auto", width: 0.04 }, cells });

function sheet(marks: Record<Key, Mark>) {
  const document = new DesignDocument(newDesign({ kind: "square", columns: 6, rows: 6 }, { dots: false, lines: "solid", frame: "heavy" }, { sides: [], slots: 1 }));
  document.edit((draft) => { for (const [key, mark] of Object.entries(marks)) draft.set("start", key, mark); });
  // Marks that are drawn or opened take their numbers from the document.
  const highest = Math.max(0, ...Object.keys(marks).map((key) => Number(/\|#(\d+)$/.exec(key)?.[1] ?? 0)));
  while (highest && document.nextNumber() < highest) continue;
  const select = new Selecting(document);
  const on = (x: number, y: number) => toSheet(document.fields.get("g1")!, [x, y]);
  const click = (x: number, y: number, held = NONE) => select.press(on(x, y), REACH, held).release();
  const drag = (from: [number, number], to: [number, number], held = NONE, live: { alt?: boolean; ctrl?: boolean } = {}) => {
    const press = select.press(on(...from), REACH, held);
    const way = [0.25, 0.5, 0.75, 1].map((t): [number, number] => [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t]);
    for (const [x, y] of way) press.move(on(x, y), { alt: live.alt ?? false, ctrl: live.ctrl ?? false });
    return press;
  };
  return { document, select, on, click, drag, marks: () => Object.fromEntries(document.marks("start")) };
}
/** The cells of a sheet like these, to name their sides. */
const newDesignLattice = () => sheet({}).document.fields.get("g1")!.lattice;

/** A cell with a digit on a fill in a cage, and a thermometer through it. */
const STACK: Record<Key, Mark> = {
  "fill|g1/f:1,1": fill(), "text|g1/f:1,1": text("5"), "line|#1": line([["g1/f:1,1", "g1/f:2,1", "g1/f:3,1"]]), "area|#2": area(["g1/f:1,1", "g1/f:1,2"]),
};

describe("taking marks", () => {
  it("takes the top mark, with Alt the one below, and after the last the first again", () => {
    const { select, click } = sheet(STACK);
    const taken = () => {
      const [key] = select.keys;
      return key;
    };
    click(1.5, 1.5);
    expect(select.keys).toEqual(["text|g1/f:1,1"]);
    const below = [];
    for (let i = 0; i < 4; i++) {
      click(1.5, 1.5, ALT);
      below.push(taken());
    }
    expect(below).toEqual(["line|#1", "area|#2", "fill|g1/f:1,1", "text|g1/f:1,1"]);
    expect(select.here!.here).toEqual(["text|g1/f:1,1", "line|#1", "area|#2", "fill|g1/f:1,1"]);
    // Anywhere else Alt begins below the top mark there.
    click(2.5, 1.5);
    click(1.5, 1.5, ALT);
    expect(taken()).toBe("area|#2");
    click(5.5, 5.5);
    click(1.5, 1.5, ALT);
    expect(taken()).toBe("line|#1");
  });

  it("adds and takes out with Shift, and a click on nothing takes nothing", () => {
    const { select, click } = sheet({ ...STACK, "fill|g1/f:4,4": fill() });
    click(1.5, 1.5);
    click(4.5, 4.5, SHIFT);
    click(5.5, 5.5, SHIFT);
    expect(select.keys).toEqual(["text|g1/f:1,1", "fill|g1/f:4,4"]);
    click(1.5, 1.5, SHIFT);
    expect(select.keys).toEqual(["fill|g1/f:4,4"]);
    click(5.5, 5.5);
    expect(select.keys).toEqual([]);
  });

  it("draws a box from paper, paint or an area, and with Shift from anywhere", () => {
    const { select, drag, marks } = sheet(STACK);
    const before = marks();
    const press = drag([0.2, 0.2], [2.2, 2.2]);
    expect(press.box).not.toBeNull();
    press.release();
    expect(select.keys).toEqual(["fill|g1/f:1,1", "text|g1/f:1,1"]);
    select.clear();
    drag([1.12, 1.12], [1.4, 2.9]).release();
    expect(select.keys).toEqual([]);
    drag([1.12, 1.12], [1.9, 2.9]).release();
    expect(select.keys).toEqual(["area|#2", "fill|g1/f:1,1", "text|g1/f:1,1"]);
    // On what is selected only Shift draws a box, and it adds to the rest.
    drag([1.5, 1.4], [3.9, 1.6], SHIFT).release();
    expect(select.keys).toEqual(["area|#2", "fill|g1/f:1,1", "text|g1/f:1,1", "line|#1"]);
    expect(marks()).toEqual(before);
  });

  it("finds every mark of the same look, and all that is drawn", () => {
    const { select } = sheet({
      ...STACK, "line|#3": line([["g1/f:0,5", "g1/f:1,5"]]), "line|#4": line([["g1/f:0,4", "g1/f:1,4"]], "#ff0000"),
      "symbol|g1/v:1,1": { ...symbol("arrow"), turn: 90 } as Mark, "symbol|g1/v:2,2": symbol("arrow"), "text|g1/f:4,4": text("", { backing: "place", backingPaint: "#22335c" }),
      "text|g1/f:5,5": text("", { backing: "place", backingPaint: "#22335c" }), "text|g1/f:5,4": text("3", { backing: "place", backingPaint: "#22335c" }), "text|g1/f:4,5": text("", { backing: "place", backingPaint: "#c8452f" }),
    });
    const alike = (...keys: Key[]) => {
      select.take(keys);
      select.sameLook();
      return [...select.keys];
    };
    expect(alike("line|#1")).toEqual(["line|#1", "line|#3"]);
    expect(alike("line|#4", "symbol|g1/v:2,2")).toEqual(["line|#4", "symbol|g1/v:1,1", "symbol|g1/v:2,2"]);
    expect(alike("text|g1/f:4,4")).toEqual(["text|g1/f:4,4", "text|g1/f:5,4", "text|g1/f:5,5"]);
    select.all();
    expect(select.keys).toHaveLength(12);
    expect(Object.fromEntries(select.kinds)).toEqual({ area: 1, fill: 1, line: 3, symbol: 2, text: 5 });
    select.only("symbol");
    expect(select.keys).toEqual(["symbol|g1/v:1,1", "symbol|g1/v:2,2"]);
  });

  it("takes the whole run of a border, with what joins it in the same look", () => {
    const run = ["border|g1/e:1,1,N", "border|g1/e:2,1,N", "border|g1/e:3,1,W", "border|g1/h:3,2,W,0", "border|g1/r:2,0,4"];
    const { select } = sheet({ ...Object.fromEntries(run.map((key) => [key, border()])), "border|g1/e:1,1,W": border("#ff0000"), "border|g1/e:5,5,N": border() });
    select.run("border|g1/e:2,1,N");
    expect([...select.keys].sort()).toEqual([...run].sort());
  });
});

describe("moving marks", () => {
  it("picks the third mark down, recolours it and moves it, and nothing else changes", () => {
    const { document, select, click, drag, marks } = sheet(STACK);
    const before = marks();
    click(1.5, 1.5);
    click(1.5, 1.5, ALT);
    click(1.5, 1.5, ALT);
    expect(select.keys).toEqual(["area|#2"]);
    select.restyle({ ink: "#c8452f" });
    select.settle();
    drag([1.5, 1.5], [3.4, 2.6]).release();
    expect(marks()).toEqual({ ...before, "area|#2": { look: { outline: "dashes", ink: "#c8452f", width: 0.04 }, cells: ["g1/f:3,2", "g1/f:3,3"] } });
    expect(select.keys).toEqual(["area|#2"]);
    // The list of what is there has gone along.
    expect(select.here!.cell).toBe("g1/f:3,2");
    document.undo();
    document.undo();
    expect(marks()).toEqual(before);
  });

  it("takes the mark that a drag starts on, and leaves the rest of the place", () => {
    const { select, drag, marks } = sheet(STACK);
    drag([1.5, 1.5], [4.5, 4.5]).release();
    expect(select.keys).toEqual(["text|g1/f:4,4"]);
    expect(marks()["text|g1/f:1,1"]).toBeUndefined();
    expect(Object.keys(marks())).toHaveLength(4);
  });

  it("shows every step while it goes, and a step back or a dropped drag leaves all as it was", () => {
    const { document, select, marks } = sheet({ ...STACK, "text|g1/f:3,1": text("9") });
    const [before, { revision }] = [marks(), document];
    const on = (x: number, y: number) => toSheet(document.fields.get("g1")!, [x, y]);
    const press = select.press(on(1.5, 1.5), REACH, NONE);
    press.move(on(3.5, 1.5), LEFT);
    expect(marks()["text|g1/f:3,1"]).toEqual(text("5"));
    press.move(on(4.5, 1.5), LEFT);
    expect(marks()["text|g1/f:3,1"]).toEqual(text("9"));
    press.move(on(1.6, 1.4), LEFT);
    expect(marks()).toEqual(before);
    press.release();
    expect(document.revision).toBe(revision);
    const other = select.press(on(1.5, 1.5), REACH, NONE);
    other.move(on(3.5, 1.5), LEFT);
    other.drop();
    expect(marks()).toEqual(before);
    expect(select.keys).toEqual(["text|g1/f:1,1"]);
  });

  it("moves everything that is selected together", () => {
    const { select, drag, marks } = sheet(STACK);
    select.take(["text|g1/f:1,1", "fill|g1/f:1,1", "line|#1"]);
    drag([1.2, 1.2], [1.2, 3.2]).release();
    expect(marks()).toEqual({
      "fill|g1/f:1,3": fill(), "text|g1/f:1,3": text("5"), "line|#1": line([["g1/f:1,3", "g1/f:2,3", "g1/f:3,3"]]), "area|#2": STACK["area|#2"],
    });
  });

  it("goes off the grid with Alt, and back on it step by step without", () => {
    const { document, select, drag, marks } = sheet({ "text|g1/f:1,1": text("5"), "fill|g1/f:3,3": fill() });
    drag([1.5, 1.5], [1.75, 1.9], NONE, { alt: true }).release();
    const [key] = select.keys as [Key];
    expect(key).toBe("text|#1");
    expect((marks()[key] as { at: Place }).at).toBe(`@${toSheet(document.fields.get("g1")!, [1.75, 1.9]).join()}`);
    // A mark that stands free goes freely, and a fill keeps to the cells even with Alt.
    drag([1.75, 1.9], [4.2, 4.2]).release();
    expect((marks()[key] as { at: Place }).at).toBe(`@${toSheet(document.fields.get("g1")!, [4.2, 4.2]).join()}`);
    select.take(["fill|g1/f:3,3"]);
    drag([3.1, 3.1], [5.2, 3.3], NONE, { alt: true }).release();
    expect(select.keys).toEqual(["fill|g1/f:5,3"]);
  });

  it("goes by one step with an arrow, and takes the place of what is there", () => {
    const { document, select, marks } = sheet({ "text|g1/f:1,1": text("5"), "text|g1/f:2,1": text("6"), "text|#9": { ...text("x"), at: "@1,1" } as Mark });
    const before = marks();
    select.take(["text|g1/f:1,1"]);
    expect(select.nudge([1, 0], false)).toBe(true);
    expect(marks()).toEqual({ "text|g1/f:2,1": text("5"), "text|#9": before["text|#9"] });
    document.undo();
    expect(marks()).toEqual(before);
    select.take(["text|#9"]);
    select.nudge([0, 1], false);
    select.nudge([1, 0], true);
    expect((marks()["text|#9"] as { at: Place }).at).toBe("@2,1.1");
    select.take([]);
    expect(select.nudge([0, 1], false)).toBe(false);
  });
});

describe.each(samples().filter(({ name }) => name !== "two stacked layers"))("a nudge on $name", ({ document, field, start }) => {
  it("goes that way, and the opposite way back", () => {
    const side = keyOf("border", sidesOf(field.lattice, start)[0]!);
    document.edit((draft) => {
      draft.set("start", keyOf("fill", start), fill());
      draft.set("start", side, border());
    });
    const select = new Selecting(document);
    for (const way of [[1, 0], [0, 1], [-1, 0], [0, -1]] as Point[]) {
      select.take([keyOf("fill", start), side]);
      const before = [...document.marks("start")].sort();
      if (!select.nudge(way, false)) continue;
      const cell = select.keys[0]!.slice(5);
      const [from, to] = [centreOf(field.lattice, start), centreOf(field.lattice, cell)];
      expect((to[0] - from[0]) * way[0] + (to[1] - from[1]) * way[1], `${way} to ${cell}`).toBeGreaterThan(0.2);
      expect(select.nudge([-way[0], -way[1]], false)).toBe(true);
      expect([...document.marks("start")].sort()).toEqual(before);
    }
  });
});

describe("copying marks", () => {
  it("leaves the marks with Ctrl and takes a copy along, also when Ctrl comes or goes during the drag", () => {
    const { document, select, on, drag, marks } = sheet({ ...STACK, "text|g1/f:4,4": text("9") });
    const before = marks();
    select.take(["text|g1/f:1,1", "line|#1"]);
    const press = drag([1.5, 1.5], [1.5, 3.5], NONE, { ctrl: true });
    expect(press.copies).toBe(true);
    const copied = { ...before, "text|g1/f:1,3": text("5"), "line|#3": line([["g1/f:1,3", "g1/f:2,3", "g1/f:3,3"]]) };
    expect(marks()).toEqual(copied);
    // Without Ctrl the marks go themselves, and with it again the copy has the number that it had.
    press.move(on(1.5, 3.5), LEFT);
    expect(marks()["text|g1/f:1,1"]).toBeUndefined();
    expect(marks()["line|#1"]).toEqual(copied["line|#3"]);
    press.move(on(1.5, 3.6), { alt: false, ctrl: true });
    expect(marks()).toEqual(copied);
    press.release();
    expect(select.keys).toEqual(["text|g1/f:1,3", "line|#3"]);
    const step = document.lastStep;
    document.undo();
    select.replayed(step, "before");
    expect(marks()).toEqual(before);
    expect(select.keys).toEqual(["text|g1/f:1,1", "line|#1"]);
    // A copy takes the place of what is the same sort, as drawing does.
    select.take(["text|g1/f:1,1"]);
    drag([1.5, 1.5], [4.5, 4.5], NONE, { ctrl: true }).release();
    expect(marks()).toEqual({ ...before, "text|g1/f:4,4": text("5") });
    // Where it started there is nothing to copy.
    const { revision } = document;
    drag([4.5, 4.5], [4.6, 4.4], NONE, { ctrl: true }).release();
    expect(document.revision).toBe(revision);
  });

  it("takes a copy off the grid with Alt", () => {
    const { document, select, drag, marks } = sheet({ "text|g1/f:1,1": text("5"), "text|#7": { ...text("x"), at: "@9,9" } as Mark });
    select.take(["text|g1/f:1,1", "text|#7"]);
    drag([1.5, 1.5], [1.75, 1.9], NONE, { alt: true, ctrl: true }).release();
    const at = toSheet(document.fields.get("g1")!, [1.75, 1.9]);
    expect(Object.keys(marks())).toHaveLength(4);
    expect(select.keys.map((key) => (marks()[key] as { at: Place }).at)).toEqual([`@${at.join()}`, "@9.25,9.4"]);
    expect(marks()["text|g1/f:1,1"]).toEqual(text("5"));
    expect((marks()["text|#7"] as { at: Place }).at).toBe("@9,9");
  });

  it("puts a copy beside, and again and again a row of them", () => {
    const { document, select, marks } = sheet({ "fill|g1/f:1,1": fill(), "text|g1/f:1,1": text("5") });
    select.all();
    for (let i = 0; i < 4; i++) expect(select.duplicate()).toBe(true);
    expect(Object.keys(marks()).filter((key) => key.startsWith("fill"))).toEqual([1, 2, 3, 4, 5].map((x) => `fill|g1/f:${x},1`));
    expect(select.keys).toEqual(["fill|g1/f:5,1", "text|g1/f:5,1"]);
    // At the rim it goes on beneath, and each copy was a step of its own.
    select.duplicate();
    expect(select.keys).toEqual(["fill|g1/f:5,2", "text|g1/f:5,2"]);
    for (let i = 0; i < 5; i++) document.undo();
    expect(Object.keys(marks())).toHaveLength(2);
    select.clear();
    expect(select.duplicate()).toBe(false);
  });

  it("never puts a copy over the one that it came from, or over another", () => {
    const { select, marks } = sheet({ "line|#1": { look: { ink: "#222222", width: 0.2, dash: "solid", ends: ["none", "none"] }, runs: [["g1/f:0,1", "g1/f:5,1"]] } });
    select.all();
    for (let i = 0; i < 5; i++) select.duplicate();
    const rows = Object.values(marks()).map((mark) => (mark as LineMark).runs[0]![0]);
    expect(rows).toEqual([1, 2, 3, 4, 5, 0].map((y) => `g1/f:0,${y}`));
  });

  it("puts a copy of what stands off the grid clear beside it", () => {
    const { select, marks } = sheet({ "symbol|#1": { ...symbol("dot", 1), at: "@8,0" } as Mark, "symbol|#2": { ...symbol("dot", 1), at: "@9,1" } as Mark });
    select.all();
    select.duplicate();
    expect(select.keys.map((key) => (marks()[key] as { at: Place }).at)).toEqual(["@10.2,0", "@11.2,1"]);
  });

  it("pastes with the first cell at a point, over the same sort, and tells when nothing has changed", () => {
    const { document, select, on, marks } = sheet({ ...STACK, "text|g1/f:4,3": text("7") });
    const before = marks();
    const copy = placedOf(document, "start", ["fill|g1/f:1,1", "text|g1/f:1,1", "line|#1"]);
    expect(select.paste(copy, on(4.4, 3.7), REACH)).toBe(true);
    expect(marks()).toEqual({ ...before, "fill|g1/f:4,3": fill(), "text|g1/f:4,3": text("5"), "line|#3": line([["g1/f:4,3", "g1/f:5,3", "g1/f:6,3"]]) });
    expect(select.keys).toEqual(["fill|g1/f:4,3", "text|g1/f:4,3", "line|#3"]);
    expect(select.here!.here).toEqual(["text|g1/f:4,3", "line|#3", "fill|g1/f:4,3"]);
    expect(select.paste(copy.slice(0, 2), on(1.5, 1.5), REACH)).toBe(false);
    expect(select.keys).toEqual(["fill|g1/f:1,1", "text|g1/f:1,1"]);
    // Nowhere in particular, it goes beside.
    select.paste(copy.slice(1, 2), null, REACH);
    expect(select.keys).toEqual(["text|g1/f:2,1"]);
    expect(select.paste([], null, REACH)).toBe(false);
    const free = [{ key: "text|#1", mark: { ...text("a"), at: "@9,9" } as Mark }, { key: "text|#2", mark: { ...text("b"), at: "@8,8" } as Mark }];
    select.paste(free, [1, 2], REACH);
    expect(select.keys.map((key) => (marks()[key] as { at: Place }).at)).toEqual(["@2,3", "@1,2"]);
  });
});

describe("what lies over what", () => {
  it("is changed as one step, and undone", () => {
    const { document, select, marks } = sheet(STACK);
    const before = marks();
    select.take(["line|#1"]);
    expect(select.arrange(1)).toBe(true);
    expect(marks()["line|#1"]!.z).toBeGreaterThan(0);
    expect(select.at(toSheet(document.fields.get("g1")!, [1.5, 1.5]), REACH).under[0]).toBe("line|#1");
    expect(select.arrange(1)).toBe(false);
    // Back where it belongs there is nothing left to keep.
    expect(select.arrange(-1)).toBe(true);
    expect(marks()).toEqual(before);
    document.undo();
    document.undo();
    expect(marks()).toEqual(before);
    expect(select.keys).toEqual(["line|#1"]);
  });

  it("goes along with a mark that is moved, copied or given another look", () => {
    const { select, marks } = sheet(STACK);
    select.take(["line|#1"]);
    select.arrange(1);
    const { z } = marks()["line|#1"]!;
    select.nudge([0, 1], false);
    select.restyle({ ink: "#ff0000" });
    select.settle();
    select.duplicate();
    expect(select.keys.map((key) => marks()[key]!.z)).toEqual([z]);
  });
});

describe("marks on one place", () => {
  const side = "g1/e:2,2,W";
  const how = (made: ReturnType<typeof sheet>) => Object.values(made.marks()).map(({ share }) => share ?? null);

  it("stand side by side on a side and lie over each other in a cell, until that is changed for all of them", () => {
    const made = sheet({ [`symbol|${side}`]: symbol(), [`text|${side}`]: text("1"), "text|g1/f:4,4": text("2"), "symbol|g1/f:4,4": symbol("square"), "text|g1/f:0,0": text("3") });
    const { document, select, marks } = made;
    const before = marks();
    select.take(["text|g1/f:0,0"]);
    expect(select.sharing).toBeNull();
    select.take([`text|${side}`]);
    expect(select.sharing).toBe("beside");
    select.take(["text|g1/f:4,4"]);
    expect(select.sharing).toBe("over");
    const apart = () => {
      const [a, b] = ["text|g1/f:4,4", "symbol|g1/f:4,4"].map((key) => bodiesOf(sceneOf(document), "start", key, document.get("start", key)!)[0]!);
      return !overlap(a!, b!);
    };
    expect(apart()).toBe(false);
    select.share("beside");
    expect(select.sharing).toBe("beside");
    expect(apart()).toBe(true);
    expect(how(made)).toEqual([null, null, "beside", "beside", null]);
    // For several places it becomes the same on all.
    select.take([`symbol|${side}`, "symbol|g1/f:4,4", "text|g1/f:0,0"]);
    select.share("over");
    expect(how(made)).toEqual(["over", "over", null, null, null]);
    document.undo();
    document.undo();
    expect(marks()).toEqual(before);
  });

  it("take a new one in as they stand, and one that is moved there or typed", () => {
    const made = sheet({ "text|g1/f:4,4": { ...text("2"), share: "beside" } as Mark, "symbol|g1/f:4,4": { ...symbol("square"), share: "beside" } as Mark, "symbol|g1/f:1,1": symbol("dot"), [`text|${side}`]: text("1") });
    const { document, select, marks } = made;
    const [add] = putOn(document, "start", "text", "g1/f:4,4", text("7"), "add");
    expect(add).toEqual({ key: "text|g1/f:4,4~1", value: { ...text("7"), share: "beside" } });
    document.edit((draft) => writeText(document, draft, "start", { place: "g1/f:4,4", key: "text|g1/f:4,4~1" }, text("8") as TextMark));
    expect(marks()["text|g1/f:4,4~1"]).toEqual({ ...text("8"), share: "beside" });
    // A row that is moved stays one, and does as the others where there are any.
    select.take(["text|g1/f:4,4", "text|g1/f:4,4~1"]);
    select.nudge([1, 0], false);
    expect(marks()["text|g1/f:5,4"]).toEqual({ ...text("2"), share: "beside" });
    select.take(["text|g1/f:5,4"]);
    select.paste(placedOf(document, "start", ["text|g1/f:5,4"]), toSheet(document.fields.get("g1")!, [1.5, 1.5]), REACH);
    expect(marks()["text|g1/f:1,1"]).toEqual(text("2"));
  });
});

describe("the look of what is selected", () => {
  const thermometers: Record<Key, Mark> = {
    "line|#1": line([["g1/f:0,0", "g1/f:1,0"]]), "line|#2": line([["g1/f:0,1", "g1/f:1,1"]]), "line|#3": { ...line([["g1/f:0,2", "g1/f:1,2"]]), look: { ink: "#000000", width: 0.1, dash: "solid", ends: ["none", "arrow"] } } as Mark,
  };

  it("changes what is set for all of them, in one step, and nothing else of each", () => {
    const { document, select, marks } = sheet(thermometers);
    const before = marks();
    select.take(Object.keys(thermometers));
    expect(select.settings).toMatchObject({ tool: "line", settings: { ink: "#cdc7ba", width: 0.3 } });
    for (const ink of ["#ff0000", "#00ff00", "#0000ff"] as const) select.restyle({ ink });
    select.restyle({ dash: "dashed" });
    select.settle();
    for (const [key, mark] of Object.entries(before)) expect(marks()[key]).toEqual({ ...mark, look: { ...mark.look, ink: "#0000ff", dash: "dashed" } });
    document.undo();
    expect(marks()).toEqual(before);
  });

  it("has no settings for several kinds", () => {
    const { select } = sheet(STACK);
    select.all();
    expect(select.settings).toBeNull();
    select.only("line");
    expect(select.settings?.tool).toBe("line");
  });

  it("leaves out a clue that the change would hide, and tells", () => {
    const place: Partial<TextLook> = { backing: "place", backingPaint: "#22335c" };
    const { select, marks } = sheet({ "text|g1/f:1,1": text("", place), "text|g1/f:2,1": text("3", place) });
    select.all();
    expect(select.restyle({ backing: undefined })).toBe(1);
    select.settle();
    expect(marks()).toEqual({ "text|g1/f:1,1": text("", place), "text|g1/f:2,1": text("3") });
  });

  it("changes the marks of one kind where it is asked to, and leaves the others", () => {
    const { select, marks } = sheet({ "text|g1/f:1,1": text("5"), "text|g1/f:2,1": text("3"), "fill|g1/f:1,1": fill("#22335c") });
    select.all();
    select.restyle({ ink: "#c8452f", paint: "#c8452f" }, "text");
    select.settle();
    expect(marks()).toEqual({
      "text|g1/f:1,1": text("5", { ink: "#c8452f" }), "text|g1/f:2,1": text("3", { ink: "#c8452f" }), "fill|g1/f:1,1": fill("#22335c"),
    });
    expect(select.keys).toHaveLength(3);
  });

  it("selects one mark where two have become the same, and both again after an undo", () => {
    const { document, select } = sheet({ "fill|g1/p:1,1,0-3": fill("#ff0000"), "fill|g1/p:1,1,4-7": fill("#00ff00") });
    const undo = () => {
      const step = document.lastStep;
      document.undo();
      select.replayed(step, "before");
    };
    select.all();
    const both = [...select.keys];
    select.restyle({ paint: "#0000ff" });
    expect(select.keys).toEqual(["fill|g1/f:1,1"]);
    // Going on with the same change still reaches both.
    select.restyle({ paint: { pattern: "dots", ink: "#0000ff" } });
    select.settle();
    expect(select.keys).toEqual(["fill|g1/f:1,1"]);
    undo();
    expect(select.keys).toEqual(both);
    document.redo();
    select.replayed(document.lastStep, "after");
    expect(select.keys).toEqual(["fill|g1/f:1,1"]);
  });
});

describe("what stays selected", () => {
  it("comes back with an undo of a move or a delete, and loses what is gone", () => {
    const { document, select } = sheet(STACK);
    const undo = () => {
      const step = document.lastStep;
      document.undo();
      select.replayed(step, "before");
    };
    select.take(["text|g1/f:1,1", "fill|g1/f:1,1"]);
    select.nudge([1, 0], false);
    expect(select.keys).toEqual(["text|g1/f:2,1", "fill|g1/f:2,1"]);
    select.remove();
    expect(select.keys).toEqual([]);
    expect(document.marks("start").size).toBe(2);
    undo();
    expect(select.keys).toEqual(["text|g1/f:2,1", "fill|g1/f:2,1"]);
    undo();
    expect(select.keys).toEqual(["text|g1/f:1,1", "fill|g1/f:1,1"]);
    // The step that drew them all is not Select's. What it takes away is no longer selected.
    undo();
    expect(select.keys).toEqual([]);
  });
});

describe("turning what is selected", () => {
  it("turns each symbol by a step of its own place and each paint of two colours to its next split, as one step", () => {
    const side = sidesOf(newDesignLattice(), "g1/f:3,3")[0]!;
    const { document, select, marks } = sheet({
      "symbol|g1/f:1,1": { ...symbol("arrow"), turn: 45 } as Mark, [`symbol|${side}`]: symbol("chevron"), "symbol|#1": { ...symbol("arrow"), at: "@0.2,0.3" } as Mark,
      "fill|g1/f:2,2": { look: { paint: { split: ["#00ff00", "#ff0000"] } } } as Mark, "text|g1/f:4,4": text("5"),
    });
    const before = marks();
    select.all();
    expect(select.turn(false)).toBe(4);
    const turns = () => Object.fromEntries(Object.entries(marks()).map(([key, mark]) => [key, (mark as { turn?: number }).turn ?? 0]));
    expect(turns()).toMatchObject({ "symbol|g1/f:1,1": 90, [`symbol|${side}`]: 180, "symbol|#1": 45, "text|g1/f:4,4": 0 });
    expect(marks()["fill|g1/f:2,2"]).not.toEqual(before["fill|g1/f:2,2"]);
    expect(select.turn(true)).toBe(4);
    expect(marks()).toEqual(before);
    document.undo();
    document.undo();
    expect(marks()).toEqual(before);
    select.take(["text|g1/f:4,4"]);
    expect(select.turn(false)).toBe(0);
  });
});

describe("a double click", () => {
  const open = (made: ReturnType<typeof sheet>, x: number, y: number) => {
    made.click(x, y);
    made.click(x, y);
    return made.select.open(made.on(x, y), REACH);
  };

  it("edits the words of a text, which stays selected, so that its look changes between the keys", () => {
    const made = sheet({ "text|g1/v:2,2": text("1", { ink: "#cc0000" }), "text|g1/v:2,2~1": text("2") });
    const { document, select, marks } = made;
    const { typing } = open(made, 1.8, 2)!;
    expect(typing.edited).toBe("text|g1/v:2,2");
    expect(select.keys).toEqual(["text|g1/v:2,2"]);
    typing.show("12");
    typing.pause();
    select.restyle({ ink: "#0000cc" });
    select.restyle({ weight: 700 });
    select.settle();
    typing.show("123");
    typing.end();
    expect(marks()).toEqual({ "text|g1/v:2,2": text("123", { ink: "#0000cc", weight: 700 }), "text|g1/v:2,2~1": text("2") });
    // The words and the look each are a step of their own.
    document.undo();
    expect(marks()["text|g1/v:2,2"]).toEqual(text("12", { ink: "#0000cc", weight: 700 }));
    document.undo();
    expect(marks()["text|g1/v:2,2"]).toEqual(text("12", { ink: "#cc0000" }));
    document.undo();
    expect(marks()["text|g1/v:2,2"]).toEqual(text("1", { ink: "#cc0000" }));
  });

  it("edits a text that stands off the grid", () => {
    const free = { ...text("free", { size: 0.4 }), at: "@3.2,3.1" } as Mark;
    const made = sheet({ "text|#1": free, "text|g1/f:0,0": text("5") });
    made.select.open([3.2, 3.1], REACH)!.typing.show("freed");
    expect(made.marks()["text|#1"]).toEqual({ ...free, text: "freed" });
  });

  it("edits the label of an area, or begins one, and selects all that a border joins", () => {
    const top = (x: number) => sidesOf(newDesignLattice(), `g1/f:${x},4`)[0]!;
    const made = sheet({
      "area|#1": area(["g1/f:1,1", "g1/f:2,1"]), "area|#2": area(["g1/f:1,2"]), "text|g1/f:2,1#2": text("9", { size: 0.3 }),
      [`border|${top(1)}`]: border(), [`border|${top(2)}`]: border(), [`border|${top(4)}`]: border(),
    });
    const labelled = open(made, 1.5, 1.5)!;
    expect(labelled).toMatchObject({ labels: null });
    expect(labelled.typing.text).toBe("9");
    expect(made.select.keys).toEqual(["text|g1/f:2,1#2"]);
    const fresh = open(made, 1.5, 2.5)!;
    expect(fresh.labels).toBe("area|#2");
    expect(made.select.keys).toEqual(["area|#2"]);
    fresh.typing.show("12");
    fresh.typing.end();
    expect(made.marks()["text|g1/f:1,2#0"]).toEqual(text("12", { size: 0.3, backing: "halo" }));
    expect(open(made, 1.5, 4)).toBeNull();
    expect([...made.select.keys].sort()).toEqual([`border|${top(1)}`, `border|${top(2)}`].sort());
    expect(open(made, 5.5, 5.5)).toBeNull();
  });
});

describe.each(samples())("moving to the other drawing on $name", ({ document: plain, field, start }) => {
  const { lattice } = field;
  const side = sidesOf(lattice, start)[0]!;
  const next = lattice.axes.flatMap((axis) => lattice.step(start, axis, 1)?.cell ?? [])[0]!;
  const START: Record<Key, Mark> = {
    [`fill|${start}`]: fill(),
    [`text|${start}`]: text("5"),
    [`border|${side}`]: border(),
    [`symbol|${side}`]: symbol(),
    "line|#1": line([[start, next]]),
    "area|#2": area([start, next]),
    "text|#3": { ...text("by me"), at: "@-1,-1" } as Mark,
  };
  function drawings(end: Record<Key, Mark> = {}) {
    const document = new DesignDocument({ ...plain.toDesign(), start: new Map(Object.entries(START)), end: new Map(Object.entries(end)) });
    const picks = { start: new Selecting(document, "start"), end: new Selecting(document, "end") };
    return { document, picks, marks: () => ({ start: Object.fromEntries(document.marks("start")), end: Object.fromEntries(document.marks("end")) }) };
  }

  it("takes every kind of mark along as it is, selected there, and back again", () => {
    const { document, picks, marks } = drawings();
    const keys = Object.keys(START);
    picks.start.take(keys);
    picks.start.moveTo(picks.end);
    expect(marks()).toEqual({ start: {}, end: START });
    expect([picks.start.keys, [...picks.end.keys].sort()]).toEqual([[], keys.toSorted()]);
    picks.end.moveTo(picks.start);
    expect(marks()).toEqual({ start: START, end: {} });
    // Each is one step, which is taken back in the drawing that it was made in and done again in the one where it ends.
    expect([document.undo(), document.undo()]).toEqual(["end", "start"]);
    expect(marks()).toEqual({ start: START, end: {} });
    picks.start.replayed(undefined, "before");
    expect(document.redo()).toBe("end");
    picks.end.replayed(document.lastStep, "after");
    expect(marks()).toEqual({ start: {}, end: START });
    expect([...picks.end.keys].sort()).toEqual(keys.toSorted());
  });

  it("replaces what is the same sort there and leaves everything else", () => {
    const { picks, marks } = drawings({ [`text|${start}`]: text("6"), [`text|${next}`]: text("7"), [`fill|${start}`]: fill("#0000ff") });
    picks.start.take([`text|${start}`]);
    picks.start.moveTo(picks.end);
    const { [`text|${start}`]: _, ...left } = START;
    expect(marks()).toEqual({ start: left, end: { [`text|${start}`]: text("5"), [`text|${next}`]: text("7"), [`fill|${start}`]: fill("#0000ff") } });
  });

  it("leaves out what the other drawing would only repeat", () => {
    const { document, picks, marks } = drawings();
    document.edit((draft) => draft.set("start", `text|${start}~1`, text("5", { size: 0.3 })));
    picks.start.take([`text|${start}~1`]);
    picks.start.moveTo(picks.end);
    expect(marks()).toEqual({ start: START, end: {} });
    expect(picks.end.keys).toEqual([]);
  });
});
