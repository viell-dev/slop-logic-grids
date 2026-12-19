import { describe, expect, it } from "vitest";
import type { ClueBlock, FillMark, GridEntry, Paint, TextMark } from "../document/design";
import { DesignDocument, type Draft } from "../document/document";
import { newDesign, rectangle } from "../document/newDesign";
import { spokeName, type Cell, type Point } from "../geometry/names";
import { centreOf, outlineOf, pointOf, sidesOf, widthOf } from "../geometry/shape";
import { paintPlaces } from "../strokes/paint";
import { Walk } from "../strokes/walk";
import { centres, chance, lineOf, samples } from "../testing/kinds";
import { chopped, wander } from "../testing/paths";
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

  it("backs up through the cells it took whole after Shift was pressed during the drag", () => {
    const { open, fills } = sheet();
    const { draft, stroke } = open(navy, path[0]!);
    stroke.move(path[1]!);
    stroke.move(path[2]!, true);
    stroke.move(path[1]!);
    stroke.move(path[0]!);
    draft.commit();
    expect(fills()).toEqual(painted([line[0]!], navy));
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

  it("takes a cell as soon as the path is in it, also just inside its side", () => {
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
    const places = paintPlaces(lattice, () => false, false);
    expect(new Walk(lattice, places, cell).passed(...beside(0.01))).toContain(cell);
    expect(sheet().drag(navy, [beside(0.03)[0]])).toEqual(painted([cell!], navy));
    // Back at the point that was pressed, only its cell is left.
    expect(sheet().drag(navy, [beside(0.03)[0], path[1]!, path[2]!, path[1]!, beside(0.03)[0]])).toEqual(painted([cell!], navy));
  });

  // Across a gap, and between the slots of a clue block, cells lie apart and a drag goes from one to the next.
  it.runIf(!field.block && !sample.name.includes("gap"))("paints cells that share sides, also where the hand cuts across a corner", () => {
    const { lattice } = field;
    const random = chance(5);
    for (let round = 0; round < 20; round++) {
      const points = wander(field, random);
      const cells = Object.keys(sheet().drag(navy, chopped(points, random))).map((key) => key.slice("fill|".length));
      // Every cell after the first shares a side with one painted before it.
      const sharing = (a: Cell, b: Cell) => sidesOf(lattice, a).some((side) => sidesOf(lattice, b).includes(side));
      const joined = new Set([cells[0]]);
      for (let grown = true; grown;) {
        grown = false;
        for (const cell of cells) if (!joined.has(cell) && [...joined].some((other) => sharing(cell, other!))) [grown] = [true, joined.add(cell)];
      }
      expect(joined.size).toBe(cells.length);
    }
  });

  it.runIf(!field.block)("passes a cell between where the path goes exactly through a corner, and takes it back on the way back", () => {
    const { lattice } = field;
    const [start] = line as [Cell];
    const centre = centreOf(lattice, start);
    for (const corner of lattice.corners(start)) {
      // From the middle of the cell straight through the corner, as far again.
      const [x, y] = pointOf(lattice, corner);
      const across: Point = [2 * x - centre[0], 2 * y - centre[1]];
      const far = lattice.cellAt(across);
      if (!far || lattice.corners(far).filter((one) => lattice.corners(start).includes(one)).length !== 1) continue;
      const cells = Object.keys(sheet().drag(navy, [centre, across])).map((key) => key.slice("fill|".length));
      expect(cells).toContain(far);
      expect(cells.length).toBeGreaterThan(2);
      const sharing = (a: Cell, b: Cell) => sidesOf(lattice, a).some((side) => sidesOf(lattice, b).includes(side));
      expect(cells.every((cell) => cells.some((other) => other !== cell && sharing(cell, other)))).toBe(true);
      expect(sheet().drag(navy, [centre, across, centre])).toEqual(painted([start], navy));
    }
  });

  it("takes a cell back only when the path has left it, also after a press close to one of the sides", () => {
    const { lattice } = field;
    const [first, next] = [line[0]!, line[1]!];
    /** Close to the middle of a side of a cell, this share of the way in to the centre. */
    const nearSide = (cell: Cell, side: number, share: number): Point => {
      const outline = outlineOf(lattice, cell);
      const [a, b] = [outline[side]!, outline[(side + 1) % outline.length]!];
      const [centre, middle] = [centreOf(lattice, cell), [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]];
      return [middle[0]! + (centre[0] - middle[0]!) * share, middle[1]! + (centre[1] - middle[1]!) * share];
    };
    const towards = centreOf(lattice, first);
    const away = (p: Point) => Math.hypot(p[0] - towards[0], p[1] - towards[1]);
    const facing = outlineOf(lattice, next).map((_, side) => nearSide(next, side, 0.02)).reduce((a, b) => (away(b) < away(a) ? b : a));
    outlineOf(lattice, first).forEach((_, side) => {
      expect(sheet().drag(navy, [nearSide(first, side, 0.01), path[1]!, facing])).toEqual(painted([first, next], navy));
    });
  });

  it("leaves nothing behind on random paths out and back, however they are split into events", () => {
    const random = chance(7);
    for (let round = 0; round < 60; round++) {
      const points = wander(field, random);
      const once = sheet().drag(navy, chopped(points, random));
      expect(sheet().drag(navy, chopped(points, random))).toEqual(once);
      const back = sheet().drag(navy, [...chopped(points, random), ...chopped(points.toReversed(), random)]);
      expect(Object.keys(back)).toHaveLength(1);
    }
  });
});

