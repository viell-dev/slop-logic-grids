import { describe, expect, it } from "vitest";
import {
  type Design,
  FORMAT,
  type Layout,
  MAX_ADDED_CELLS,
  emptyLayout,
  newDesign,
  parseDesign,
  parseEdge,
  parseFace,
  parseSheetEdge,
  parseSheetFace,
  serializeDesign,
} from "./document.ts";

function sample(): Design {
  const doc = newDesign(3, 2);
  doc.title = "  Ünïcode 🧩 title\t";
  doc.rules = "Line one\r\n\n  indented — “quoted” 漢字​ ";
  doc.start.fills["0,0"] = "#112233";
  doc.start.fills["2,1"] = "#abcdef";
  doc.start.borders["h,0,0"] = { color: "#000000", width: 0.1 };
  doc.start.borders["h,2,2"] = { color: "#000000", width: 0.1 };
  doc.start.borders["v,3,1"] = { color: "#ff0000", width: 0.05 };
  doc.start.labels.push({ id: "a", x: -0.5, y: 2.75, text: " 1 ", color: "#333333", size: 0.6 });
  doc.end = { fills: { "1,1": "#00ff00" }, borders: {}, labels: [], regions: [], diagonals: {} };
  doc.end.labels.push({ id: "a", x: 10.25, y: -3, text: "", color: "#333333", size: 1 });
  return doc;
}

/** A 3 by 2 grid without its top-left cell, with cells added above, to the left and to the right. */
function shaped(): Design {
  const doc = sample();
  doc.layout = { gap: 0.25, added: ["-1,0", "0,-1", "4,1"], removed: ["0,0"] };
  delete doc.start.fills["0,0"];
  doc.start.fills["-1,0"] = "#445566";
  doc.start.borders["v,-1,0"] = { color: "#000000", width: 0.1 };
  doc.start.borders["h,0,-1"] = { color: "#000000", width: 0.1 };
  doc.start.regions.push(
    { cells: ["1,0", "0,-1"], color: "#ffcc00" },
    { cells: ["4,1"], color: "#00ccff" },
  );
  doc.start.diagonals["-1,0"] = { direction: "/", color: "#000000", width: 0.1 };
  doc.start.diagonals["2,1"] = { direction: "\\", color: "#ff0000", width: 0.05 };
  return doc;
}

function withFile(change: (file: Record<string, any>) => void): string {
  const file = JSON.parse(serializeDesign(sample())) as Record<string, any>;
  change(file);
  return JSON.stringify(file);
}

/**
 * A version 2 file of the same design. Version 2 kept the design's own shape beside the marker.
 * Its marks must sit on active cells; the fixtures below are written out in full.
 */
function withVersion2File(change: (file: Record<string, any>) => void): string {
  const file = { format: FORMAT, version: 2, ...sample() } as Record<string, any>;
  change(file);
  return JSON.stringify(file);
}

describe("newDesign", () => {
  it("creates an untitled, empty design without an end state", () => {
    expect(newDesign(5, 7)).toEqual({
      title: "Untitled puzzle",
      rules: "",
      cols: 5,
      rows: 7,
      layout: { gap: 0, added: [], removed: [] },
      start: { fills: {}, borders: {}, labels: [], regions: [], diagonals: {} },
      end: null,
    });
  });

  it.each([0, 101, 2.5, Number.NaN, Number.POSITIVE_INFINITY, -1])(
    "rejects dimension %s",
    (size) => {
      expect(() => newDesign(size, 3)).toThrow(Error);
      expect(() => newDesign(3, size)).toThrow(Error);
    },
  );

  it("accepts the dimension limits", () => {
    expect(newDesign(1, 100).rows).toBe(100);
  });
});

