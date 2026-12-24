/** Line: how a drag traces, joins up with the lines there, cuts them and keeps apart. */
import { describe, expect, it } from "vitest";
import type { LineEnd, LineMark } from "../document/design";
import { DesignDocument } from "../document/document";
import { newDesign, newGrid } from "../document/newDesign";
import { readDesign } from "../document/readFile";
import { compareKeys, writeDesign } from "../document/writeFile";
import type { Point } from "../geometry/names";
import { lineTool, type LineSettings } from "./line";
import { NO_KEYS, type Ground, type Keys } from "./tool";

const NAVY = "#22335c";
const THIN: LineSettings = { ink: NAVY, width: 0.1, dash: "solid", ends: ["none", "none"], through: "auto" };
const THERMOMETER: LineSettings = { ...THIN, ink: "#cfc8bb", width: 0.26, ends: ["bulb", "none"] };
const ARROW: LineSettings = { ...THIN, ends: ["ring", "arrow"] };
const RED: LineSettings = { ...THIN, ink: "#c8452f" };
const APART: LineSettings = { ...THIN, apart: true };

/** The centre of a cell of the grid. */
const at = (column: number, row: number): Point => [column + 0.5, row + 0.5];

/** A grid of 5 × 5 squares, and with `second` a grid of 2 × 2 beside it, two cells to the right. */
function sheet(second = false) {
  const design = newDesign({ kind: "square", columns: 5, rows: 5 }, { dots: true, lines: "dotted", frame: "thin" });
  if (second) (design.grids as Map<string, unknown>).set("g2", { ...newGrid({ kind: "square", columns: 2, rows: 2 }), name: "Second grid", at: [7, 0] });
  const document = new DesignDocument(design);
  const field = document.fields.list[0]!;
  const ground: Ground = { document, drawing: "start", field };
  /**
   * A press of a button with Line at the first point, a drag through the others, and letting go. `alts` says for each
   * point whether Alt is held there, as it is pressed and let go during the drag.
   */
  const drag = (settings: LineSettings, points: readonly Point[], held: Partial<Keys> = {}, alts?: readonly boolean[]) => {
    const draft = document.begin();
    const stroke = lineTool(settings).start(ground, draft, points[0]!, { ...NO_KEYS, ...held, alt: alts?.[0] ?? held.alt ?? false });
    points.forEach((point, i) => i > 0 && stroke.move(point, held.shift, alts?.[i]));
    draft.commit();
  };
  /** The lines of Start in the order they are drawn: their ink, their ends where there are any, and their runs. */
  const lines = () => [...document.marks("start")].sort(([a], [b]) => compareKeys(a, b)).map(([, mark]) => {
    const { look: { ink, ends }, runs } = mark as LineMark;
    const shown = ends.some((end) => end !== "none") ? { ends } : {};
    return { ink, ...shown, runs: runs.map((run) => run.map((stop) => stop.replace(/^g1\//, ""))) };
  });
  return { document, field, drag, lines };
}

const line = (runs: string[][], ink = NAVY, ends?: [LineEnd, LineEnd]) => ({ ink, ...(ends ? { ends } : {}), runs });
const row = (...columns: number[]) => columns.map((column) => `f:${column},0`);

describe("tracing", () => {
  it("draws one line through the cells a drag passes, slantwise through a corner too", () => {
    const { drag, lines } = sheet();
    drag(THIN, [at(0, 0), at(1, 0), at(2, 1), at(2, 2)]);
    expect(lines()).toEqual([line([["f:0,0", "f:1,0", "f:2,1", "f:2,2"]])]);
  });

  it("takes no cell beside a corner that the path passes close to", () => {
    const { drag, lines } = sheet();
    drag(THIN, [at(0, 0), [1.1, 0.95], at(1, 1)]);
    expect(lines()).toEqual([line([["f:0,0", "f:1,1"]])]);
  });

  it("runs along corners when it starts on one, and closes where it began", () => {
    const { drag, lines } = sheet();
    drag(THIN, [[1.05, 1.05], [2, 1], [2, 2], [1, 2], [1, 1]]);
    expect(lines()).toEqual([line([["v:1,1", "v:2,1", "v:2,2", "v:1,2", "v:1,1"]])]);
  });

  it("runs through the middles of sides when it starts on one", () => {
    const { drag, lines } = sheet();
    drag(THIN, [[0.5, 0.05], [1.5, 0], [2, 0.5], [2, 1.5]]);
    expect(lines()).toEqual([line([["e:0,0,N", "e:1,0,N", "e:2,0,W", "e:2,1,W"]])]);
  });

  it("runs through cells, corners and middles alike with Shift", () => {
    const { drag, lines } = sheet();
    drag(THIN, [at(0, 0), [1, 1], at(1, 1), [2, 1.5]], { shift: true });
    expect(lines()).toEqual([line([["f:0,0", "v:1,1", "f:1,1", "e:2,1,W"]])]);
  });

  it("draws nothing on a click", () => {
    const { drag, lines } = sheet();
    drag(THIN, [at(0, 0), [0.6, 0.55]]);
    expect(lines()).toEqual([]);
  });
});

describe("joining up", () => {
  it("goes on from either end of a line of the same look", () => {
    const { drag, lines } = sheet();
    drag(THIN, [at(1, 0), at(2, 0)]);
    drag(THIN, [at(2, 0), at(3, 0)]);
    drag(THIN, [at(1, 0), at(0, 0)]);
    expect(lines()).toEqual([line([row(0, 1, 2, 3)])]);
  });

  it("branches from the middle of a line of the same look", () => {
    const { drag, lines } = sheet();
    drag(THIN, [at(0, 0), at(2, 0)]);
    drag(THIN, [at(1, 0), at(1, 2)]);
    expect(lines()).toEqual([line([row(0, 1, 2), ["f:1,0", "f:1,1", "f:1,2"]])]);
  });

  it("closes when it comes back to where it began, and branches beyond that", () => {
    const { drag, lines } = sheet();
    drag(THIN, [at(1, 1), at(2, 1), at(2, 2), at(1, 2), at(1, 1), at(1, 0)]);
    expect(lines()).toEqual([line([["f:1,1", "f:2,1", "f:2,2", "f:1,2", "f:1,1"], ["f:1,1", "f:1,0"]])]);
  });

  it("begins a new line in another look, and goes on from no end of it", () => {
    const { drag, lines } = sheet();
    drag(THIN, [at(0, 0), at(1, 0)]);
    drag(THERMOMETER, [at(1, 0), at(2, 0)]);
    expect(lines()).toEqual([line([row(0, 1)]), line([row(1, 2)], THERMOMETER.ink, ["bulb", "none"])]);
  });
});

describe("what replaces what", () => {
  it("erases the stretch it runs along in the same look, and the line falls in two", () => {
    const { drag, lines } = sheet();
    drag(THIN, [at(0, 0), at(3, 0)]);
    drag(THIN, [at(1, 0), at(2, 0)]);
    expect(lines()).toEqual([line([row(0, 1)]), line([row(2, 3)])]);
  });

  it("leaves no bulb or arrow where it cut", () => {
    const { drag, lines } = sheet();
    drag(ARROW, [at(0, 0), at(3, 0)]);
    drag(ARROW, [at(1, 0), at(2, 0)]);
    expect(lines()).toEqual([line([row(0, 1)], NAVY, ["ring", "none"]), line([row(2, 3)], NAVY, ["none", "arrow"])]);
  });

  it("replaces the stretch they share in another look", () => {
    const { drag, lines } = sheet();
    drag(THIN, [at(0, 0), at(3, 0)]);
    drag(RED, [at(1, 0), at(2, 0)]);
    expect(lines()).toEqual([line([row(0, 1)]), line([row(1, 2)], RED.ink), line([row(2, 3)])]);
  });

  it.each([[ARROW, 0, 3], [ARROW, 3, 0], [THERMOMETER, 0, 3], [THERMOMETER, 3, 0]])("takes all of a line with ends that it runs along, either way", (look, from, to) => {
    for (const next of [look, { ...look, ink: RED.ink }]) {
      const { drag, lines } = sheet();
      drag(look, [at(0, 0), at(3, 0)]);
      drag(next, [at(from, 0), at(to, 0)]);
      expect(lines()).toEqual(next === look ? [] : [line([from ? row(3, 2, 1, 0) : row(0, 1, 2, 3)], RED.ink, look.ends)]);
    }
  });

  it("brings an arrow back whole when the drag along it backs up", () => {
    const { drag, lines } = sheet();
    drag(ARROW, [at(0, 0), at(3, 0)]);
    drag(ARROW, [at(0, 0), at(3, 0), at(0, 0)]);
    expect(lines()).toEqual([line([row(0, 1, 2, 3)], NAVY, ["ring", "arrow"])]);
  });

  it("lets a thermometer and a route through the same cells live together", () => {
    const { drag, lines } = sheet();
    drag(THIN, [at(0, 0), at(3, 0)]);
    drag(THERMOMETER, [at(0, 0), at(3, 0)]);
    expect(lines()).toEqual([line([row(0, 1, 2, 3)]), line([row(0, 1, 2, 3)], THERMOMETER.ink, ["bulb", "none"])]);
  });

  it("keeps both with Ctrl", () => {
    const { drag, lines } = sheet();
    drag(THIN, [at(0, 0), at(2, 0)]);
    drag(RED, [at(0, 0), at(2, 0)], { ctrl: true });
    drag(THIN, [at(0, 0), at(2, 0)], { ctrl: true });
    expect(lines()).toEqual([line([row(0, 1, 2)]), line([row(0, 1, 2)], RED.ink), line([row(0, 1, 2)])]);
  });

  it("takes the stretch from the line drawn last with the right button, whatever its look", () => {
    const { drag, lines } = sheet();
    drag(THIN, [at(0, 0), at(2, 0)]);
    drag(THERMOMETER, [at(0, 0), at(2, 0)]);
    drag(THIN, [at(1, 0), at(2, 0)], { erase: true });
    expect(lines()).toEqual([line([row(0, 1, 2)]), line([row(0, 1)], THERMOMETER.ink, ["bulb", "none"])]);
  });

  it("opens a loop where it is cut once", () => {
    const { drag, lines } = sheet();
    drag(THIN, [at(0, 0), at(1, 0), at(1, 1), at(0, 1), at(0, 0)]);
    drag(THIN, [at(0, 0), at(1, 0)]);
    expect(lines()).toEqual([line([["f:1,0", "f:1,1", "f:0,1", "f:0,0"]])]);
  });

  it("cuts a branch off, and keeps the far ends of branches without an end", () => {
    const { drag, lines } = sheet();
    drag(ARROW, [at(0, 0), at(2, 0)]);
    drag(ARROW, [at(1, 0), at(1, 2)]);
    drag(ARROW, [at(1, 0), at(1, 1)]);
    expect(lines()).toEqual([line([row(0, 1, 2)], NAVY, ["ring", "arrow"]), line([["f:1,1", "f:1,2"]])]);
  });
});

describe("a ring over several cells", () => {
  const PILL: LineSettings = { ...ARROW, over: 2 };
  const marks = (document: DesignDocument) => [...document.marks("start").values()].map((mark) => (mark as LineMark).over);

  it("is drawn with every line of the tool, unless the line has no end that covers a cell", () => {
    const { document, drag, lines } = sheet();
    drag(PILL, [at(0, 0), at(3, 0)]);
    drag({ ...PILL, ends: ["none", "arrow"] }, [at(0, 1), at(3, 1)]);
    expect(lines()[0]).toEqual(line([row(0, 1, 2, 3)], NAVY, ["ring", "arrow"]));
    expect(marks(document)).toEqual([2, undefined]);
  });

  it("tells two lines apart: one that covers more takes the place of one that covers less", () => {
    const { document, drag, lines } = sheet();
    drag(ARROW, [at(0, 0), at(3, 0)]);
    drag(PILL, [at(0, 0), at(3, 0)]);
    expect(lines()).toHaveLength(1);
    expect(marks(document)).toEqual([2]);
    drag(PILL, [at(0, 0), at(3, 0)]);
    expect(lines()).toEqual([]);
  });

  it("goes with the ring: a piece without one covers nothing", () => {
    const { document, drag, lines } = sheet();
    drag(PILL, [at(0, 0), at(4, 0)]);
    drag(PILL, [at(2, 0), at(3, 0)]);
    expect(lines()).toEqual([line([row(0, 1, 2)], NAVY, ["ring", "none"]), line([row(3, 4)], NAVY, ["none", "arrow"])]);
    expect(marks(document)).toEqual([2, undefined]);
  });

  it("stays as the line grows at either end", () => {
    const { document, drag, lines } = sheet();
    drag(PILL, [at(1, 0), at(3, 0)]);
    drag(PILL, [at(3, 0), at(4, 0)]);
    drag(PILL, [at(1, 0), at(0, 0)]);
    expect(lines()).toEqual([line([row(0, 1, 2, 3, 4)], NAVY, ["ring", "arrow"])]);
    expect(marks(document)).toEqual([2]);
  });
});

describe("each drag is its own line", () => {
  it("never goes on from another line", () => {
    const { drag, lines } = sheet();
    drag(APART, [at(0, 0), at(2, 0)]);
    drag(APART, [at(2, 0), at(3, 0)]);
    expect(lines()).toEqual([line([row(0, 1, 2)]), line([row(2, 3)])]);
  });

  it("erases only exactly the same line, either way round", () => {
    const { drag, lines } = sheet();
    drag(APART, [at(0, 0), at(2, 0)]);
    drag(APART, [at(1, 0), at(2, 0)]);
    drag(APART, [at(0, 0), at(3, 0)]);
    expect(lines()).toHaveLength(3);
    drag(APART, [at(2, 0), at(0, 0)]);
    expect(lines()).toEqual([line([row(1, 2)]), line([row(0, 1, 2, 3)])]);
  });

  it("replaces exactly the same line in another look, and lives beside lines that do not keep apart", () => {
    const { drag, lines } = sheet();
    drag(THIN, [at(0, 0), at(2, 0)]);
    drag(APART, [at(0, 0), at(2, 0)]);
    drag({ ...APART, ink: RED.ink }, [at(0, 0), at(2, 0)]);
    expect(lines()).toEqual([line([row(0, 1, 2)]), line([row(0, 1, 2)], RED.ink)]);
  });

  it("decides only when the drag ends, and not when it is dropped", () => {
    const { document, field, lines } = sheet();
    const ground: Ground = { document, drawing: "start", field };
    for (const keep of [false, true]) {
      const draft = document.begin();
      const stroke = lineTool(APART).start(ground, draft, at(0, 0), NO_KEYS);
      stroke.move(at(2, 0));
      if (keep) draft.commit();
      else draft.drop();
    }
    expect(lines()).toEqual([line([row(0, 1, 2)])]);
  });
});

describe("Alt during a drag", () => {
  const [o, I] = [false, true];

  it("goes straight from the last stop the trace reached, from the moment Alt is pressed", () => {
    const { drag, lines } = sheet();
    drag(THIN, [at(0, 0), at(1, 0), [1.6, 0.7], at(3, 2)], {}, [o, o, I, I]);
    expect(lines()).toEqual([line([["f:0,0", "f:1,0", "f:2,1", "f:3,2"]])]);
  });

  it("traces on from the end of the piece once Alt is let go, and goes straight again when it is pressed again", () => {
    const { drag, lines } = sheet();
    drag(THIN, [at(0, 0), at(1, 0), [1.6, 0.7], at(3, 2), at(3, 3), [3.55, 3.45], at(0, 3)], {}, [o, o, I, I, o, I, I]);
    expect(lines()).toEqual([line([["f:0,0", "f:1,0", "f:2,1", "f:3,2", "f:3,3", "f:2,3", "f:1,3", "f:0,3"]])]);
  });

  it("traces on from a free end, and backing up takes the stretches of a piece back one by one", () => {
    const { drag, lines } = sheet();
    drag(THIN, [at(0, 0), [2.2, 2.75], at(2, 3)], {}, [I, I, o]);
    expect(lines()).toEqual([line([["f:0,0", "@2.2,2.75", "f:2,2", "f:2,3"]])]);
    drag(RED, [at(4, 0), at(4, 1), at(4, 4), at(4, 3)], {}, [o, o, I, o]);
    expect(lines().at(-1)).toEqual(line([["f:4,0", "f:4,1", "f:4,2", "f:4,3"]], "#c8452f"));
  });

  it("keeps one pair of ends however often Alt is pressed", () => {
    const { drag, lines } = sheet();
    drag(ARROW, [at(0, 4), at(1, 4), [1.6, 4.3], at(3, 2), at(3, 1)], {}, [o, o, I, I, o]);
    expect(lines()).toEqual([line([["f:0,4", "f:1,4", "f:2,3", "f:3,2", "f:3,1"]], NAVY, ["ring", "arrow"])]);
  });
});

describe("one straight piece with Alt", () => {
  const ALT = { alt: true };

  it("runs from the press to where the drag ends, whatever the pointer passed on the way", () => {
    const { drag, lines } = sheet();
    drag(THIN, [at(0, 0), at(4, 4), at(3, 0), at(4, 1)], ALT);
    expect(lines()).toEqual([line([["f:0,0", "f:4,1"]])]);
  });

  it("takes the stops it runs exactly through, so a trace of the same look erases it", () => {
    const { drag, lines } = sheet();
    drag(THIN, [at(0, 0), at(3, 3)], ALT);
    expect(lines()).toEqual([line([["f:0,0", "f:1,1", "f:2,2", "f:3,3"]])]);
    drag(THIN, [at(0, 0), at(1, 1), at(2, 2), at(3, 3)]);
    expect(lines()).toEqual([]);
  });

  it("lands an end on a stop of any sort close to it, and leaves it free elsewhere, also off the grid", () => {
    const { drag, lines } = sheet();
    drag(THIN, [[1.06, 1.04], [3.1, 1.5]], ALT);
    drag(THIN, [at(0, 3), [2.3, 3.2]], ALT);
    drag(THIN, [at(4, 4), [5.6, 2.2]], ALT);
    expect(lines()).toEqual([line([["v:1,1", "e:3,1,W"]]), line([["f:0,3", "@2.3,3.2"]]), line([["f:4,4", "@5.6,2.2"]])]);
  });

  it("goes on from the end of a line of the same look, and draws nothing on a click", () => {
    const { drag, lines } = sheet();
    drag(THIN, [at(0, 0), at(1, 0)]);
    drag(THIN, [at(1, 0), at(3, 2)], ALT);
    drag(THIN, [at(4, 4), [4.55, 4.5]], ALT);
    expect(lines()).toEqual([line([["f:0,0", "f:1,0", "f:2,1", "f:3,2"]])]);
  });

  it("ends on another grid, and takes only the stops of printed cells on the way", () => {
    const { drag, lines } = sheet(true);
    drag(ARROW, [at(4, 0), [7.5, 0.5]], ALT);
    expect(lines()).toEqual([line([["f:4,0", "g2/f:0,0"]], NAVY, ["ring", "arrow"])]);
  });

  it("erases with the right button along the stretches it runs", () => {
    const { drag, lines } = sheet();
    drag(THIN, [at(0, 0), at(1, 1), at(2, 2), at(3, 3)]);
    drag(RED, [at(1, 1), at(3, 3)], { ...ALT, erase: true });
    expect(lines()).toEqual([line([["f:0,0", "f:1,1"]])]);
  });
});

it("saves and opens lines with their ends, branches and loops", () => {
  const { document, drag } = sheet(true);
  drag(THIN, [at(4, 4), [5.6, 2.2]], { alt: true });
  drag(THIN, [at(4, 0), [7.5, 0.5]], { alt: true });
  drag(ARROW, [at(0, 0), at(2, 0)]);
  drag(ARROW, [at(1, 0), at(1, 2)]);
  drag(APART, [at(0, 3), at(1, 3), at(1, 4), at(0, 4), at(0, 3)]);
  const design = document.toDesign();
  expect(readDesign(writeDesign(design)).start).toEqual(design.start);
});
