/**
 * How a border trace feels, case by case. Most cases were found in the use of Prototype 21. Sides are named as on the
 * square grid: `1,2,N` is above the cell in column 1 and row 2, `1,2,W` to its left. `h1,2,N,0` is the half of `1,2,N`
 * at its left end, `r1,2,1` the spoke of that cell to the middle of its top side.
 */
import { describe, expect, it } from "vitest";
import { kindOf, placeOf, type BorderLook, type BorderMark } from "../document/design";
import { DesignDocument, type Draft } from "../document/document";
import { newDesign } from "../document/newDesign";
import { halfName, type Point } from "../geometry/names";
import { middle, sidesOf } from "../geometry/shape";
import { samples } from "../testing/kinds";
import { borderTool } from "./border";
import { NO_KEYS } from "./tool";

const blue: BorderLook = { ink: "#2f6fbf", width: 0.1, dash: "solid" };
const red: BorderLook = { ink: "#c8452f", width: 0.25, dash: "solid" };

function sheet(before: Record<string, BorderLook> = {}) {
  const document = new DesignDocument(newDesign({ kind: "square", columns: 5, rows: 4 }));
  const field = document.fields.list[0]!;
  document.edit((draft) => {
    for (const [name, look] of Object.entries(before)) draft.set("start", `border|${placeNamed(name)}`, { look });
  });
  /** What is drawn, sides and spokes (`r` in front) alike. */
  const borders = () => Object.fromEntries([...document.marks("start")].filter(([key]) => kindOf(key) === "border").map(([key, mark]) =>
    [placeOf(key).replace("g1/e:", "").replace("g1/r:", "r").replace("g1/h:", "h"), (mark as BorderMark).look]));
  let last: Draft | undefined;
  const press = (x: number, y: number, look = blue, shift = false) => {
    last?.commit();
    const draft = (last = document.begin());
    const stroke = borderTool(look).start({ document, drawing: "start", field }, draft, [x, y], { ...NO_KEYS, shift });
    const pen = {
      to(...points: Point[]) {
        for (const point of points) stroke.move(point);
        return pen;
      },
      shift(...points: Point[]) {
        for (const point of points) stroke.move(point, true);
        return pen;
      },
      get names() { return Object.keys(borders()).sort(); },
      borders,
    };
    return pen;
  };
  return { borders, press };
}
/** The place of a short name: `1,2,N` is a side, `h1,2,N,0` half of one and `r1,2,1` a spoke. */
const placeNamed = (name: string): string => (/^[hr]/.test(name) ? `g1/${name[0]}:${name.slice(1)}` : `g1/e:${name}`);
const drag = (from: Point, ...points: Point[]) => sheet().press(...from).to(...points).names;
const all = (look: BorderLook, ...names: string[]) => Object.fromEntries(names.map((name) => [name, look]));

