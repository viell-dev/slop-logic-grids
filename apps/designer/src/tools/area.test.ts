/** Area: how a drag grows, shrinks, begins and takes areas, and where its label goes. */
import { describe, expect, it } from "vitest";
import type { AreaMark } from "../document/design";
import { DesignDocument } from "../document/document";
import { newDesign, type Size } from "../document/newDesign";
import { readDesign } from "../document/readFile";
import { compareKeys, writeDesign } from "../document/writeFile";
import type { KindName } from "../geometry/kinds";
import type { Point } from "../geometry/names";
import { centreOf, pointOf } from "../geometry/shape";
import { areaTool, labelPlace, type AreaSettings } from "./area";
import { NO_KEYS, type Ground, type Keys } from "./tool";

const CAGE: AreaSettings = { outline: "dashes", ink: "#1a2030", width: 0.04, label: false };
const RED: AreaSettings = { ...CAGE, ink: "#c8452f" };
const REGION: AreaSettings = { outline: "sides", ink: "#22335c", width: 0.08, label: false };

/** The centre of a cell of the grid. */
const at = (column: number, row: number): Point => [column + 0.5, row + 0.5];

function sheet(kind: KindName = "square") {
  const size: Size = kind === "square" ? { kind, columns: 5, rows: 5 } : { kind: "triangle", side: 5 };
  const document = new DesignDocument(newDesign(size, { dots: true, lines: "dotted", frame: "thin" }));
  const field = document.fields.list[0]!;
  const ground: Ground = { document, drawing: "start", field };
  /** A press at the first point, a drag through the others, and letting go. A single point is a click. */
  const drag = (settings: AreaSettings, points: readonly Point[], held: Partial<Keys> = {}) => {
    const tool = areaTool(settings);
    const draft = document.begin();
    const stroke = tool.start(ground, draft, points[0]!, { ...NO_KEYS, ...held });
    points.forEach((point, i) => i > 0 && stroke.move(point, held.shift));
    draft.commit();
    return tool.begun;
  };
  /** The areas of Start in the order they are drawn: their ink, outline and cells. */
  const areas = () => [...document.marks("start")].filter(([key]) => key.startsWith("area|")).sort(([a], [b]) => compareKeys(a, b)).map(([, mark]) => {
    const { look: { ink, outline }, cells } = mark as AreaMark;
    return { ink, outline, cells: cells.map((cell) => cell.replace(/^g1\//, "")) };
  });
  return { document, field, ground, drag, areas };
}

const area = (settings: AreaSettings, cells: string) => ({ ink: settings.ink, outline: settings.outline, cells: cells.split(" ") });

describe("drawing", () => {
  it("draws one area over the cells a drag passes, and the cells round a corner that the path goes exactly through", () => {
    const { drag, areas } = sheet();
    drag(CAGE, [at(0, 0), at(1, 0), at(2, 1)]);
    drag(CAGE, [at(4, 4), [4, 4], at(3, 3)]);
    expect(areas()).toEqual([area(CAGE, "f:0,0 f:1,0 f:1,1 f:2,1"), area(CAGE, "f:3,3 f:3,4 f:4,4")]);
  });

  it("draws one cell with a click, and a click on it again takes it out, which leaves nothing", () => {
    const { drag, areas } = sheet();
    drag(CAGE, [at(2, 2)]);
    expect(areas()).toEqual([area(CAGE, "f:2,2")]);
    drag(CAGE, [at(2, 2)]);
    expect(areas()).toEqual([]);
  });

  it("takes whole cells, also with Shift and over cuts", () => {
    const { document, drag, areas } = sheet();
    document.edit((draft) => {
      for (const spoke of [0, 4]) draft.set("start", `border|g1/r:1,0,${spoke}`, { look: { ink: "auto", width: 0.1, dash: "solid" } });
    });
    drag(CAGE, [[0.5, 0.2], [1.2, 0.2], [1.8, 0.8], [2.5, 0.5]], { shift: true });
    expect(areas()).toEqual([area(CAGE, "f:0,0 f:1,0 f:2,0")]);
  });

  it("backs up one cell at a time, and puts back what another area lost", () => {
    const { drag, areas } = sheet();
    drag(RED, [at(1, 0), at(1, 1)]);
    drag(CAGE, [at(0, 1), at(1, 1), at(2, 1), at(1, 1)]);
    expect(areas()).toEqual([area(RED, "f:1,0"), area(CAGE, "f:0,1 f:1,1")]);
    drag(CAGE, [at(0, 3), at(1, 3), at(0, 3)]);
    expect(areas()).toEqual([area(RED, "f:1,0"), area(CAGE, "f:0,1 f:1,1"), area(CAGE, "f:0,3")]);
  });
});

describe("where a drag starts in an area of the same look", () => {
  it("grows the area when its first step leaves it, taking the cells from an area with the same outline", () => {
    const { drag, areas } = sheet();
    drag(CAGE, [at(0, 0), at(1, 0)]);
    drag(RED, [at(2, 1), at(3, 1)]);
    drag(CAGE, [at(1, 0), at(2, 0), at(2, 1)]);
    expect(areas()).toEqual([area(CAGE, "f:0,0 f:1,0 f:2,0 f:2,1"), area(RED, "f:3,1")]);
  });

  it("takes cells out when its first step stays inside, also the cell pressed, and later cells of any look", () => {
    const { drag, areas } = sheet();
    drag(CAGE, [at(0, 0), at(3, 0)]);
    drag(RED, [at(4, 0), at(4, 2)]);
    drag(CAGE, [at(1, 0), at(2, 0), at(4, 0), at(4, 1)]);
    expect(areas()).toEqual([area(CAGE, "f:0,0"), area(RED, "f:4,2")]);
  });

  it("decides again after backing up to the cell pressed", () => {
    const { drag, areas } = sheet();
    drag(CAGE, [at(0, 0), at(1, 0)]);
    drag(CAGE, [at(0, 0), at(1, 0), at(0, 0), at(0, 1)]);
    expect(areas()).toEqual([area(CAGE, "f:0,0 f:0,1 f:1,0")]);
  });

  it("is a click where it comes back to the cell pressed, which takes that cell out", () => {
    const { drag, areas } = sheet();
    drag(CAGE, [at(0, 0), at(2, 0)]);
    drag(CAGE, [at(1, 0), at(1, 1), at(1, 0)]);
    expect(areas()).toEqual([area(CAGE, "f:0,0 f:2,0")]);
  });
});

describe("areas of other looks", () => {
  it("begins a new area in another look, which takes the cells it covers and leaves the rest one area", () => {
    const { drag, areas } = sheet();
    drag(RED, [at(0, 0), at(2, 0)]);
    const begun = drag(CAGE, [at(1, 1), at(1, 0)]);
    expect(areas()).toEqual([area(RED, "f:0,0 f:2,0"), area(CAGE, "f:1,0 f:1,1")]);
    expect(begun).toBe("area|#2");
  });

  it("leaves an area with another kind of outline as it is", () => {
    const { drag, areas } = sheet();
    drag(CAGE, [at(1, 0), at(1, 1)]);
    drag(REGION, [at(0, 0), at(2, 0)]);
    expect(areas()).toEqual([area(CAGE, "f:1,0 f:1,1"), area(REGION, "f:0,0 f:1,0 f:2,0")]);
  });

  it("keeps both with Ctrl, also in an area of the same look", () => {
    const { drag, areas } = sheet();
    drag(CAGE, [at(0, 0), at(1, 0)]);
    drag(CAGE, [at(1, 0), at(1, 1)], { ctrl: true });
    expect(areas()).toEqual([area(CAGE, "f:0,0 f:1,0"), area(CAGE, "f:1,0 f:1,1")]);
  });

  it("takes each cell from the area on top with the right button, whatever its look", () => {
    const { drag, areas } = sheet();
    drag(CAGE, [at(0, 0), at(2, 0)]);
    drag(REGION, [at(1, 0), at(1, 1)]);
    drag(CAGE, [at(1, 0), at(1, 1), at(1, 2)], { erase: true });
    expect(areas()).toEqual([area(CAGE, "f:0,0 f:1,0 f:2,0")]);
    drag(CAGE, [at(1, 0)], { erase: true });
    expect(areas()).toEqual([area(CAGE, "f:0,0 f:2,0")]);
  });
});

describe("the label", () => {
  it("goes on the spot towards the top left corner of the first cell in reading order", () => {
    const { field, drag, document } = sheet();
    const begun = drag(CAGE, [at(2, 2), at(2, 1), at(1, 1), at(1, 2)])!;
    expect(labelPlace(field.lattice, document.get("start", begun) as AreaMark)).toBe("g1/f:1,1#0");
  });

  it("goes in the upper corner of an upright triangle, and the upper left one of a hanging triangle", () => {
    const { field, drag, document } = sheet("triangle");
    const upright = drag(CAGE, [centreOf(field.lattice, "g1/f:2,0,R")])!;
    const hanging = drag(CAGE, [centreOf(field.lattice, "g1/f:2,0,L")])!;
    const spot = (key: string) => {
      const place = labelPlace(field.lattice, document.get("start", key) as AreaMark)!;
      const [x, y] = pointOf(field.lattice, place);
      return { place, x, y };
    };
    const [one, two] = [spot(upright), spot(hanging)];
    expect([one.place.split("#")[0], two.place.split("#")[0]]).toEqual(["g1/f:2,0,R", "g1/f:2,0,L"]);
    // Each spot lies above the middle of its cell, and the hanging triangle's to the left.
    const middle = (cell: string) => centreOf(field.lattice, cell);
    expect(one.y).toBeLessThan(middle("g1/f:2,0,R")[1]);
    expect(two.y).toBeLessThan(middle("g1/f:2,0,L")[1]);
    expect(two.x).toBeLessThan(middle("g1/f:2,0,L")[0]);
  });
});

it("saves and reopens areas as they are", () => {
  const { document, drag } = sheet();
  drag(CAGE, [at(0, 0), at(2, 0)]);
  drag({ ...REGION, round: true, wash: "#cfe3e1" }, [at(0, 2), at(0, 4)]);
  const design = document.toDesign();
  const text = writeDesign(design);
  expect(writeDesign(readDesign(text))).toBe(text);
  expect(readDesign(text).start).toEqual(design.start);
});
