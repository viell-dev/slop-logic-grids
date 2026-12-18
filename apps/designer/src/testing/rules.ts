/**
 * The rules that every drawing tool follows, against every tool and every kind of grid. A new tool joins SUBJECTS and has
 * to pass all of them, apart from the exceptions that section 5 of the plan lists, which are entries of SUBJECTS too.
 * Each has a file of its own in `tools/rules/`, so that they run side by side: this is most of the work of all the tests.
 * What only one tool does is tested beside it.
 */
import { describe, expect, it } from "vitest";
import { keyOf, type AreaMark, type Key, type LineMark, type Mark } from "../document/design";
import { DesignDocument } from "../document/document";
import { lineKeys, stretchName } from "../document/lines";
import { stopPoint, stopsFrom } from "../strokes/stops";
import type { Place, Point } from "../geometry/names";
import { centreOf, cross, distance, sidesOf, subtract } from "../geometry/shape";
import { towards } from "../geometry/arrows";
import { centres, chance, lineOf, samples, type Sample } from "./kinds";
import { chopped, wander } from "./paths";
import { compareKeys } from "../document/writeFile";
import { areaTool, type AreaSettings } from "../tools/area";
import { borderTool } from "../tools/border";
import { fillTool } from "../tools/fill";
import { lineTool, type LineSettings } from "../tools/line";
import { symbolTool, type SymbolSettings } from "../tools/symbol";
import { textTool, type TextSettings } from "../tools/text";
import { NO_KEYS, type DrawingTool, type Keys } from "../tools/tool";

/** Random paths for each tool, grid and state of Shift. `PATHS=2000 npm test` tries more of them. */
const PATHS = Number(process.env.PATHS ?? 40);

interface Subject {
  tool: "Fill" | "Border" | "Text" | "Symbol" | "Line" | "Area";
  /** The tool with the first look, and with another one. */
  first: DrawingTool;
  other: DrawingTool;
  /** Three places in a row, and points for the hand: one path that visits all three, and the part of it for each. */
  row(sample: Sample): { keys: Key[]; path: Point[]; part(place: number): Point[] };
  /** Whether a press and release draws. */
  clicks: boolean;
  /**
   * Whether a drag with the left button draws. Text's puts the caret there or picks places, and typing writes: one of
   * the exceptions of section 5 of the plan. The rules of the right button hold for it all the same.
   */
  draws: boolean;
  /** Whether Ctrl keeps a second mark beside the one there, as Text, Symbol, Line and Area do, where the others replace it. */
  ctrlAdds?: boolean;
  /**
   * Whether a drag that starts on its own look and steps out of it goes on from it, as an area grows. Areas are joined up,
   * so their first step decides and not the press: only a first step that stays on the area erases.
   */
  grows?: boolean;
  /**
   * The marks as the rules see them, for a kind that is not kept by place: each place that a line runs along, with the
   * looks of the lines there in the order they were drawn. Others stay as they are.
   */
  seen?(marks: Record<Key, Mark>): Record<string, unknown>;
  /** What a place holds after one tool has drawn there, and then each of several more with Ctrl. */
  holds?(tools: readonly DrawingTool[]): unknown;
}

const TEXT: TextSettings = { ink: "#22335c", size: 0.6, weight: 400, face: "sans", lands: "cell", turn: 0, single: true, continues: false };

const SYMBOL: SymbolSettings = { shape: "dot", ink: "#22335c", size: 0.3, lands: "cell", turn: 0, aims: true };

const LINE: LineSettings = { ink: "#22335c", width: 0.1, dash: "solid", ends: ["none", "none"], through: "cell" };