describe("A border trace", () => {
  it("draws nothing while the pointer only moves around where it was pressed", () => {
    expect(drag([1.5, 2], [1.6, 2.05], [1.4, 1.95], [1.6, 2], [1.4, 2])).toEqual([]);
    expect(drag([2, 2], [2.2, 2.1], [1.8, 1.9], [2, 2.2])).toEqual([]);
    const { press, borders } = sheet(all(red, "1,2,N", "2,2,N"));
    press(1.5, 2).to([1.6, 2.05], [1.4, 1.95]);
    expect(borders()).toEqual(all(red, "1,2,N", "2,2,N"));
  });

  it("draws a side on arriving at a corner from its middle", () => {
    const pen = sheet().press(1.5, 2).to([1.64, 2]);
    expect(pen.names).toEqual([]);
    expect(pen.to([1.66, 2]).names).toEqual(["1,2,N"]);
    // It is taken back at the same point.
    expect(pen.to([1.64, 2]).names).toEqual([]);
  });

  it("goes from corner to corner and leaves no spur at either end", () => {
    expect(drag([1, 2], [3, 2])).toEqual(["1,2,N", "2,2,N"]);
    expect(drag([0.8, 2.1], [3.2, 1.9])).toEqual(["1,2,N", "2,2,N"]);
    expect(drag([2, 1.1], [2.1, 2.9])).toEqual(["2,1,W", "2,2,W"]);
  });

  it.each<[Point, Point, string]>([
    [[1.5, 2], [2, 2], "1,2,N"],
    [[1.5, 2], [1, 2], "1,2,N"],
    [[3, 1.5], [3, 2], "3,1,W"],
    [[3, 1.5], [3, 1], "3,1,W"],
    [[1.4, 2.1], [2, 2], "1,2,N"],
    [[1.6, 1.9], [1, 2], "1,2,N"],
  ])("draws the side that is pressed in its middle, either way: %j to %j", (from, to, name) => {
    expect(drag(from, to)).toEqual([name]);
  });

  it("does the same in the small movements of a slow hand", () => {
    expect(drag([1.5, 2], ...Array.from({ length: 10 }, (_, i): Point => [1.55 + i * 0.05, 2]))).toEqual(["1,2,N"]);
  });

  it("starts at the corner when it is pressed toward the end of a side", () => {
    expect(drag([1.3, 2], [0, 2])).toEqual(["0,2,N"]);
    expect(drag([1.7, 2], [3, 2])).toEqual(["2,2,N"]);
    expect(drag([2.15, 1.9], [2.1, 3])).toEqual(["2,2,W"]);
    expect(drag([2.3, 2], [2, 3])).toEqual(["2,2,W"]);
  });

  it("stays connected round turns, in fast movements and with a hand that wobbles", () => {
    expect(drag([0.4, 1], [2, 1], [2, 3], [4, 3])).toEqual(["0,1,N", "1,1,N", "2,1,W", "2,2,W", "2,3,N", "3,3,N"]);
    expect(drag([0.4, 1], [1, 1.3], [2, 0.7], [3, 1.2])).toEqual(["0,1,N", "1,1,N", "2,1,N"]);
  });

  it("takes both sides of a corner that the path cuts short", () => {
    expect(drag([1.1, 1], [2, 2])).toEqual(["1,1,N", "2,1,W"]);
    const pen = sheet().press(0, 1).to([2, 1], [2, 2]);
    expect(pen.names).toEqual(["0,1,N", "1,1,N", "2,1,W"]);
    // The same way back takes both back. Through the middle of the cell the trace would wait and leave them.
    expect(pen.to([1.1, 1]).names).toEqual(["0,1,N"]);
  });

  it("waits while the pointer is further inside a cell, and goes round the cell to where it comes out", () => {
    const pen = sheet().press(1, 1).to([2, 1], [2.5, 1.5]);
    expect(pen.names).toEqual(["1,1,N"]);
    expect(pen.to([2, 1]).names).toEqual(["1,1,N"]);
    // Out at the other end of the cell, the shorter way round joins the two.
    expect(sheet().press(1, 1).to([2, 1], [2.5, 1.5], [2.5, 2], [3, 2]).names).toEqual(["1,1,N", "2,1,W", "2,2,N"]);
    // From the middle of a side it goes back past the corner it came from, and the way back takes all of it back.
    const across = sheet().press(1, 1).to([1.5, 1], [1.5, 1.5], [1.5, 2], [2, 2]);
    expect(across.names).toEqual(["1,1,W", "1,2,N"]);
    expect(across.to([1.5, 2], [1.5, 1.5], [1.5, 1], [1, 1]).names).toEqual([]);
  });

  it("stays one line in a quick zig-zag across cells", () => {
    const pen = sheet().press(0.4, 1).to([3.5, 1.4], [0.6, 2.4], [3.6, 3]);
    const ends = new Map<string, number>();
    for (const name of pen.names) {
      const [x, y, side] = name.split(",").map((part) => (part === "N" || part === "W" ? part : Number(part))) as [number, number, string];
      for (const corner of side === "N" ? [`${x},${y}`, `${x + 1},${y}`] : [`${x},${y}`, `${x},${y + 1}`]) ends.set(corner, (ends.get(corner) ?? 0) + 1);
    }
    // One line without branches has two corners at its ends and two sides at every other corner.
    expect([...ends.values()].filter((count) => count === 1)).toHaveLength(2);
    expect([...ends.values()].every((count) => count <= 2)).toBe(true);
  });

  it.each<[Point, string]>([[[3, 2], "2,2,N"], [[1, 2], "1,2,N"], [[2, 3], "2,2,W"], [[2, 1], "2,1,W"]])(
    "lets the first way from a corner choose the side: to %j", (to, name) => {
      expect(drag([2, 2], to)).toEqual([name]);
      // A border on another side at that corner is neither erased nor a reason to erase.
      const other = name === "2,2,N" ? "1,2,N" : "2,2,N";
      const { press, borders } = sheet(all(blue, other));
      press(2, 2).to(to);
      expect(borders()).toEqual(all(blue, other, name));
    });

  it("draws in holes and outside of the grid like anywhere else", () => {
    expect(drag([5, 2], [7, 2], [7, 3])).toEqual(["5,2,N", "6,2,N", "7,2,W"]);
    expect(drag([0, 0], [-1, 0], [-1, -1])).toEqual(["-1,-1,W", "-1,0,N"]);
  });

  it("starts on the rim from a little way outside", () => {
    expect(drag([-0.3, 0.5], [-0.3, 3])).toEqual(["0,0,W", "0,1,W", "0,2,W"]);
    expect(drag([-0.5, 0.5], [-0.5, 3])).toEqual([]);
  });
});