describe("parseFace and parseEdge with a layout", () => {
  const layout: Layout = { gap: 0, added: ["-1,0", "4,1"], removed: ["0,0", "2,1"] };
  const face = (key: string) => parseFace(key, 3, 2, layout);
  const edge = (key: string) => parseEdge(key, 3, 2, layout);

  it("reads core and added cells, but not removed or absent ones", () => {
    expect(face("1,0")).toEqual({ x: 1, y: 0 });
    expect(face("-1,0")).toEqual({ x: -1, y: 0 });
    expect(face("4,1")).toEqual({ x: 4, y: 1 });
    for (const key of ["0,0", "2,1", "3,1", "-1,1", "-0,1", "-01,0", "+1,0", "--1,0", "-1,0 "]) {
      expect(face(key), key).toBeNull();
    }
  });

  it("reads edges that touch an active cell on either side", () => {
    // Around the added cell at -1,0.
    expect(edge("v,-1,0")).toEqual({ x1: -1, y1: 0, x2: -1, y2: 1 });
    expect(edge("v,0,0")).toEqual({ x1: 0, y1: 0, x2: 0, y2: 1 });
    expect(edge("h,-1,0")).toEqual({ x1: -1, y1: 0, x2: 0, y2: 0 });
    expect(edge("h,-1,1")).toEqual({ x1: -1, y1: 1, x2: 0, y2: 1 });
    // Between the removed cell at 0,0 and its active neighbours.
    expect(edge("v,1,0")).not.toBeNull();
    expect(edge("h,0,1")).not.toBeNull();
    // Beside no active cell: above the removed cell, around the removed corner, and far away.
    for (const key of ["h,0,0", "v,3,1", "h,2,2", "v,-2,0", "v,-0,0", "h,50,50"]) {
      expect(edge(key), key).toBeNull();
    }
  });

  it("keeps to the core rectangle without a layout", () => {
    for (const key of ["-1,0", "4,1", "-0,0"]) expect(parseFace(key, 3, 2), key).toBeNull();
    for (const key of ["v,-1,0", "h,-1,0", "h,0,-1", "v,-0,0"]) {
      expect(parseEdge(key, 3, 2), key).toBeNull();
    }
    expect(parseFace("0,0", 3, 2)).toEqual({ x: 0, y: 0 });
    expect(parseEdge("v,3,1", 3, 2)).toEqual({ x1: 3, y1: 1, x2: 3, y2: 2 });
  });
});

describe("parseSheetFace and parseSheetEdge", () => {
  const layout: Layout = { gap: 0, added: ["-1,0"], removed: ["0,0", "1,0", "2,1"] };
  const face = (key: string) => parseSheetFace(key, 3, 2, layout);
  const edge = (key: string) => parseSheetEdge(key, 3, 2, layout);

  it("reads any cell of the sheet, added or not, but not a hole", () => {
    expect(face("2,0")).toEqual({ x: 2, y: 0 });
    expect(face("-1,0")).toEqual({ x: -1, y: 0 });
    expect(face("3,1")).toEqual({ x: 3, y: 1 });
    expect(face("-1000,999")).toEqual({ x: -1000, y: 999 });
    for (const key of ["0,0", "2,1", "1000,0", "0,-1001", "-0,5", "05,5", "5.5,5", "5,5 "]) {
      expect(face(key), key).toBeNull();
    }
  });

  it("reads edges beside a drawable cell, far from the grid or on the rim of a hole", () => {
    expect(edge("h,50,50")).toEqual({ x1: 50, y1: 50, x2: 51, y2: 50 });
    expect(edge("v,-2,0")).toEqual({ x1: -2, y1: 0, x2: -2, y2: 1 });
    expect(edge("h,0,0")).toEqual({ x1: 0, y1: 0, x2: 1, y2: 0 });
    expect(edge("v,1000,0")).toEqual({ x1: 1000, y1: 0, x2: 1000, y2: 1 });
    expect(edge("h,0,1000")).toEqual({ x1: 0, y1: 1000, x2: 1, y2: 1000 });
    // Between two holes, past the reach of the sheet, and malformed.
    for (const key of ["v,1,0", "v,1001,0", "h,0,-1001", "h,1000,0", "v,-0,0", "d,0,0"]) {
      expect(edge(key), key).toBeNull();
    }
  });
});

