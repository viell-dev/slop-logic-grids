/** Symbol: what shares a place with a symbol, how it aims and turns, how it is saved, and how it opens the line beneath it. */
import { describe, expect, it } from "vitest";
import { placeOf, type BorderLook, type Mark, type SymbolLook, type SymbolMark } from "../document/design";
import { DesignDocument } from "../document/document";
import { newDesign } from "../document/newDesign";
import { readDesign } from "../document/readFile";
import { storedTurn } from "../document/symbols";
import { writeDesign } from "../document/writeFile";
import { readPlace, type Point } from "../geometry/names";
import { add, centreOf, pointOf } from "../geometry/shape";
import { gridShapes } from "../sheet/gridShapes";
import { markShapes } from "../sheet/markShapes";
import { gapsOn, openings, sceneOf } from "../sheet/scene";
import { symbolTool, type SymbolSettings } from "./symbol";
import { NO_KEYS, type Ground, type Keys } from "./tool";

const INK = "#1a2030";
const DOT: SymbolSettings = { shape: "dot", ink: INK, size: 0.3, lands: "auto", turn: 0, aims: true };
const LINES = { dots: false, lines: "solid", frame: "thin" } as const;
/** A point that far from another, the way a symbol turned that many degrees points. */
const toward = (from: Point, degrees: number, far = 0.05): Point =>
  add(from, [far * Math.sin((degrees * Math.PI) / 180), -far * Math.cos((degrees * Math.PI) / 180)]);

