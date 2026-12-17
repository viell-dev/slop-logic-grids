/**
 * The rules that every drawing tool follows, against every tool and every kind of grid. A new tool joins SUBJECTS and has
 * to pass all of them. What only one tool does is tested beside it.
 */
import { describe, expect, it } from "vitest";
import { keyOf, type Key, type Mark } from "../document/design";
import { DesignDocument } from "../document/document";
import { stopPoint, stopsFrom } from "../strokes/stops";
import type { Place, Point } from "../geometry/names";
import { cross, distance, subtract } from "../geometry/shape";
import { towards } from "../geometry/arrows";
import { centres, chance, lineOf, samples, type Sample } from "../testing/kinds";
import { chopped, wander } from "../testing/paths";
import { borderTool } from "./border";
import { fillTool } from "./fill";
import { NO_KEYS, type DrawingTool, type Keys } from "./tool";

/** Random paths for each tool, grid and state of Shift. `PATHS=2000 npm test` tries more of them. */
const PATHS = Number(process.env.PATHS ?? 40);

interface Subject {
  tool: string;
  /** The tool with the first look, and with another one. */
  first: DrawingTool;
  other: DrawingTool;
  /** Three places in a row, and points for the hand: one path that visits all three, and the part of it for each. */
  row(sample: Sample): { keys: Key[]; path: Point[]; part(place: number): Point[] };
  /** Whether a press and release draws. */
  clicks: boolean;
}

const SUBJECTS: readonly Subject[] = [
  {
    tool: "Fill",
    first: fillTool({ paint: "#22335c" }),
    other: fillTool({ paint: "#c8452f" }),
    row(sample) {
      const cells = lineOf(sample, 3);
      const path = centres(sample, cells);
      return { keys: cells.map((cell) => keyOf("fill", cell)), path, part: (place) => [path[place]!] };
    },
    clicks: true,
  },
  {
    tool: "Border",
    first: borderTool({ ink: "#2f6fbf", width: 0.1, dash: "solid" }),
    other: borderTool({ ink: "#2f6fbf", width: 0.25, dash: "solid" }),
    row(sample) {
      const corners = cornersFrom(sample, 4);
      const path = corners.map((corner) => stopPoint(sample.field.lattice, corner));
      const keys = corners.slice(1).map((corner, i) => keyOf("border", sample.field.lattice.side(corners[i]!, corner)!));
      return { keys, path, part: (place) => path.slice(place, place + 2) };
    },
    clicks: false,
  },
];

/** Corners that follow each other as straight as the grid allows. */
function cornersFrom({ field: { lattice }, start }: Sample, length: number): Place[] {
  const corners = lattice.corners(start).slice(0, 2);
  while (corners.length < length) {
    const [a, b] = corners.slice(-2).map((corner) => stopPoint(lattice, corner)) as [Point, Point];
    const way = subtract(b, a);
    const next = stopsFrom(lattice, corners.at(-1)!, false).filter((corner) => !corners.includes(corner));
    corners.push(towards(b, way, next.map((corner) => [corner, stopPoint(lattice, corner)] as const))!);
  }
  return corners;
}

const awayFromLine = (p: Point, a: Point, b: Point) => Math.abs(cross(subtract(b, a), subtract(p, a))) / distance(a, b);

const cases = SUBJECTS.flatMap((subject) => samples().map((sample) => ({ subject, sample, tool: subject.tool, grid: sample.name })));