describe("Backing up a border trace", () => {
  it("takes back side by side and brings back what was there", () => {
    const pen = sheet(all(red, "1,1,N")).press(0.4, 1).to([3, 1]);
    expect(pen.borders()).toEqual(all(blue, "0,1,N", "1,1,N", "2,1,N"));
    expect(pen.to([2, 1]).borders()).toEqual(all(blue, "0,1,N", "1,1,N"));
    expect(pen.to([1, 1]).borders()).toEqual({ ...all(blue, "0,1,N"), ...all(red, "1,1,N") });
    expect(pen.to([3, 1]).borders()).toEqual(all(blue, "0,1,N", "1,1,N", "2,1,N"));
    expect(pen.to([0.5, 1]).borders()).toEqual(all(red, "1,1,N"));
  });

  it("works within one fast movement", () => {
    expect(drag([0, 1], [4, 1], [2, 1])).toEqual(["0,1,N", "1,1,N"]);
  });

  it("brings back what an erasing trace has erased, and goes on erasing", () => {
    const pen = sheet({ "0,1,N": red, "1,1,N": blue, "2,1,W": blue }).press(0.4, 1, red).to([2, 1]);
    expect(pen.borders()).toEqual(all(blue, "2,1,W"));
    expect(pen.to([0.5, 1]).borders()).toEqual({ "0,1,N": red, "1,1,N": blue, "2,1,W": blue });
    expect(pen.to([2, 1], [2, 2]).borders()).toEqual({});
  });

  it("can go back to the start and another way, still drawing", () => {
    const pen = sheet(all(red, "2,2,N", "2,3,W", "1,2,N")).press(2, 2).to([2, 4]);
    expect(pen.borders()).toEqual({ ...all(red, "2,2,N", "1,2,N"), ...all(blue, "2,2,W", "2,3,W") });
    expect(pen.to([2, 2]).borders()).toEqual(all(red, "2,2,N", "2,3,W", "1,2,N"));
    expect(pen.to([1, 2]).borders()).toEqual({ ...all(red, "2,2,N", "2,3,W"), ...all(blue, "1,2,N") });
  });

  it("decides again with the first step after backing up to the start", () => {
    const before = { "2,2,N": red, "2,2,W": blue, "2,1,W": blue };
    const pen = sheet(before).press(2, 2).to([2, 3]);
    expect(pen.borders()).toEqual({ "2,2,N": red, "2,1,W": blue });
    // Backing up to the start takes back what the first step decided. A side without a border is drawn.
    expect(pen.to([2, 2], [1, 2]).borders()).toEqual({ ...before, "1,2,N": blue });
    // Back again, a side of the same look erases.
    expect(pen.to([2, 2], [2, 1]).borders()).toEqual({ "2,2,N": red, "2,2,W": blue });
  });

  it("walks back along its own way when it has passed a side twice", () => {
    const round: Point[] = [[2, 1], [2, 2], [1, 2], [1, 1], [2, 1]];
    const pen = sheet().press(1.4, 1).to(...round);
    const four = ["1,1,N", "1,1,W", "1,2,N", "2,1,W"];
    expect(pen.names).toEqual(four);
    // The first pass over the side is still there.
    expect(pen.to([1, 1]).names).toEqual(four);
    expect(pen.to([1, 2]).names).toEqual(["1,1,N", "1,2,N", "2,1,W"]);
    expect(pen.to([2, 2], [2, 1]).names).toEqual(["1,1,N"]);
    expect(pen.to([1.5, 1]).names).toEqual([]);
  });
});