function sheet(size: Parameters<typeof newDesign>[0] = { kind: "square", columns: 3, rows: 3 }) {
  const document = new DesignDocument(newDesign(size, LINES));
  const field = document.fields.list[0]!;
  const ground: Ground = { document, drawing: "start", field };
  /** A press of the left button with Symbol, a drag to the other points, and letting go. */
  const press = (settings: Partial<SymbolSettings>, at: Point, held: Partial<Keys> = {}, ...to: Point[]) => {
    const draft = document.begin();
    const stroke = symbolTool({ ...DOT, ...settings }).start(ground, draft, at, { ...NO_KEYS, ...held });
    for (const point of to) stroke.move(point);
    draft.commit();
  };
  /** The symbols of Start as `place=shape@turn`, `open ` before an open shape, and other marks as `place kind`. */
  const marks = () => [...document.marks("start")].map(([key, mark]) => {
    const place = key.replace(/^\w+\|g1\//, "");
    if (!("shape" in mark.look)) return `${place} ${key.slice(0, key.indexOf("|"))}`;
    const { shape, open } = mark.look;
    const turn = (mark as SymbolMark).turn;
    return `${place}=${open ? "open " : ""}${typeof shape === "string" ? shape : JSON.stringify(shape)}${turn ? `@${turn}` : ""}`;
  }).sort();
  return { document, field, ground, press, marks };
}

describe("what shares a place", () => {
  const { field } = sheet();
  const side = "g1/e:1,1,W";
  const middle = pointOf(field.lattice, side);

  it("keeps symbols of other shapes beside each other on a side, and one of each shape", () => {
    const { press, marks } = sheet();
    press({ open: true }, middle);
    press({}, middle);
    expect(marks()).toEqual(["e:1,1,W=dot"]);
    press({ shape: "chevron" }, toward(middle, 90));
    expect(marks()).toEqual(["e:1,1,W=dot", "e:1,1,W~1=chevron@90"]);
    press({}, middle);
    expect(marks()).toEqual(["e:1,1,W~1=chevron@90"]);
    press({}, middle);
    expect(marks()).toEqual(["e:1,1,W~1=chevron@90", "e:1,1,W~2=dot"]);
  });

  it("lets one symbol stand in a cell, which any other replaces and the same one erases", () => {
    const { press, marks, field: own } = sheet();
    const centre = centreOf(own.lattice, own.lattice.cell(1, 1));
    press({ shape: "star" }, centre);
    press({}, centre);
    expect(marks()).toEqual(["f:1,1=dot"]);
    press({}, centre);
    expect(marks()).toEqual([]);
    press({ shape: "star" }, centre, { ctrl: true });
    press({}, centre, { ctrl: true });
    expect(marks()).toEqual(["f:1,1=star", "f:1,1~1=dot"]);
  });

  it("leaves a border and a text on the side alone, and the right button takes the last symbol", () => {
    const { document, press, marks } = sheet();
    document.edit((draft) => {
      draft.set("start", `border|${side}`, { look: { ink: INK, width: 0.1, dash: "solid" } });
      draft.set("start", `text|${side}`, { look: { ink: "auto", size: 0.6, weight: 400, face: "sans" }, text: "5" });
    });
    press({}, middle);
    press({ shape: "chevron" }, toward(middle, 270));
    expect(marks()).toEqual(["e:1,1,W border", "e:1,1,W text", "e:1,1,W=dot", "e:1,1,W~1=chevron@270"]);
    press({}, middle, { erase: true });
    expect(marks()).toEqual(["e:1,1,W border", "e:1,1,W text", "e:1,1,W=dot"]);
    press({}, middle);
    expect(marks()).toEqual(["e:1,1,W border", "e:1,1,W text"]);
  });

  it("stamps only places of the sort where the drag starts", () => {
    const { press, marks, field: own } = sheet();
    const { lattice } = own;
    const centres = [lattice.cell(0, 0), lattice.cell(0, 1), lattice.cell(0, 2)].map((cell) => centreOf(lattice, cell));
    press({}, centres[0]!, {}, ...centres.slice(1));
    expect(marks()).toEqual(["f:0,0=dot", "f:1,0=dot", "f:2,0=dot"]);
    // From the middle of a side down a column: across sides, past the cells between them.
    press({ shape: "bar" }, pointOf(lattice, "g1/e:1,0,N"), {}, pointOf(lattice, "g1/e:1,3,N"));
    expect(marks().filter((mark) => mark.includes("bar"))).toEqual(["e:1,0,N=bar", "e:1,1,N=bar", "e:1,2,N=bar", "e:1,3,N=bar"]);
  });
});

describe("aiming and turning", () => {
  /** The turn a symbol gets in the cell where the pointer is pressed, a little off its centre. */
  const aimed = (size: Parameters<typeof newDesign>[0], degrees: number, settings: Partial<SymbolSettings> = {}) => {
    const { press, field, document } = sheet(size);
    const cell = [...field.cells][0]!;
    press({ shape: "arrow", lands: "cell", ...settings }, toward(centreOf(field.lattice, cell), degrees));
    return ([...document.marks("start").values()][0] as SymbolMark).turn ?? 0;
  };
  const off = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

  it("aims an arrow at the nearest corner or middle of a side: eight ways on squares, six on triangles", () => {
    for (let degrees = 1; degrees < 360; degrees += 7) {
      const square = aimed({ kind: "square", columns: 1, rows: 1 }, degrees);
      expect(square % 45).toBeCloseTo(0, 6);
      expect(off(square, degrees)).toBeLessThanOrEqual(22.5);
      const triangle = aimed({ kind: "triangle", side: 1 }, degrees);
      expect([0, 60].map((way) => Math.abs((triangle % 60) - way)).some((miss) => miss < 1e-6)).toBe(true);
      expect(off(triangle, degrees)).toBeLessThanOrEqual(30 + 1e-6);
    }
  });

  it("adds the turn of R to the way it aims, and turns without aiming when aiming is off", () => {
    expect(aimed({ kind: "square", columns: 1, rows: 1 }, 92, { turn: 180 })).toBe(270);
    expect(aimed({ kind: "square", columns: 1, rows: 1 }, 92, { turn: 45, aims: false })).toBe(45);
    expect(aimed({ kind: "square", columns: 1, rows: 1 }, 92, { shape: "star" })).toBe(0);
  });

  it("turns one step to the next corner or middle of a side, and round on a side", () => {
    for (const [size, step] of [[{ kind: "square", columns: 2, rows: 2 }, 45], [{ kind: "triangle", side: 2 }, 60]] as const) {
      const { ground, field } = sheet(size);
      const tool = symbolTool(DOT);
      const cell = [...field.cells][0]!;
      expect(tool.step(ground, cell)).toBe(step);
      expect(tool.step(ground, field.lattice.corners(cell)[0]!)).toBe(step);
      expect(tool.step(ground, null)).toBe(step);
    }
    const { ground } = sheet();
    expect(symbolTool(DOT).step(ground, "g1/e:1,1,W")).toBe(180);
  });

  it("turns a whole drag as its press aims", () => {
    const { press, marks, field } = sheet();
    const { lattice } = field;
    const [first, ...rest] = [lattice.cell(1, 0), lattice.cell(1, 1), lattice.cell(1, 2)].map((cell) => centreOf(lattice, cell));
    press({ shape: "arrow", lands: "cell" }, toward(first!, 0, 0.3), {}, ...rest);
    expect(marks()).toEqual(["f:0,1=arrow", "f:1,1=arrow", "f:2,1=arrow"]);
  });

  it("keeps a turn only below the angle after which the shape looks the same", () => {
    expect(storedTurn("dot", 33)).toBe(0);
    expect(storedTurn("square", 90)).toBe(0);
    expect(storedTurn("square", 135)).toBe(45);
    expect(storedTurn("star", 144)).toBe(0);
    expect(storedTurn("bar", 270)).toBe(90);
    expect(storedTurn("arrow", -90)).toBe(270);
    expect(storedTurn("arrow", 450)).toBe(90);
    expect(storedTurn({ character: "A" }, 400)).toBe(40);
    expect(storedTurn({ cells: [[0, 0], [1, 0]] }, 180)).toBe(180);
  });
});

it("places one free symbol with Alt or with Free, its size measured on the sheet", () => {
  const { press, document, field } = sheet();
  press({ shape: "star" }, [1.5, 4.25], { alt: true }, [2.5, 4.25]);
  press({ shape: "star", lands: "free" }, [1.2, 1.3], {}, [2.5, 4.25]);
  const marks = [...document.marks("start")] as [string, SymbolMark][];
  expect(marks).toHaveLength(2);
  for (const [key, mark] of marks) {
    expect(key).toMatch(/^symbol\|#\d+$/);
    expect(readPlace(mark.at!)?.kind).toBe("free");
    expect(mark.look.size).toBeCloseTo(0.3 * field.unit, 9);
  }
  // With Free, Shift still lands on a spot, and the right button erases as it does with Auto.
  press({ shape: "star", lands: "free" }, [1.3, 1.3], { shift: true });
  const [spot] = [...document.marks("start").keys()].filter((key) => !key.includes("|#"));
  expect(readPlace(placeOf(spot!))?.kind).toBe("spot");
  press({}, [2.5, 2.5]);
  expect(document.marks("start").size).toBe(4);
  press({ lands: "free" }, [2.5, 2.5], { erase: true });
  expect(document.marks("start").size).toBe(3);
});

it("saves a turn below the shape's repeat, and leaves out a line that is interrupted, which is what a symbol does", () => {
  const look = (over: Partial<SymbolLook>): SymbolLook => ({ shape: "dot", ink: INK, size: 0.3, ...over });
  const design = newDesign({ kind: "square", columns: 3, rows: 3 });
  const start = new Map<string, Mark>([
    ["symbol|g1/f:0,0", { look: look({ shape: "square", line: "cut" }), turn: 90 }],
    ["symbol|g1/e:1,0,W", { look: look({ shape: "chevron", line: "join" }), turn: 450 }],
    ["symbol|g1/e:2,0,W", { look: look({ line: "keep", open: true }) }],
  ]);
  const read = readDesign(writeDesign({ ...design, start }));
  expect(Object.fromEntries(read.start)).toEqual({
    "symbol|g1/f:0,0": { look: look({ shape: "square" }) },
    "symbol|g1/e:1,0,W": { look: look({ shape: "chevron", line: "join" }), turn: 90 },
    "symbol|g1/e:2,0,W": { look: look({ line: "keep", open: true }) },
  });
});

describe("the line beneath a symbol on a side", () => {
  const side = "g1/e:1,1,W";
  const border: BorderLook = { ink: "#c8452f", width: 0.1, dash: "solid" };
  const withSymbol = (look: Partial<SymbolLook>, turn?: number, under?: BorderLook) => {
    const { document, field } = sheet();
    document.edit((draft) => {
      draft.set("start", `symbol|${side}`, { look: { shape: "dot", ink: INK, size: 0.3, ...look }, ...(turn ? { turn } : {}) });
      if (under) draft.set("start", `border|${side}`, { look: under });
    });
    const scene = sceneOf(document);
    const shapes = (key: string) => markShapes(scene, key, document.marks("start").get(key)!)!.shapes;
    return { scene, field, shapes, gaps: gapsOn(scene, side) };
  };
  const near = (stretches: readonly (readonly [number, number])[]) => stretches.map((stretch) => stretch.map((end) => Number(end.toFixed(9))));

  it("is interrupted round the symbol with a little room, unless the symbol keeps it", () => {
    expect(near(withSymbol({}).gaps)).toEqual([[0.3, 0.7]]);
    expect(withSymbol({ line: "keep" }).gaps).toEqual([]);
    const { scene, field } = withSymbol({});
    const [lines] = gridShapes(field, openings(scene)).printed;
    // The side runs from 56 56 to 56 112 on the sheet, and the dot takes 0.3 of it and 0.05 of room on either side.
    expect(lines!.attributes.d).toContain("M56 56L56 72.8M56 95.2L56 112");
  });

  it("opens a border beneath it the same way", () => {
    const { shapes } = withSymbol({}, undefined, border);
    expect(shapes(`border|${side}`)).toHaveLength(2);
    expect(withSymbol({ line: "keep" }, undefined, border).shapes(`border|${side}`)).toHaveLength(1);
  });

  it("bends the border into a chevron that points across the side, in the border's ink and width", () => {
    const joined = withSymbol({ shape: "chevron", line: "join" }, 90, border);
    expect(near(joined.gaps)).toEqual([[0.35, 0.65]]);
    const bent = joined.shapes(`symbol|${side}`).find((shape) => shape.attributes.stroke === border.ink);
    expect(bent?.attributes.fill).toBe("none");
    expect(String(bent?.attributes.d).match(/L/g)).toHaveLength(4);
    // Pointing along the side it cannot bend, and interrupts the border as any symbol does.
    const along = withSymbol({ shape: "chevron", line: "join" }, undefined, border);
    expect(near(along.gaps)).toEqual([[0.3, 0.7]]);
    expect(along.shapes(`symbol|${side}`).some((shape) => shape.attributes.stroke === border.ink)).toBe(false);
  });
});