describe.each(cases)("$tool on $grid", ({ subject, sample }) => {
  const { first, other, clicks } = subject;
  const { keys, path, part } = subject.row(sample);
  const { field } = sample;

  function sheet() {
    const document = new DesignDocument(sample.document.toDesign());
    const marks = () => Object.fromEntries(document.marks("start")) as Record<Key, Mark>;
    const open = (tool: DrawingTool, press: Point, held: Partial<Keys> = {}) => {
      const draft = document.begin();
      return { draft, stroke: tool.start({ document, drawing: "start", field }, draft, press, { ...NO_KEYS, ...held }) };
    };
    const drag = (tool: DrawingTool, points: readonly Point[], held: Partial<Keys> = {}) => {
      const { draft, stroke } = open(tool, points[0]!, held);
      for (const point of points.slice(1)) stroke.move(point);
      draft.commit();
      return marks();
    };
    return { document, marks, open, drag };
  }
  const drawn = (tool: DrawingTool, ...places: number[]) => Object.fromEntries(places.map((place) => [keys[place]!, tool.sample()]));

  it("draws every place on the way, in one fast movement as well as in many", () => {
    expect(sheet().drag(first, path)).toEqual(drawn(first, 0, 1, 2));
    expect(sheet().drag(first, chopped(path, chance(3)))).toEqual(drawn(first, 0, 1, 2));
    const passed = Object.keys(sheet().drag(first, [path[0]!, path.at(-1)!]));
    // Where the grid does not let the three lie in a line, a straight movement misses some.
    if (path.every((p) => awayFromLine(p, path[0]!, path.at(-1)!) < 0.3)) expect(passed).toEqual(expect.arrayContaining(keys));
  });

  it(clicks ? "draws on a click" : "draws nothing on a click", () => {
    expect(sheet().drag(first, [path[0]!])).toEqual(clicks ? drawn(first, 0) : {});
  });

  it("erases the same look and replaces another one", () => {
    const { drag } = sheet();
    drag(first, part(0));
    expect(drag(other, part(0))).toEqual(drawn(other, 0));
    expect(drag(other, part(0))).toEqual({});
  });

  it("ignores Ctrl, because a place holds one of its marks", () => {
    const { drag } = sheet();
    const ctrl = { ctrl: true };
    drag(first, part(0));
    expect(drag(other, part(0), ctrl)).toEqual(drawn(other, 0));
    expect(drag(other, part(0), ctrl)).toEqual({});
    expect(drag(first, path, ctrl)).toEqual(drawn(first, 0, 1, 2));
  });

  it("lets the start decide the whole drag", () => {
    const { drag } = sheet();
    drag(other, part(1));
    expect(drag(first, path)).toEqual(drawn(first, 0, 1, 2));
    drag(other, part(1));
    // It starts on its own look and erases, whatever it passes.
    expect(drag(first, path)).toEqual({});
    drag(other, part(0));
    drag(first, part(1));
    // It starts on another look and draws, also over its own.
    expect(drag(first, path)).toEqual(drawn(first, 0, 1, 2));
  });

  it("puts back what was there when it is backed up", () => {
    const back = (places: number) => [...path, ...path.slice(0, -1).toReversed().slice(0, places)];
    const { drag } = sheet();
    drag(other, part(2));
    expect(drag(first, back(1))).toEqual({ ...drawn(first, 0, 1), ...drawn(other, 2) });
    // Now it erases, and what it has erased comes back as well.
    expect(drag(first, back(2))).toEqual({ ...drawn(first, 1), ...drawn(other, 2) });
  });

  it("erases any look with the right button", () => {
    const { drag } = sheet();
    drag(other, part(0));
    drag(first, part(1));
    expect(drag(first, path, { erase: true })).toEqual({});
  });

  it("is one step of the history, and none when it is dropped or changes nothing", () => {
    const { document, marks, drag, open } = sheet();
    drag(first, path);
    document.undo();
    expect(marks()).toEqual({});
    expect(document.canUndo).toBe(false);
    document.redo();
    const { draft, stroke } = open(other, path[0]!);
    for (const point of path) stroke.move(point);
    draft.drop();
    expect(marks()).toEqual(drawn(first, 0, 1, 2));
    drag(first, part(0), { erase: true });
    drag(first, part(0), { erase: true });
    document.undo();
    expect(marks()).toEqual(drawn(first, 0, 1, 2));
  });

  it("leaves what it passes of other tools alone", () => {
    const { drag } = sheet();
    const others = SUBJECTS.filter((entry) => entry !== subject);
    for (const entry of others) drag(entry.first, entry.row(sample).path);
    const before = drag(first, path);
    expect(before).toMatchObject(drawn(first, 0, 1, 2));
    expect(drag(first, path, { erase: true })).toEqual(Object.fromEntries(Object.entries(before).filter(([key]) => !keys.includes(key))));
  });

  it.each([false, true])("leaves nothing behind on random paths out and back, however they are split (Shift %s)", (shift) => {
    const random = chance(7);
    for (let round = 0; round < PATHS; round++) {
      const points = wander(field, random);
      const once = sheet().drag(first, chopped(points, random), { shift });
      expect(sheet().drag(first, chopped(points, random), { shift })).toEqual(once);
      const back = sheet().drag(first, [...chopped(points, random), ...chopped(points.toReversed(), random)], { shift });
      expect(Object.keys(back)).toHaveLength(clicks ? 1 : 0);
    }
  }, 5_000 + PATHS * 100);
});