describe("Cutting with Shift", () => {
  it("goes from a corner through the centre to the corner across", () => {
    const pen = sheet().press(1, 1).shift([1.5, 1.5]);
    expect(pen.names).toEqual(["r1,1,0"]);
    expect(pen.shift([2, 2]).names).toEqual(["r1,1,0", "r1,1,4"]);
    expect(pen.shift([1.5, 1.5]).names).toEqual(["r1,1,0"]);
    expect(pen.shift([1, 1]).names).toEqual([]);
  });

  it("goes on into the next cells, also when the hand misses the corners between them", () => {
    for (const offset of [-0.1, -0.05, 0, 0.05, 0.1]) {
      const pen = sheet().press(1 + offset, 1 - offset).shift([4 + offset, 4 - offset]);
      expect(pen.names).toEqual(["r1,1,0", "r1,1,4", "r2,2,0", "r2,2,4", "r3,3,0", "r3,3,4"]);
      expect(pen.shift([1 + offset, 1 - offset]).names).toEqual([]);
    }
  });

  it("goes straight through the middles of sides", () => {
    expect(sheet().press(1.5, 1).shift([1.5, 3]).names).toEqual(["r1,1,1", "r1,1,5", "r1,2,1", "r1,2,5"]);
    expect(sheet().press(1, 1.5).shift([2, 1.5]).names).toEqual(["r1,1,3", "r1,1,7"]);
  });

  it("makes a Y, and follows sides as without it", () => {
    const { press, borders } = sheet();
    press(1, 1).shift([1.5, 1.5], [2, 1]);
    press(1.5, 1.5, blue, true).shift([1.5, 2]);
    expect(Object.keys(borders()).sort()).toEqual(["r1,1,0", "r1,1,2", "r1,1,5"]);
    expect(sheet().press(1, 1, blue, true).to([2, 1], [2, 2]).names).toEqual(["1,1,N", "2,1,W"]);
  });

  it("mixes sides and cuts in one stroke", () => {
    const pen = sheet().press(1, 0).to([2, 0]).shift([3, 1], [4, 0]).to([4, 2]);
    expect(pen.names).toEqual(["1,0,N", "4,0,W", "4,1,W", "r2,0,0", "r2,0,4", "r3,0,2", "r3,0,6"]);
  });

  it("counts until the drag ends, so a cut is never left half done", () => {
    const pen = sheet().press(0, 0).shift([0.5, 0.5]).to([1, 1], [2, 2]);
    expect(pen.names).toEqual(["r0,0,0", "r0,0,4", "r1,1,0", "r1,1,4"]);
    expect(pen.to([0, 0]).names).toEqual([]);
  });

  it("cuts from the middle of a border of the same look, however the movement is split", () => {
    // The trace meets the middle of the top side again on its way into the cell. That is no step along the side.
    for (const split of [[], [[1.5, 1.107]]] as Point[][]) {
      const pen = sheet(all(blue, "1,1,N")).press(1.5, 1, blue, true).shift(...split, [1.5, 1.5], [1.5, 2]);
      expect(pen.borders()).toEqual(all(blue, "1,1,N", "r1,1,1", "r1,1,5"));
      // An older cut of another look is replaced, not erased.
      const over = sheet({ ...all(blue, "1,1,N"), ...all(red, "r1,1,1", "r1,1,5") }).press(1.5, 1, blue, true);
      expect(over.shift(...split, [1.5, 1.5], [1.5, 2]).borders()).toEqual(all(blue, "1,1,N", "r1,1,1", "r1,1,5"));
    }
  });

  it("erases and replaces cuts by the same rules as sides", () => {
    const { press, borders } = sheet();
    press(0, 0).shift([1, 1]);
    press(0, 0, red).shift([1, 1]);
    expect(borders()).toEqual(all(red, "r0,0,0", "r0,0,4"));
    press(0, 0, red).shift([1, 1]);
    expect(borders()).toEqual({});
  });
});

