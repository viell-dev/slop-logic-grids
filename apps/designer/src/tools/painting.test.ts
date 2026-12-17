import { describe, expect, it } from "vitest";
import type { Paint } from "../document/design";
import { DesignDocument, type Draft } from "../document/document";
import type { Cell, Point } from "../geometry/names";
import { outlineOf, widthOf } from "../geometry/shape";
import { cellsCrossed } from "../strokes/crossings";
import { centres, chance, lineOf, samples } from "../testing/kinds";
import { fillTool } from "./fill";
import { NO_KEYS, type Ground, type Keys } from "./tool";

const navy = "#22335c";
const red = "#c8452f";

describe.each(samples())("Fill on $name", (sample) => {
  const { field } = sample;
  const line = lineOf(sample, 3);
  const path = centres(sample, line);

  function sheet() {
    const document = new DesignDocument(sample.document.toDesign());
    const ground: Ground = { document, drawing: "start", field };
    const fills = () => Object.fromEntries([...document.marks("start")].map(([key, mark]) => [key, (mark.look as { paint: Paint }).paint]));
    const open = (paint: Paint, press: Point, keys: Partial<Keys> = {}) => {
      const draft: Draft = document.begin();
      return { draft, stroke: fillTool({ paint }).start(ground, draft, press, { ...NO_KEYS, ...keys }) };
    };
    const drag = (paint: Paint, points: readonly Point[], keys: Partial<Keys> = {}) => {
      const { draft, stroke } = open(paint, points[0]!, keys);
      for (const point of points.slice(1)) stroke.move(point);
      draft.commit();
      return fills();
    };
    return { document, ground, fills, open, drag };
  }
  const painted = (cells: readonly Cell[], paint: Paint) => Object.fromEntries(cells.map((cell) => [`fill|${cell}`, paint]));

  it("fills the pressed cell, and every cell one fast movement passes", () => {
    expect(sheet().drag(navy, [path[0]!])).toEqual(painted([line[0]!], navy));
    const fast = sheet().drag(navy, [path[0]!, path[2]!]);
    expect(Object.keys(fast)).toEqual(expect.arrayContaining(line.map((cell) => `fill|${cell}`)));
  });

  it("clears on a click what has its colour, and paints over any other", () => {
    const { drag } = sheet();
    drag(navy, [path[0]!]);
    expect(drag(red, [path[0]!])).toEqual(painted([line[0]!], red));
    expect(drag(red, [path[0]!])).toEqual({});
  });

  it("lets the first cell decide the whole drag", () => {
    const { drag } = sheet();
    drag(red, [path[1]!]);
    expect(drag(navy, path)).toEqual(painted(line, navy));
    drag(red, [path[1]!]);
    // From the same colour it erases, whatever it passes.
    expect(drag(navy, path)).toEqual({});
    drag(red, [path[0]!]);
    // From another colour it replaces, and goes on drawing over its own.
    drag(navy, [path[1]!]);
    expect(drag(navy, path)).toEqual(painted(line, navy));
  });

  it("puts back what was there when the drag is backed up, drawing or erasing", () => {
    const { drag, fills } = sheet();
    drag(red, [path[2]!]);
    expect(drag(navy, [...path, path[1]!])).toEqual({ ...painted(line.slice(0, 2), navy), [`fill|${line[2]}`]: red });
    expect(drag(navy, [...path, path[0]!])).toEqual({ [`fill|${line[1]}`]: navy, [`fill|${line[2]}`]: red });
    expect(fills()).not.toHaveProperty([`fill|${line[0]}`]);
  });

  it("erases any colour with the right button", () => {
    const { drag } = sheet();
    drag(red, [path[0]!]);
    drag(navy, [path[1]!]);
    expect(drag(navy, path, { erase: true })).toEqual({});
  });

  it("is one step of the history, and none when it is dropped or changes nothing", () => {
    const { document, drag, open, fills } = sheet();
    drag(navy, path);
    expect(document.undo()).toBe("start");
    expect(fills()).toEqual({});
    expect(document.canUndo).toBe(false);
    document.redo();
    expect(fills()).toEqual(painted(line, navy));
    const { draft, stroke } = open(red, path[0]!);
    stroke.move(path[2]!);
    draft.drop();
    expect(fills()).toEqual(painted(line, navy));
    drag(navy, [path[0]!], { erase: true });
    drag(navy, [path[0]!], { erase: true });
    document.undo();
    expect(fills()).toEqual(painted(line, navy));
  });

  it("takes a cell only where the path gets a tenth of its width into it, and the pressed one anywhere", () => {
    const { lattice } = field;
    const [cell] = line;
    const outline = outlineOf(lattice, cell!);
    const [p, q] = [outline[0]!, outline[1]!];
    const length = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const along: Point = [(q[0] - p[0]) / length, (q[1] - p[1]) / length];
    const width = widthOf(lattice, cell!);
    /** A short way beside the middle of the first side, this far into the cell. */
    const beside = (share: number) => [0.45, 0.55].map((t): Point => [
      p[0] + along[0] * length * t - along[1] * share * width,
      p[1] + along[1] * length * t + along[0] * share * width,
    ]) as [Point, Point];
    const crossed = (share: number) => cellsCrossed(lattice, ...beside(share), () => 0.1, cell);
    expect(crossed(0.09)).not.toContain(cell);
    expect(crossed(0.11)).toContain(cell);
    expect(sheet().drag(navy, [beside(0.03)[0]])).toEqual(painted([cell!], navy));
    // Back at the point that was pressed, only its cell is left.
    expect(sheet().drag(navy, [beside(0.03)[0], path[1]!, path[2]!, path[1]!, beside(0.03)[0]])).toEqual(painted([cell!], navy));
  });

  it("leaves nothing behind on random paths out and back, however they are split into events", () => {
    const random = chance(7);
    const cells = [...field.cells];
    for (let round = 0; round < 60; round++) {
      const points = Array.from({ length: 2 + Math.floor(random() * 4) }, (): Point => {
        const cell = outlineOf(field.lattice, cells[Math.floor(random() * cells.length)]!);
        const weights = cell.map(() => random());
        const total = weights.reduce((sum, weight) => sum + weight, 0);
        return [0, 1].map((i) => cell.reduce((sum, p, j) => sum + (p[i]! * weights[j]!) / total, 0)) as unknown as Point;
      });
      const split = (from: Point[]) => from.flatMap((p, i) => {
        const next = from[i + 1];
        if (!next) return [p];
        const stops = Array.from({ length: Math.floor(random() * 4) }, () => random()).sort();
        return [p, ...stops.map((t): Point => [p[0] + (next[0] - p[0]) * t, p[1] + (next[1] - p[1]) * t])];
      });
      const { drag } = sheet();
      const once = drag(navy, split(points));
      expect(sheet().drag(navy, split(points))).toEqual(once);
      const back = sheet().drag(navy, [...split(points), ...split(points.toReversed())]);
      expect(Object.keys(back)).toHaveLength(1);
    }
  });
});