const AREA: AreaSettings = { outline: "dashes", ink: "#22335c", width: 0.04, label: false };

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
    draws: true,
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
    draws: true,
  },
  {
    tool: "Text",
    first: textTool(TEXT),
    other: textTool({ ...TEXT, ink: "#c8452f" }),
    row(sample) {
      const cells = lineOf(sample, 3);
      const path = centres(sample, cells);
      return { keys: cells.map((cell) => keyOf("text", cell)), path, part: (place) => [path[place]!] };
    },
    clicks: false,
    draws: false,
    ctrlAdds: true,
  },
  {
    tool: "Symbol",
    first: symbolTool(SYMBOL),
    other: symbolTool({ ...SYMBOL, shape: "star" }),
    row(sample) {
      const cells = lineOf(sample, 3);
      const path = centres(sample, cells);
      return { keys: cells.map((cell) => keyOf("symbol", cell)), path, part: (place) => [path[place]!] };
    },
    clicks: true,
    draws: true,
    ctrlAdds: true,
  },
  {
    tool: "Line",
    first: lineTool(LINE),
    other: lineTool({ ...LINE, ink: "#c8452f" }),
    row(sample) {
      const cells = cellsFrom(sample, 4);
      const path = centres(sample, cells);
      const keys = cells.slice(1).map((cell, i) => stretchName(cells[i]!, cell));
      return { keys, path, part: (place) => path.slice(place, place + 2) };
    },
    clicks: false,
    draws: true,
    ctrlAdds: true,
    seen(marks) {
      const seen: Record<string, unknown> = Object.fromEntries(Object.entries(marks).filter(([key]) => !key.startsWith("line|")));
      for (const key of lineKeys(new Map(Object.entries(marks)))) {
        const { look, runs } = marks[key] as LineMark;
        const stretches = new Set(runs.flatMap((run) => run.slice(1).map((stop, i) => stretchName(run[i]!, stop))));
        for (const stretch of stretches) seen[stretch] = [...((seen[stretch] as unknown[]) ?? []), look];
      }
      return seen;
    },
    holds: (tools) => tools.map((tool) => tool.sample().look),
  },
  {
    tool: "Area",
    first: areaTool(AREA),
    other: areaTool({ ...AREA, ink: "#c8452f" }),
    row(sample) {
      const cells = lineOf(sample, 3);
      const path = centres(sample, cells);
      return { keys: cells, path, part: (place) => [path[place]!] };
    },
    clicks: true,
    draws: true,
    ctrlAdds: true,
    grows: true,
    // Each cell, with the looks of the areas there in the order they were drawn.
    seen(marks) {
      const seen: Record<string, unknown[]> = {};
      const areas = Object.keys(marks).filter((key) => key.startsWith("area|")).sort(compareKeys);
      for (const key of areas) for (const cell of (marks[key] as AreaMark).cells) (seen[cell] ??= []).push(marks[key]!.look);
      return { ...Object.fromEntries(Object.entries(marks).filter(([key]) => !key.startsWith("area|"))), ...seen };
    },
    holds: (tools) => tools.map((tool) => tool.sample().look),
  },
];

/** Cells in a line, and where the grid has no line that long, one more that turns off at its end. */
function cellsFrom(sample: Sample, length: number): Place[] {
  const { lattice } = sample.field;
  try {
    return lineOf(sample, length);
  } catch {
    const cells = cellsFrom(sample, length - 1);
    const [before, last] = cells.slice(-2) as [Place, Place];
    const away = (cell: Place) => distance(centreOf(lattice, cell), centreOf(lattice, before));
    const next = sidesOf(lattice, last).flatMap((side) => lattice.beside(side)).filter((cell) => !cells.includes(cell));
    return [...cells, next.sort((a, b) => away(b) - away(a))[0]!];
  }
}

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