describe("Fill on clue slots thinner than a step along the path", () => {
  it("takes the slots that one fast movement crosses", () => {
    const look = { dots: true, lines: "none", frame: "none" } as const;
    const top: ClueBlock = { kind: "clues", name: "", of: "g", axis: "y", end: "start", depth: 1, slot: 0.1, gap: 0, shifts: true, look: { boxes: "box" } };
    const drag = (points: readonly Point[]) => {
      const document = new DesignDocument({
        id: "test", title: "", rules: "", colours: [], start: new Map(), end: new Map(),
        grids: new Map<string, GridEntry>([["g", { kind: "square", name: "", at: [0, 0], unit: 1, cells: rectangle(2, 1), gaps: [], look }], ["t", top]]),
      });
      const draft = document.begin();
      const ground: Ground = { document, drawing: "start", field: document.fields.get("t")! };
      const stroke = fillTool({ paint: navy }).start(ground, draft, points[0]!, NO_KEYS);
      for (const point of points.slice(1)) stroke.move(point);
      draft.commit();
      return [...document.marks("start").keys()].sort();
    };
    // In pixels at 100 %, from just beside the first slot, across its corner and away.
    const [a, b, c] = ([[-1, -3], [1, -5], [27, -31]] as const).map(([x, y]): Point => [x / 56, y / 56]);
    expect(drag([a!, c!])).toContain("fill|t/f:0;0");
    expect(drag([a!, c!])).toEqual(drag([a!, b!, c!]));
  });
});

describe("Fill on a square grid", () => {
  const document = () => new DesignDocument(newDesign({ kind: "square", columns: 3, rows: 3 }));
  const fillAlong = (points: readonly Point[]) => {
    const own = document();
    const ground: Ground = { document: own, drawing: "start", field: own.fields.list[0]! };
    const draft = own.begin();
    const stroke = fillTool({ paint: navy }).start(ground, draft, points[0]!, { ...NO_KEYS, shift: true });
    for (const point of points.slice(1)) stroke.move(point);
    draft.commit();
    return [...own.marks("start").keys()];
  };

  it("takes the same wedges along a diagonal however the movement is split", () => {
    // Pixels at 100% from the upper left corner of the second cell: every point lies on its diagonal.
    const at = (x: number, y: number): Point => [1 + x / 56, y / 56];
    const whole = fillAlong([at(6, 6), at(26, 26), at(6, 6)]);
    expect(fillAlong([at(6, 6), at(26, 26), at(17, 17), at(6, 6)])).toEqual(whole);
    expect(whole).toHaveLength(1);
  });

  it("goes slantwise with two arrows, and its cursor leaves a piece that undo has taken away", () => {
    const own = document();
    const field = own.fields.list[0]!;
    const ground: Ground = { document: own, drawing: "start", field };
    const { lattice } = field;
    const tool = fillTool({ paint: navy });
    expect(tool.cursor.next(ground, lattice.cell(0, 0), [Math.SQRT1_2, Math.SQRT1_2], false)).toBe(lattice.cell(1, 1));
    // A piece of a cell that is no longer cut gives way to the cell.
    const cell = lattice.cell(1, 1);
    own.edit((draft) => [0, 4].forEach((spoke) => draft.set("start", `border|${spokeName(cell, spoke)}`, { look: { ink: "auto", width: 0.1, dash: "solid" } })));
    const piece = tool.cursor.near(ground, [1.8, 1.2])!;
    expect(piece).not.toBe(cell);
    expect(tool.cursor.kept!(ground, piece)).toBe(piece);
    own.undo();
    expect(tool.cursor.kept!(ground, piece)).toBe(cell);
  });
});