describe("serializeDesign and parseDesign", () => {
  it("round-trips a layout with regions and diagonals", () => {
    const doc = shaped();
    const text = serializeDesign(doc);
    expect(JSON.parse(text)).toMatchObject({
      version: 3,
      grid: { kind: "square", cols: 3, rows: 2, layout: doc.layout },
    });
    expect(parseDesign(text)).toEqual(doc);
    expect(serializeDesign(parseDesign(text))).toBe(text);
  });

  it("round-trips all data, Unicode and whitespace exactly", () => {
    const doc = sample();
    const text = serializeDesign(doc);
    expect(parseDesign(text)).toEqual(doc);
    expect(serializeDesign(parseDesign(text))).toBe(text);
  });

  it("writes a format marker and only the design's data", () => {
    const doc = sample() as Design & { extra?: string };
    doc.extra = "not data";
    (doc.start.labels[0] as Record<string, unknown>).selected = true;
    const file = JSON.parse(serializeDesign(doc)) as Record<string, unknown>;
    expect(Object.keys(file)).toEqual([
      "format",
      "version",
      "title",
      "rules",
      "grid",
      "start",
      "end",
    ]);
    expect(Object.keys(file.grid as object)).toEqual(["kind", "cols", "rows", "layout"]);
    expect(file.format).toBe(FORMAT);
    expect(JSON.stringify(file)).not.toContain("selected");
  });

  it("keeps a null end state", () => {
    const doc = newDesign(2, 2);
    expect(parseDesign(serializeDesign(doc)).end).toBeNull();
  });

  it("refuses to serialize invalid data", () => {
    const doc = sample();
    doc.start.fills["1000,0"] = "#000000";
    expect(() => serializeDesign(doc)).toThrow(/invalid cell/);
  });

  it("normalizes colors to lowercase", () => {
    const doc = sample();
    doc.start.fills["0,0"] = "#ABCDEF";
    expect(parseDesign(serializeDesign(doc)).start.fills["0,0"]).toBe("#abcdef");
  });
});

describe("version 1 files", () => {
  /** Written out in full so that changes to the current format cannot alter it. */
  function version1(): Record<string, any> {
    return {
      format: "logic-grids-design",
      version: 1,
      title: "Old puzzle",
      rules: "Old rules",
      cols: 3,
      rows: 2,
      start: {
        fills: { "0,0": "#112233", "2,1": "#abcdef" },
        borders: { "v,3,1": { color: "#ff0000", width: 0.05 } },
        labels: [{ id: "a", x: -0.5, y: 2.75, text: "1", color: "#333333", size: 0.6 }],
      },
      end: { fills: { "1,1": "#00ff00" }, borders: {}, labels: [] },
    };
  }

  it("opens with an empty layout, regions and diagonals", () => {
    const { format: _format, version: _version, ...old } = version1();
    expect(parseDesign(JSON.stringify(version1()))).toEqual({
      ...old,
      layout: { gap: 0, added: [], removed: [] },
      start: { ...old.start, regions: [], diagonals: {} },
      end: { ...old.end, regions: [], diagonals: {} },
    });
  });

  it("keeps a null end state", () => {
    expect(parseDesign(JSON.stringify({ ...version1(), end: null })).end).toBeNull();
  });

  it("saves as version 3 without changing the design", () => {
    const doc = parseDesign(JSON.stringify(version1()));
    const text = serializeDesign(doc);
    expect(JSON.parse(text).version).toBe(3);
    expect(parseDesign(text)).toEqual(doc);
  });

  const border = { color: "#000000", width: 0.1 };
  const cases: [string, (file: Record<string, any>) => void][] = [
    ["a negative fill", (f) => (f.start.fills["-1,0"] = "#000000")],
    ["a fill past the right", (f) => (f.end.fills["3,0"] = "#000000")],
    ["a negative edge", (f) => (f.start.borders["v,-1,0"] = border)],
    ["an edge past the bottom", (f) => (f.start.borders["h,0,3"] = border)],
    ["a missing start", (f) => delete f.start],
    ["an undefined end", (f) => delete f.end],
    ["an end that is a list", (f) => (f.end = [])],
    ["missing labels", (f) => delete f.start.labels],
  ];
  it.each(cases)("rejects %s", (_name, change) => {
    const file = version1();
    change(file);
    expect(() => parseDesign(JSON.stringify(file))).toThrow(Error);
  });

  it("does not let a layout widen the version 1 bounds", () => {
    const file = version1();
    file.layout = { gap: 0, added: ["-1,0"], removed: [] };
    file.start.fills["-1,0"] = "#000000";
    expect(() => parseDesign(JSON.stringify(file))).toThrow(/start\.fills has an invalid cell/);
  });
});