export function testRules(name: Subject["tool"]): void {
  const cases = SUBJECTS.filter(({ tool }) => tool === name).flatMap((subject) => samples().map((sample) => ({ subject, sample, tool: name, grid: sample.name })));
  describe.each(cases)("$tool on $grid", ({ subject, sample }) => {
    const { first, other, clicks, draws, ctrlAdds, grows } = subject;
    const { keys, path, part } = subject.row(sample);
    const { field } = sample;
    const seen = subject.seen ?? ((marks: Record<Key, Mark>) => marks);
    /** What a place holds after the tools have drawn there, the later ones with Ctrl, as a place of its own for each. */
    const holding = (place: number, ...tools: DrawingTool[]): Record<string, unknown> => subject.holds
      ? { [keys[place]!]: subject.holds(tools) }
      : Object.fromEntries(tools.map((tool, i) => [i ? `${keys[place]}~${i}` : keys[place]!, tool.sample()]));

    function sheet() {
      const document = new DesignDocument(sample.document.toDesign());
      const marks = () => seen(Object.fromEntries(document.marks("start")) as Record<Key, Mark>);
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
      /** Puts the marks of a tool on all three places of an entry's row, as drawing them there would. */
      const putAll = (entry: Subject, tool = entry.first) => {
        const row = entry.row(sample);
        if (entry.draws) return drag(tool, row.path);
        document.edit((draft) => { for (const key of row.keys) draft.set("start", key, tool.sample()); });
        return marks();
      };
      /** Puts marks of a tool on empty places of the row, one at a time. */
      const put = (tool: DrawingTool, ...places: number[]) => {
        for (const place of places) {
          if (draws) drag(tool, part(place));
          else document.edit((draft) => draft.set("start", keys[place]!, tool.sample()));
        }
        return marks();
      };
      return { document, marks, open, drag, put, putAll };
    }
    const drawn = (tool: DrawingTool, ...places: number[]) => Object.assign({}, ...places.map((place) => holding(place, tool))) as Record<string, unknown>;

    it.runIf(!draws)("changes nothing with a drag of the left button, which only picks places", () => {
      const { put, drag } = sheet();
      const before = put(other, 0, 1);
      expect(drag(first, path)).toEqual(before);
      expect(drag(first, [path[0]!])).toEqual(before);
    });

    it.runIf(draws)("draws every place on the way, in one fast movement as well as in many", () => {
      expect(sheet().drag(first, path)).toEqual(drawn(first, 0, 1, 2));
      expect(sheet().drag(first, chopped(path, chance(3)))).toEqual(drawn(first, 0, 1, 2));
      const passed = Object.keys(sheet().drag(first, [path[0]!, path.at(-1)!]));
      // Where the grid does not let the three lie in a line, a straight movement misses some.
      if (path.every((p) => awayFromLine(p, path[0]!, path.at(-1)!) < 0.3)) expect(passed).toEqual(expect.arrayContaining(keys));
    });

    it(clicks ? "draws on a click" : "draws nothing on a click", () => {
      expect(sheet().drag(first, [path[0]!])).toEqual(clicks ? drawn(first, 0) : {});
    });

    it.runIf(draws)("erases the same look and replaces another one", () => {
      const { drag } = sheet();
      drag(first, part(0));
      expect(drag(other, part(0))).toEqual(drawn(other, 0));
      expect(drag(other, part(0))).toEqual({});
    });

    it.runIf(draws && !ctrlAdds)("ignores Ctrl, because a place holds one of its marks", () => {
      const { drag } = sheet();
      const ctrl = { ctrl: true };
      drag(first, part(0));
      expect(drag(other, part(0), ctrl)).toEqual(drawn(other, 0));
      expect(drag(other, part(0), ctrl)).toEqual({});
      expect(drag(first, path, ctrl)).toEqual(drawn(first, 0, 1, 2));
    });

    it.runIf(draws && ctrlAdds)("keeps a second mark beside the first with Ctrl, and a third", () => {
      const { drag } = sheet();
      const ctrl = { ctrl: true };
      drag(first, part(0));
      expect(drag(other, part(0), ctrl)).toEqual(holding(0, first, other));
      expect(drag(first, part(0), ctrl)).toEqual(holding(0, first, other, first));
    });

    it.runIf(draws)("lets the start decide the whole drag", () => {
      const { drag } = sheet();
      drag(other, part(1));
      expect(drag(first, path)).toEqual(drawn(first, 0, 1, 2));
      drag(other, part(1));
      // It starts on its own look and erases, whatever it passes. A first step out of an area grows it instead.
      expect(drag(first, path)).toEqual(grows ? drawn(first, 0, 1, 2) : {});
      drag(other, part(0));
      drag(first, part(1));
      // It starts on another look and draws, also over its own.
      expect(drag(first, path)).toEqual(drawn(first, 0, 1, 2));
    });

    it("puts back what the right button erased when it is backed up", () => {
      const back = [...path, path.at(-2)!];
      const { put, drag } = sheet();
      put(first, 0, 1, 2);
      expect(drag(first, back, { erase: true })).toEqual(drawn(first, 2));
    });

    it.runIf(draws)("puts back what was there when it is backed up", () => {
      const back = (places: number) => [...path, ...path.slice(0, -1).toReversed().slice(0, places)];
      const { drag } = sheet();
      drag(other, part(2));
      expect(drag(first, back(1))).toEqual({ ...drawn(first, 0, 1), ...drawn(other, 2) });
      // Now it erases, and what it has erased comes back as well.
      expect(drag(first, back(2))).toEqual({ ...drawn(first, 1), ...drawn(other, 2) });
    });

    it("erases any look with the right button", () => {
      const { put, drag } = sheet();
      put(other, 0);
      put(first, 1);
      expect(drag(first, path, { erase: true })).toEqual({});
    });

    it("erases in one step of the history, and in none when it is dropped", () => {
      const { document, marks, put, drag, open } = sheet();
      const before = put(first, 0, 1, 2);
      const { draft, stroke } = open(first, path[0]!, { erase: true });
      for (const point of path) stroke.move(point);
      draft.drop();
      expect(marks()).toEqual(before);
      expect(drag(first, path, { erase: true })).toEqual({});
      document.undo();
      expect(marks()).toEqual(before);
    });

    it.runIf(draws)("is one step of the history, and none when it is dropped or changes nothing", () => {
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
      const { drag, putAll } = sheet();
      for (const entry of SUBJECTS) if (entry !== subject) putAll(entry);
      const before = putAll(subject);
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
}