describe("Fill on a text that fills its cell with a paint", () => {
  const look = { ink: "auto", size: 0.6, weight: 700, face: "sans" } as const;
  const clue = (text: string, backingPaint: Paint = navy): TextMark => ({ look: { ...look, backing: "place", backingPaint }, text });
  /** Three cells in a row: the middle one has the text. */
  function sheet(text: TextMark) {
    const document = new DesignDocument(newDesign({ kind: "square", columns: 3, rows: 1 }));
    const ground: Ground = { document, drawing: "start", field: document.fields.list[0]! };
    document.edit((draft) => draft.set("start", "text|g1/f:1,0", text));
    const drag = (paint: Paint, points: readonly Point[], keys: Partial<Keys> = {}) => {
      const draft = document.begin();
      const stroke = fillTool({ paint }).start(ground, draft, points[0]!, { ...NO_KEYS, ...keys });
      for (const point of points.slice(1)) stroke.move(point);
      draft.commit();
      return Object.fromEntries(document.marks("start"));
    };
    return { document, ground, drag };
  }
  const key = "text|g1/f:1,0";

  it("gives it another paint, and takes the same paint off and leaves the number", () => {
    const { drag, document } = sheet(clue("3"));
    expect(drag(red, [[1.5, 0.5]])).toEqual({ [key]: clue("3", red) });
    expect(drag(red, [[1.5, 0.5]])).toEqual({ [key]: { look, text: "3" } });
    document.undo();
    document.undo();
    expect(Object.fromEntries(document.marks("start"))).toEqual({ [key]: clue("3") });
    // With the paint off, Fill paints the cell below the number.
    drag(navy, [[1.5, 0.5]], { erase: true });
    expect(drag(red, [[1.5, 0.5]])).toEqual({ [key]: { look, text: "3" }, "fill|g1/f:1,0": { look: { paint: red } } });
  });

  it("takes a clue without a number away with its paint", () => {
    expect(sheet(clue("")).drag(red, [[1.5, 0.5]], { erase: true })).toEqual({});
  });

  it("splits two colours as it does in a cell, also where the press is on a wedge of it", () => {
    const split: Paint = { split: [navy, red] };
    const { drag, ground } = sheet(clue("3"));
    expect(fillTool({ paint: navy }).aim(ground, [1.5, 0.1], { ...NO_KEYS, shift: true })).toBe("g1/f:1,0");
    const turned = fillTool({ paint: { split: [red, navy] } }).click(ground, "g1/f:1,0", NO_KEYS, [1.5, 0.5]);
    expect(turned).toEqual([{ key, value: { ...clue("3", split), from: 4 } }]);
    expect(drag(split, [[1.5, 0.1]], { shift: true })).toEqual({ [key]: clue("3", split) });
  });

  it("takes it along in a drag over cells, and backs out of it", () => {
    const { drag } = sheet(clue("3"));
    const filled = { look: { paint: red } };
    expect(drag(red, [[0.5, 0.5], [1.5, 0.5], [0.5, 0.5]])).toEqual({ [key]: clue("3"), "fill|g1/f:0,0": filled });
    expect(drag(red, [[2.5, 0.5], [0.5, 0.5]])).toEqual({ [key]: clue("3", red), "fill|g1/f:0,0": filled, "fill|g1/f:2,0": filled });
  });

  it("leaves a fill that lies hidden under it alone, however much of the cell one drag passes", () => {
    const { drag, document } = sheet(clue("3"));
    const below: FillMark = { look: { paint: red } };
    document.edit((draft) => draft.set("start", "fill|g1/f:1,0", below));
    expect(drag(navy, [[1.5, 0.1], [1.9, 0.5], [1.5, 0.9], [1.1, 0.5]], { erase: true, shift: true })).toEqual({ [key]: { look, text: "3" }, "fill|g1/f:1,0": below });
  });

  it("paints below a text with any other backing", () => {
    const disc: TextMark = { look: { ...look, backing: "disc", backingPaint: navy }, text: "3" };
    expect(sheet(disc).drag(red, [[1.5, 0.5]])).toEqual({ [key]: disc, "fill|g1/f:1,0": { look: { paint: red } } });
  });
});
