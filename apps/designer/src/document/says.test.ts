/** End only adds to Start: what Start says already is not written, whatever wrote it, on every kind of grid. */
import { describe, expect, it, vi } from "vitest";
import { halfName, partName, spotName } from "../geometry/names";
import { sidesOf, slicesOf } from "../geometry/shape";
import { samples } from "../testing/kinds";
import type { FillMark, Ink, Key, Mark } from "./design";
import { DesignDocument, type Drawing } from "./document";
import { setFill } from "./fills";

const look = { ink: "auto", size: 0.6, weight: 400, face: "sans" } as const;
const fill = (paint: Ink, from?: number): Mark => ({ look: { paint }, ...(from === undefined ? {} : { from }) });
const text = (words: string, over: object = {}): Mark => ({ look: { ...look, ...over }, text: words }) as Mark;
const clue = (words: string, backingPaint: Ink): Mark => text(words, { backing: "place", backingPaint });
const dot = (size: number, over: object = {}): Mark => ({ look: { shape: "dot", ink: "auto", size }, ...over }) as Mark;
const border = (width: number): Mark => ({ look: { ink: "auto", width, dash: "solid" } });

describe.each(samples())("What Start says on $name", (sample) => {
  const { field, start: cell } = sample;
  const { lattice } = field;
  const side = sidesOf(lattice, cell)[0]!;
  const part = partName(cell, 0, 1);
  const cells = [cell, ...lattice.axes.flatMap((axis) => lattice.step(cell, axis, 1)?.cell ?? [])].slice(0, 2);
  const line = (runs: string[][], width = 0.2): Mark => ({ look: { ink: "auto", width, dash: "solid", ends: ["none", "none"] }, runs });
  const area = (of: string[], width = 0.04): Mark => ({ look: { outline: "dashes", ink: "auto", width }, cells: of });

  function design(start: Record<Key, Mark>) {
    const document = new DesignDocument({ ...sample.document.toDesign(), start: new Map(Object.entries(start)) });
    const out = vi.fn();
    document.onLeftOut = out;
    const write = (key: Key, mark: Mark | undefined, drawing: Drawing | null = "end", map: Drawing = "end") => document.edit((draft) => draft.set(map, key, mark), drawing);
    return { document, out, write, end: () => [...document.marks("end").keys()] };
  }

  it.each<[string, Key, Mark, Key, Mark]>([
    ["a fill", `fill|${cell}`, fill("#22335c"), `fill|${cell}`, fill("#22335c")],
    ["a fill of a part of a cell that is filled", `fill|${cell}`, fill("#22335c"), `fill|${part}`, fill("#22335c")],
    ["a fill under a clue in its paint", `text|${cell}`, clue("3", "#22335c"), `fill|${cell}`, fill("#22335c")],
    ["a fill of a part under a clue in its paint", `text|${cell}`, clue("3", "#22335c"), `fill|${part}`, fill("#22335c")],
    ["a text in another look", `text|${cell}`, text("5"), `text|${cell}`, text("5", { ink: "#2f6fbf", weight: 700 })],
    ["a second text with the same words", `text|${cell}`, text("5"), `text|${cell}~1`, text("5")],
    ["a clue with its paint", `text|${cell}`, clue("3", "#22335c"), `text|${cell}`, clue("3", "#22335c")],
    ["a clue that is nothing but its paint", `fill|${cell}`, fill("#22335c"), `text|${cell}`, clue("", "#22335c")],
    ["a symbol", `symbol|${side}`, dot(0.3), `symbol|${side}`, dot(0.3)],
    ["a border", `border|${side}`, border(0.1), `border|${side}`, border(0.1)],
    ["half of a border", `border|${side}`, border(0.1), `border|${halfName(side, 1)}`, border(0.1)],
    ["a line that runs the other way", "line|#1", line([cells]), "line|#2", line([cells.toReversed()])],
    ["an area with its cells in another order", "area|#1", area(cells), "area|#2", area(cells.toReversed())],
    ["a free text", "text|#1", { ...text("by me"), at: "@3,-1" } as Mark, "text|#2", { ...text("by me"), at: "@3,-1" } as Mark],
    ["a free symbol", "symbol|#1", dot(0.3, { at: "@3,-1" }), "symbol|#2", dot(0.3, { at: "@3,-1" })],
  ])("keeps End from saying again: %s", (_, key, mark, again, same) => {
    const { document, out, write, end } = design({ [key]: mark });
    write(again, same);
    expect(end()).toEqual([]);
    expect(out).toHaveBeenCalledWith(1);
    // Nothing has changed, so there is nothing to undo either.
    expect(document.canUndo).toBe(false);
  });

  it.each<[string, Key, Mark, Key, Mark]>([
    ["another paint", `fill|${cell}`, fill("#22335c"), `fill|${cell}`, fill("#c8452f")],
    ["paint where Start has it on a part", `fill|${part}`, fill("#22335c"), `fill|${cell}`, fill("#22335c")],
    ["other words", `text|${cell}`, text("5"), `text|${cell}`, text("6")],
    ["words that Start has in a corner", `text|${spotName(cell, 0)}`, text("5"), `text|${cell}`, text("5")],
    ["a number on another paint", `text|${cell}`, clue("3", "#22335c"), `text|${cell}`, clue("3", "#c8452f")],
    ["a larger symbol", `symbol|${cell}`, dot(0.3), `symbol|${cell}`, dot(0.5)],
    ["a symbol turned another way", `symbol|${cell}`, dot(0.3), `symbol|${cell}`, dot(0.3, { turn: 90 })],
    ["a wider border", `border|${side}`, border(0.1), `border|${side}`, border(0.2)],
    ["a border where Start has half of it", `border|${halfName(side, 0)}`, border(0.1), `border|${side}`, border(0.1)],
    ["a wider line", "line|#1", line([cells]), "line|#2", line([cells], 0.3)],
    ["an area of fewer cells", "area|#1", area(cells), "area|#2", area(cells.slice(1))],
    ["a free text elsewhere", "text|#1", { ...text("by me"), at: "@3,-1" } as Mark, "text|#2", { ...text("by me"), at: "@3,-2" } as Mark],
  ])("lets End add %s", (_, key, mark, again, other) => {
    const { out, write, end } = design({ [key]: mark });
    write(again, other);
    expect(end()).toEqual([again]);
    expect(out).not.toHaveBeenCalled();
  });

  it("takes a mark of End away that becomes what Start says, and undo brings it back as it was", () => {
    const { document, write, end } = design({ [`text|${cell}`]: text("5") });
    write(`text|${cell}`, text("4"));
    write(`text|${cell}`, text("5"));
    expect(end()).toEqual([]);
    document.undo();
    expect(document.get("end", `text|${cell}`)).toEqual(text("4"));
  });

  it("leaves a mark of End where the same is put into Start later, also when a change of the whole design writes both", () => {
    const { document, write, end } = design({});
    write(`text|${cell}`, text("5"));
    write(`text|${cell}`, text("5"), "start", "start");
    expect(end()).toEqual([`text|${cell}`]);
    // Writing the same once more is no change, and one of the whole design takes nothing away.
    write(`text|${cell}`, text("5"));
    document.edit((draft) => {
      draft.set("start", `text|${cell}`, text("5", { ink: "#c8452f" }));
      draft.set("end", `text|${cell}`, text("5", { ink: "#c8452f" }));
    }, null);
    expect(end()).toEqual([`text|${cell}`]);
    document.edit((draft) => draft.set("start", `text|${cell}`, undefined));
    expect(end()).toEqual([`text|${cell}`]);
  });

  it("takes a cell that was filled in parts in Start as filled once all of it has one paint", () => {
    const count = slicesOf(lattice, cell);
    const { document, write, end } = design({});
    const paint = (first: number, last: number) => document.edit((draft) => {
      for (const { key, value } of setFill((one) => draft.get("start", one), lattice, partName(cell, first, last), fill("#22335c") as FillMark)) draft.set("start", key, value);
    });
    paint(0, count / 2 - 1);
    write(`fill|${cell}`, fill("#22335c"));
    expect(end()).toEqual([`fill|${cell}`]);
    document.undo();
    paint(count / 2, count - 1);
    write(`fill|${cell}`, fill("#22335c"));
    expect(end()).toEqual([]);
  });

  it("leaves out what a step in End writes there, also when the step ends in Start", () => {
    const { document, end } = design({ [`text|${cell}`]: text("5") });
    const draft = document.begin("end", "start");
    draft.set("end", `text|${cell}`, text("5"));
    draft.set("start", `fill|${cell}`, fill("#22335c"));
    draft.commit();
    expect(end()).toEqual([]);
    expect([document.undo(), document.redo()]).toEqual(["end", "start"]);
  });

  it("tells with undo and redo which drawing a step belongs to, and none for one of the whole design", () => {
    const { document, write } = design({});
    write(`text|${cell}`, text("5"));
    document.edit((draft) => draft.set("about", "title", "Solved"), null);
    expect([document.undo(), document.undo()]).toEqual([null, "end"]);
    expect([document.redo(), document.redo()]).toEqual(["end", null]);
  });
});