describe("version 2 files", () => {
  /** `shaped()` as version 2 saved it, written out in full so the current format cannot alter it. */
  function version2(): Record<string, any> {
    return {
      format: "logic-grids-design",
      version: 2,
      title: "Old shaped puzzle",
      rules: "Old rules",
      cols: 3,
      rows: 2,
      layout: { gap: 0.25, added: ["-1,0", "0,-1", "4,1"], removed: ["0,0"] },
      start: {
        fills: { "2,1": "#abcdef", "-1,0": "#445566" },
        borders: {
          "h,2,2": { color: "#000000", width: 0.1 },
          "v,3,1": { color: "#ff0000", width: 0.05 },
          "v,-1,0": { color: "#000000", width: 0.1 },
          "h,0,-1": { color: "#000000", width: 0.1 },
        },
        labels: [{ id: "a", x: -0.5, y: 2.75, text: " 1 ", color: "#333333", size: 0.6 }],
        regions: [
          { cells: ["1,0", "0,-1"], color: "#ffcc00" },
          { cells: ["4,1"], color: "#00ccff" },
        ],
        diagonals: {
          "-1,0": { direction: "/", color: "#000000", width: 0.1 },
          "2,1": { direction: "\\", color: "#ff0000", width: 0.05 },
        },
      },
      end: {
        fills: { "1,1": "#00ff00" },
        borders: {},
        labels: [{ id: "a", x: 10.25, y: -3, text: "", color: "#333333", size: 1 }],
        regions: [],
        diagonals: {},
      },
    };
  }

  /** Changes a valid file, so each failure comes from the change alone. */
  function changed(change: (file: Record<string, any>) => void): () => Design {
    const file = version2();
    change(file);
    return () => parseDesign(JSON.stringify(file));
  }

  it("opens unchanged and saves as version 3", () => {
    const { format: _format, version: _version, ...old } = version2();
    const doc = parseDesign(JSON.stringify(version2()));
    expect(doc).toEqual(old);
    const text = serializeDesign(doc);
    expect(JSON.parse(text)).toMatchObject({ version: 3, grid: { kind: "square" } });
    expect(parseDesign(text)).toEqual(doc);
  });

  it("keeps marks to active cells and takes none of the later additions", () => {
    const outside: [string, (file: Record<string, any>) => void][] = [
      ["a fill off the grid", (f) => (f.start.fills["3,0"] = "#000000")],
      ["a far edge", (f) => (f.start.borders["h,50,50"] = border)],
      ["a region off the grid", (f) => f.start.regions.push({ cells: ["5,5"], color: "#000000" })],
      ["a diagonal off the grid", (f) => (f.end.diagonals["5,5"] = diagonal)],
      ["an automatic region color", (f) => (f.start.regions[0].color = "auto")],
      ["an automatic label color", (f) => (f.start.labels[0].color = "auto")],
    ];
    for (const [name, change] of outside) expect(changed(change), name).toThrow(Error);

    // Fields version 2 never had are dropped like any other unknown data, valid or not.
    const doc = changed((f) => {
      f.grid = { kind: "hex" };
      f.layout.columnGaps = { "1": 99 };
      f.start.lines = [{ x1: 0, y1: 0, x2: 0, y2: 0 }];
      f.start.borders["h,2,2"].notch = "positive";
      f.start.labels[0].placement = "clue";
    })();
    const { format: _format, version: _version, ...old } = version2();
    expect(doc).toEqual(old);
  });

  const border = { color: "#000000", width: 0.1 };
  const diagonal = { direction: "/", color: "#000000", width: 0.1 };
  const cases: [string, (file: Record<string, any>) => void, RegExp][] = [
    ["a missing layout", (f) => delete f.layout, /layout must be an object/],
    ["a layout list", (f) => (f.layout = []), /layout must be an object/],
    ["a missing gap", (f) => delete f.layout.gap, /layout\.gap/],
    ["a negative gap", (f) => (f.layout.gap = -0.01), /layout\.gap/],
    ["a gap over half a cell", (f) => (f.layout.gap = 0.51), /layout\.gap/],
    ["a text gap", (f) => (f.layout.gap = "0"), /layout\.gap/],
    ["missing added cells", (f) => delete f.layout.added, /layout\.added must be a list/],
    ["an added cells object", (f) => (f.layout.added = {}), /layout\.added must be a list/],
    ["an added cell that is not text", (f) => f.layout.added.push([5, 5]), /layout\.added\[3\]/],
    ["an added cell in the core", (f) => f.layout.added.push("1,1"), /added has an invalid cell/],
    ["a repeated added cell", (f) => f.layout.added.push("-1,0"), /added repeats cell/],
    ["a negative zero", (f) => f.layout.added.push("-0,5"), /added has an invalid cell/],
    ["a leading zero", (f) => f.layout.added.push("05,0"), /added has an invalid cell/],
    ["a fractional cell", (f) => f.layout.added.push("5.5,0"), /added has an invalid cell/],
    ["an added cell too far left", (f) => f.layout.added.push("-1001,0"), /added has an invalid/],
    ["an added cell too far down", (f) => f.layout.added.push("0,1000"), /added has an invalid/],
    ["missing removed cells", (f) => delete f.layout.removed, /layout\.removed must be a list/],
    ["a removed cell outside the core", (f) => f.layout.removed.push("3,0"), /removed has an inv/],
    ["a removed added cell", (f) => f.layout.removed.push("-1,0"), /removed has an invalid/],
    ["a repeated removed cell", (f) => f.layout.removed.push("0,0"), /removed repeats cell/],
    ["a fill on a removed cell", (f) => (f.start.fills["0,0"] = "#000000"), /start\.fills/],
    ["a fill on an absent cell", (f) => (f.start.fills["-1,1"] = "#000000"), /start\.fills/],
    ["an end fill on a removed cell", (f) => (f.end.fills["0,0"] = "#000000"), /end\.fills/],
    ["an edge beside no cell", (f) => (f.start.borders["v,-2,0"] = border), /start\.borders/],
    ["missing regions", (f) => delete f.start.regions, /start\.regions must be a list/],
    ["a regions object", (f) => (f.start.regions = {}), /start\.regions must be a list/],
    ["a region that is not an object", (f) => f.start.regions.push(null), /regions\[2\]/],
    ["a region without cells", (f) => delete f.start.regions[0].cells, /cells must be a list/],
    ["an empty region", (f) => (f.start.regions[0].cells = []), /must not be empty/],
    ["a removed region cell", (f) => f.start.regions[0].cells.push("0,0"), /invalid cell "0,0"/],
    ["a repeated region cell", (f) => f.start.regions[0].cells.push("1,0"), /repeats cell "1,0"/],
    ["overlapping regions", (f) => f.start.regions[1].cells.push("1,0"), /\[1\]\.cells repeats/],
    ["a bad region color", (f) => (f.start.regions[0].color = "red"), /regions\[0\]\.color/],
    ["missing diagonals", (f) => delete f.start.diagonals, /diagonals must be an object/],
    ["a diagonals list", (f) => (f.start.diagonals = []), /diagonals must be an object/],
    ["a removed diagonal", (f) => (f.start.diagonals["0,0"] = diagonal), /invalid cell "0,0"/],
    ["an unknown direction", (f) => (f.start.diagonals["2,1"].direction = "x"), /direction/],
    ["a doubled backslash", (f) => (f.start.diagonals["2,1"].direction = "\\\\"), /direction/],
    ["a bad diagonal color", (f) => (f.start.diagonals["2,1"].color = "#fff"), /\.color/],
    ["a zero diagonal width", (f) => (f.start.diagonals["2,1"].width = 0), /\.width/],
    ["a huge diagonal width", (f) => (f.start.diagonals["2,1"].width = 5), /\.width/],
  ];
  it.each(cases)("rejects %s", (_name, change, message) => {
    expect(changed(change)).toThrow(message);
  });

  it("lets the start and end use the same cell in different regions", () => {
    const load = changed((f) => f.end.regions.push({ cells: ["1,0"], color: "#000000" }));
    expect(load().end?.regions).toHaveLength(1);
  });
});

