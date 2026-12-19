import { describe, expect, it } from "vitest";
import { keyOf, type Key, type Mark, type TextLook } from "../document/design";
import { DesignDocument } from "../document/document";
import { newDesign } from "../document/newDesign";
import { toSheet } from "../geometry/fields";
import type { Place, Point } from "../geometry/names";
import { centreOf, sidesOf } from "../geometry/shape";
import { samples } from "../testing/kinds";
import { Selecting, type Held } from "./select";

const NONE: Held = { shift: false, alt: false };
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
  const select = new Selecting(document);
  const on = (x: number, y: number) => toSheet(document.fields.get("g1")!, [x, y]);
  const click = (x: number, y: number, held = NONE) => select.press(on(x, y), REACH, held).release();
  const drag = (from: [number, number], to: [number, number], held = NONE, alt = false) => {
    const press = select.press(on(...from), REACH, held);
    const way = [0.25, 0.5, 0.75, 1].map((t): [number, number] => [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t]);
    for (const [x, y] of way) press.move(on(x, y), alt);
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
    press.move(on(3.5, 1.5), false);
    expect(marks()["text|g1/f:3,1"]).toEqual(text("5"));
    press.move(on(4.5, 1.5), false);
    expect(marks()["text|g1/f:3,1"]).toEqual(text("9"));
    press.move(on(1.6, 1.4), false);
    expect(marks()).toEqual(before);
    press.release();
    expect(document.revision).toBe(revision);
    const other = select.press(on(1.5, 1.5), REACH, NONE);
    other.move(on(3.5, 1.5), false);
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
    drag([1.5, 1.5], [1.75, 1.9], NONE, true).release();
    const [key] = select.keys as [Key];
    expect(key).toBe("text|#1");
    expect((marks()[key] as { at: Place }).at).toBe(`@${toSheet(document.fields.get("g1")!, [1.75, 1.9]).join()}`);
    // A mark that stands free goes freely, and a fill keeps to the cells even with Alt.
    drag([1.75, 1.9], [4.2, 4.2]).release();
    expect((marks()[key] as { at: Place }).at).toBe(`@${toSheet(document.fields.get("g1")!, [4.2, 4.2]).join()}`);
    select.take(["fill|g1/f:3,3"]);
    drag([3.1, 3.1], [5.2, 3.3], NONE, true).release();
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