describe("A border by the keyboard", () => {
  it("draws the side between two corners that the cursor stands on, on every kind of grid", () => {
    for (const { name, document, field } of samples()) {
      const { lattice, cells } = field;
      const tool = borderTool(blue);
      const ground = { document, drawing: "start", field } as const;
      for (const side of new Set([...cells].flatMap((cell) => sidesOf(lattice, cell)))) {
        const [a, b] = lattice.ends(side) as [string, string];
        const draft = document.begin();
        const stroke = tool.start(ground, draft, tool.cursor.point(ground, a), NO_KEYS);
        stroke.go(a);
        stroke.go(b);
        expect([...document.marks("start").keys()].filter((key) => kindOf(key) === "border").map(placeOf), `${name}: ${side}`).toEqual([side]);
        // Going back takes it away.
        stroke.go(a);
        expect([...document.marks("start").keys()].some((key) => kindOf(key) === "border"), `${name}: ${side}`).toBe(false);
        draft.drop();
      }
    }
  });
});

describe("Half a side with Shift", () => {
  it("goes between the middle of a side and a corner, either way", () => {
    expect(sheet().press(1.5, 1, blue, true).shift([1, 1]).names).toEqual(["h1,1,N,0"]);
    expect(sheet().press(1.5, 1, blue, true).shift([2, 1]).names).toEqual(["h1,1,N,1"]);
    const pen = sheet().press(1, 1, blue, true).shift([1.5, 1]);
    expect(pen.names).toEqual(["h1,1,N,0"]);
    // Both halves of one look are the whole side, and the way back takes them back one by one.
    expect(pen.shift([2, 1]).names).toEqual(["1,1,N"]);
    expect(pen.shift([1.5, 1]).names).toEqual(["h1,1,N,0"]);
    expect(pen.shift([1, 1]).names).toEqual([]);
    // Without Shift the middle of a side still draws all of it, and only on the way to a corner.
    expect(drag([1.5, 1], [1, 1])).toEqual(["1,1,N"]);
    expect(drag([1, 1], [1.4, 1])).toEqual([]);
  });

  it("boxes in half of a cell that is cut through the middles of two sides", () => {
    const { press, borders } = sheet();
    press(1.5, 1, blue, true).shift([1.5, 1.5], [1.5, 2]);
    press(1.5, 2, blue, true).shift([1, 2], [1, 1], [1.5, 1]);
    expect(Object.keys(borders()).sort()).toEqual(["1,1,W", "h1,1,N,0", "h1,2,N,0", "r1,1,1", "r1,1,5"]);
  });

  it("erases and replaces half a side by the same rules as a side", () => {
    expect(sheet(all(blue, "1,1,N")).press(1, 1, blue, true).shift([1.5, 1]).borders()).toEqual(all(blue, "h1,1,N,1"));
    expect(sheet(all(red, "1,1,N")).press(1, 1, blue, true).shift([1.5, 1]).borders())
      .toEqual({ ...all(blue, "h1,1,N,0"), ...all(red, "h1,1,N,1") });
    // A trace without Shift over a side with halves draws the whole side again.
    const halves = sheet({ ...all(blue, "h1,1,N,0"), ...all(red, "h1,1,N,1") });
    expect(halves.press(1, 1, blue).to([2, 1]).borders()).toEqual(all(blue, "1,1,N"));
  });

  it("names the halves of a side on every kind of grid", () => {
    for (const { name, document, field, start } of samples()) {
      const { lattice } = field;
      const side = sidesOf(lattice, start)[0]!;
      const [a, b] = lattice.ends(side).map((corner) => lattice.point(corner, start)) as [Point, Point];
      const traced = (...path: Point[]) => {
        const draft = document.begin();
        const stroke = borderTool(blue).start({ document, drawing: "start", field }, draft, path[0]!, { ...NO_KEYS, shift: true });
        for (const point of path.slice(1)) stroke.move(point, true);
        const drawn = [...document.marks("start").keys()].filter((key) => kindOf(key) === "border").map(placeOf);
        draft.drop();
        return drawn;
      };
      expect(traced(middle(a, b), a), name).toEqual([halfName(side, 0)]);
      expect(traced(b, middle(a, b)), name).toEqual([halfName(side, 1)]);
      expect(traced(a, middle(a, b), b), name).toEqual([side]);
    }
  });
});