describe("version 3 files", () => {
  /** Changes a valid file, so each failure comes from the change alone. */
  function changed(change: (file: Record<string, any>) => void): () => Design {
    const file = JSON.parse(serializeDesign(shaped())) as Record<string, any>;
    change(file);
    return () => parseDesign(JSON.stringify(file));
  }

  const border = { color: "#000000", width: 0.1 };
  const diagonal = { direction: "/", color: "#000000", width: 0.1 };
  const line = { x1: -3.5, y1: 0, x2: 4, y2: 0.25, color: "#ABCDEF", width: 0.1 };

  it("round-trips marks off the grid, lines, notches, placements and automatic colors", () => {
    const doc = shaped();
    doc.layout.columnGaps = { "-1000": 0.01, "0": 3, "1000": 1.5 };
    doc.layout.rowGaps = { "2": 0.5 };
    doc.start.fills["7,-4"] = "#123456";
    doc.start.fills["-1000,999"] = "#123456";
    doc.start.borders["h,50,50"] = { color: "#000000", width: 0.1, notch: "positive" };
    doc.start.borders["v,1000,0"] = { color: "#000000", width: 0.1, notch: "negative" };
    doc.start.labels.push(
      { id: "b", x: 0.25, y: 0.25, text: "3", color: "auto", size: 0.3, placement: "clue" },
      { id: "c", x: 900, y: -900, text: "4", color: "#333333", size: 0.3, placement: "split" },
    );
    doc.start.regions.push({ cells: ["9,9", "-5,0"], color: "auto" });
    doc.start.diagonals["9,9"] = { direction: "/", color: "#000000", width: 0.1 };
    doc.start.lines = [
      { x1: -1000, y1: 1000, x2: 1000, y2: -1000, color: "#abcdef", width: 0.01 },
      { x1: 0.5, y1: 0.5, x2: 0.5, y2: 2, color: "#000000", width: 1 },
    ];
    const text = serializeDesign(doc);
    expect(parseDesign(text)).toEqual(doc);
    expect(serializeDesign(parseDesign(text))).toBe(text);
    expect(JSON.parse(text).grid.layout.columnGaps).toEqual(doc.layout.columnGaps);
    expect(JSON.parse(text).start.lines).toEqual(doc.start.lines);
  });

  it("leaves out empty gap maps and line lists", () => {
    const doc = shaped();
    const plain = serializeDesign(doc);
    expect(plain).not.toMatch(/columnGaps|rowGaps|lines|notch|placement/);
    doc.layout.columnGaps = {};
    doc.layout.rowGaps = {};
    doc.start.lines = [];
    expect(serializeDesign(doc)).toBe(plain);
    const loaded = changed((f) => {
      f.grid.layout.rowGaps = {};
      f.end.lines = [];
    })();
    expect(loaded.layout).not.toHaveProperty("rowGaps");
    expect(loaded.end).not.toHaveProperty("lines");
  });

  it("normalizes a line's color to lowercase", () => {
    expect(changed((f) => (f.start.lines = [line]))().start.lines?.[0]?.color).toBe("#abcdef");
  });

  const cases: [string, (file: Record<string, any>) => void, RegExp][] = [
    ["a missing grid", (f) => delete f.grid, /grid must be an object/],
    ["a grid list", (f) => (f.grid = []), /grid must be an object/],
    ["the version 2 shape", (f) => Object.assign(f, f.grid, { grid: undefined }), /grid must be/],
    ["a missing grid kind", (f) => delete f.grid.kind, /Unsupported grid kind/],
    ["a hexagonal grid", (f) => (f.grid.kind = "hex"), /Unsupported grid kind; expected "square"/],
    ["a grid kind in capitals", (f) => (f.grid.kind = "Square"), /Unsupported grid kind/],
    ["an inherited grid kind", (f) => (f.grid.kind = "constructor"), /Unsupported grid kind/],
    ["a grid kind that is not text", (f) => (f.grid.kind = ["square"]), /Unsupported grid kind/],
    ["a size beside the grid", (f) => (delete f.grid.cols, (f.cols = 3)), /cols must be/],
    ["a missing layout", (f) => delete f.grid.layout, /layout must be an object/],
    ["a fill in a hole", (f) => (f.start.fills["0,0"] = "#000000"), /start\.fills/],
    ["a fill out of reach", (f) => (f.start.fills["1000,0"] = "#000000"), /start\.fills/],
    ["a fill too far up", (f) => (f.end.fills["0,-1001"] = "#000000"), /end\.fills/],
    ["a region cell in a hole", (f) => f.start.regions[0].cells.push("0,0"), /invalid cell "0,0"/],
    ["a diagonal in a hole", (f) => (f.start.diagonals["0,0"] = diagonal), /invalid cell "0,0"/],
    ["an edge out of reach", (f) => (f.start.borders["v,1001,0"] = border), /start\.borders/],
    ["an unknown notch", (f) => (f.start.borders["h,2,2"].notch = "up"), /notch must be/],
    ["a null notch", (f) => (f.start.borders["h,2,2"].notch = null), /notch must be/],
    ["an unknown placement", (f) => (f.start.labels[0].placement = "corner"), /placement must/],
    ["an automatic fill", (f) => (f.start.fills["1,1"] = "auto"), /#rrggbb color\.$/],
    ["an automatic border", (f) => (f.start.borders["h,2,2"].color = "auto"), /\.color/],
    ["an automatic diagonal", (f) => (f.start.diagonals["2,1"].color = "auto"), /\.color/],
    ["an automatic line", (f) => (f.start.lines = [{ ...line, color: "auto" }]), /\.color/],
    ["another region color", (f) => (f.start.regions[0].color = "Auto"), /color or "auto"/],
    ["another label color", (f) => (f.start.labels[0].color = "red"), /color or "auto"/],
    ["lines that are not a list", (f) => (f.start.lines = {}), /start\.lines must be a list/],
    ["a line that is not an object", (f) => (f.start.lines = [[0, 0, 1, 1]]), /lines\[0\]/],
    ["a line without an end", (f) => (f.start.lines = [{ ...line, y2: undefined }]), /\.y2/],
    ["a line of no length", (f) => (f.end.lines = [{ ...line, x2: -3.5, y2: 0 }]), /same point/],
    ["a line out of reach", (f) => (f.start.lines = [{ ...line, x1: -1000.5 }]), /\.x1/],
    ["a line at a text position", (f) => (f.start.lines = [{ ...line, y1: "0" }]), /\.y1/],
    ["a hairline", (f) => (f.start.lines = [{ ...line, width: 0.001 }]), /\.width/],
    ["a line too wide", (f) => (f.start.lines = [{ ...line, width: 1.01 }]), /\.width/],
    ["a column gaps list", (f) => (f.grid.layout.columnGaps = []), /columnGaps must be an object/],
    ["null row gaps", (f) => (f.grid.layout.rowGaps = null), /rowGaps must be an object/],
    ["a gap out of reach", (f) => (f.grid.layout.columnGaps = { "1001": 1 }), /boundary "1001"/],
    ["a gap too far up", (f) => (f.grid.layout.rowGaps = { "-1001": 1 }), /boundary "-1001"/],
    ["a negative zero gap", (f) => (f.grid.layout.rowGaps = { "-0": 1 }), /invalid boundary/],
    ["a padded gap key", (f) => (f.grid.layout.rowGaps = { "01": 1 }), /invalid boundary/],
    ["a fractional gap key", (f) => (f.grid.layout.rowGaps = { "1.5": 1 }), /invalid boundary/],
    ["a cell as a gap key", (f) => (f.grid.layout.rowGaps = { "1,1": 1 }), /invalid boundary/],
    ["no extra space", (f) => (f.grid.layout.columnGaps = { "1": 0 }), /columnGaps\["1"\]/],
    ["negative extra space", (f) => (f.grid.layout.columnGaps = { "1": -1 }), /above 0/],
    ["too much extra space", (f) => (f.grid.layout.rowGaps = { "1": 3.01 }), /up to 3/],
    ["text extra space", (f) => (f.grid.layout.rowGaps = { "1": "1" }), /rowGaps\["1"\]/],
  ];
  it.each(cases)("rejects %s", (_name, change, message) => {
    expect(changed(change)).toThrow(message);
  });

  it("does not let a __proto__ gap key reach the prototype", () => {
    const raw = serializeDesign(shaped()).replace('"gap": 0.25,', '"gap": 0.25, "rowGaps": {"__proto__": 1},');
    expect(() => parseDesign(raw)).toThrow(/invalid boundary "__proto__"/);
  });

  it("accepts the layout limits", () => {
    const doc = newDesign(3, 2);
    doc.layout = { gap: 0.5, added: ["-1000,-1000", "999,999"], removed: [] };
    expect(parseDesign(serializeDesign(doc))).toEqual(doc);
  });

  it("limits the number of added cells", () => {
    const doc = newDesign(1, 1);
    const cell = (index: number) => `${index % 900},${Math.floor(index / 900) + 1}`;
    doc.layout.added = Array.from({ length: MAX_ADDED_CELLS }, (_, index) => cell(index));
    expect(parseDesign(serializeDesign(doc)).layout.added).toHaveLength(MAX_ADDED_CELLS);
    doc.layout.added.push(cell(MAX_ADDED_CELLS));
    expect(() => serializeDesign(doc)).toThrow(/at most 10000/);
  });

  it("refuses to serialize a design that is missing its layout", () => {
    const { layout: _layout, ...doc } = shaped();
    expect(() => serializeDesign(doc as Design)).toThrow(/layout/);
  });

  it("gives each new design its own layout", () => {
    newDesign(2, 2).layout.added.push("5,5");
    expect(newDesign(2, 2).layout).toEqual(emptyLayout());
  });
});

describe("parseDesign rejects malformed files", () => {
  const cases: [string, string][] = [
    ["non-JSON", "{nope"],
    ["a non-object", "[]"],
    ["null", "null"],
    ["a missing marker", withFile((f) => delete f.format)],
    ["another format", withFile((f) => (f.format = "something-else"))],
    ["a later version", withFile((f) => (f.version = 4))],
    ["version zero", withFile((f) => (f.version = 0))],
    ["a text version", withFile((f) => (f.version = "3"))],
    ["a missing version", withFile((f) => delete f.version)],
    ["a fractional size", withFile((f) => (f.grid.cols = 2.5))],
    ["an oversized grid", withFile((f) => (f.grid.rows = 101))],
    ["a string size", withFile((f) => (f.grid.cols = "3"))],
    ["a fractional version 2 size", withVersion2File((f) => (f.cols = 2.5))],
    ["a missing title", withFile((f) => delete f.title)],
    ["non-text rules", withFile((f) => (f.rules = 5))],
    ["a missing start", withFile((f) => delete f.start)],
    ["an undefined end", withFile((f) => delete f.end)],
  ];
  it.each(cases)("rejects %s", (_name, raw) => {
    expect(() => parseDesign(raw)).toThrow(Error);
  });

  type Change = (start: Record<string, any>) => void;

  // Off the grid, which version 2 refused and version 3 allows.
  const offGrid: [string, Change][] = [
    ["a fill outside the grid", (d) => (d.fills["3,0"] = "#000000")],
    ["a fill below the grid", (d) => (d.fills["0,2"] = "#000000")],
    ["a negative fill", (d) => (d.fills["-1,0"] = "#000000")],
    ["a horizontal edge past the right", (d) => (d.borders["h,3,0"] = { color: "#000000", width: 0.1 })],
    ["a horizontal edge below the grid", (d) => (d.borders["h,0,3"] = { color: "#000000", width: 0.1 })],
    ["a vertical edge past the right", (d) => (d.borders["v,4,0"] = { color: "#000000", width: 0.1 })],
    ["a vertical edge past the bottom", (d) => (d.borders["v,0,2"] = { color: "#000000", width: 0.1 })],
  ];
  it.each(offGrid)("rejects %s in version 2 only", (_name, change) => {
    expect(() => parseDesign(withVersion2File((f) => change(f.start)))).toThrow(/invalid/);
    expect(parseDesign(withFile((f) => change(f.start))).cols).toBe(3);
  });

  function drawing(change: Change): [string, string] {
    return [withVersion2File((f) => change(f.start)), withFile((f) => change(f.start))];
  }

  const drawingCases: [string, [string, string]][] = [
    ["a non-canonical fill key", drawing((d) => (d.fills["01,0"] = "#000000"))],
    ["a bad fill color", drawing((d) => (d.fills["0,0"] = "red"))],
    ["a short fill color", drawing((d) => (d.fills["0,0"] = "#fff"))],
    ["an unknown edge kind", drawing((d) => (d.borders["d,0,0"] = { color: "#000000", width: 0.1 }))],
    ["a zero border width", drawing((d) => (d.borders["h,0,0"] = { color: "#000000", width: 0 }))],
    ["a huge border width", drawing((d) => (d.borders["h,0,0"] = { color: "#000000", width: 5 }))],
    ["a border without color", drawing((d) => (d.borders["h,0,0"] = { width: 0.1 }))],
    ["labels that are not a list", drawing((d) => (d.labels = {}))],
    ["a label that is not an object", drawing((d) => (d.labels = ["x"]))],
    ["duplicate label ids", drawing((d) => d.labels.push({ ...d.labels[0] }))],
    ["an empty label id", drawing((d) => (d.labels[0].id = ""))],
    ["a far-away label", drawing((d) => (d.labels[0].x = 1e6))],
    ["a non-numeric label position", drawing((d) => (d.labels[0].y = "1"))],
    ["a zero label size", drawing((d) => (d.labels[0].size = 0))],
    ["a huge label size", drawing((d) => (d.labels[0].size = 100))],
    ["a non-text label", drawing((d) => (d.labels[0].text = 1))],
    ["a bad label color", drawing((d) => (d.labels[0].color = "#12345g"))],
  ];
  it.each(drawingCases)("rejects %s in versions 2 and 3", (_name, [version2, version3]) => {
    expect(() => parseDesign(version2)).toThrow(Error);
    expect(() => parseDesign(version3)).toThrow(Error);
  });

  it("rejects non-finite numbers written as JSON overflow", () => {
    const raw = serializeDesign(sample()).replace('"x": -0.5', '"x": 1e999');
    expect(() => parseDesign(raw)).toThrow(/x/);
  });

  it("does not let __proto__ keys reach the prototype", () => {
    const raw = serializeDesign(sample()).replace('"fills": {', '"fills": {"__proto__": "#000000",');
    expect(() => parseDesign(raw)).toThrow(/invalid cell/);
  });

  it("validates the end drawing too", () => {
    const raw = withFile((f) => (f.end.fills["9,9"] = "red"));
    expect(() => parseDesign(raw)).toThrow(/end\.fills/);
  });
});
