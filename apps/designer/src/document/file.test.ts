import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { freeName } from "../geometry/names";
import { Typing } from "../tools/typing";
import type { Design, Grid, LineMark, Mark, OwnRule, TextMark, Tree } from "./design";
import { DesignDocument } from "./document";
import { hexagon, newDesign } from "./newDesign";
import { readDesign } from "./readFile";
import { compareKeys, VERSION, writeDesign } from "./writeFile";

const example = readFileSync(new URL("../../../../docs/plans/example-design.json", import.meta.url), "utf8");
type Json = Record<string, any>;

/** The example with something changed. */
function changed(change: (file: Json) => void): string {
  const file = JSON.parse(example) as Json;
  change(file);
  return JSON.stringify(file);
}

describe("the example file", () => {
  it("opens, and saving it gives the same bytes every time", () => {
    const saved = writeDesign(readDesign(example));
    expect(saved).toBe(example);
    expect(writeDesign(new DesignDocument(readDesign(saved)).toDesign())).toBe(saved);
  });
});

describe("the example with gaps and clue blocks", () => {
  const text = readFileSync(new URL("../../examples/gaps-and-clues.json", import.meta.url), "utf8");

  it("opens, and saving it gives the same bytes", () => {
    const design = readDesign(text);
    expect(writeDesign(design)).toBe(text);
    expect([...design.grids.values()].map((grid) => grid.kind)).toEqual(["square", "clues", "clues", "triangle", "clues", "clues", "clues"]);
    expect([...design.start.keys()].some((key) => key.startsWith("border|"))).toBe(true);
  });
});

describe("the goals of the Help alone trial", () => {
  const folder = new URL("../../../../docs/trials/help-alone/", import.meta.url);
  const names = readdirSync(folder).filter((name) => name.endsWith(".json"));

  it.each(names)("%s opens, and saving it gives the same bytes", (name) => {
    const text = readFileSync(new URL(name, folder), "utf8");
    expect(writeDesign(readDesign(text))).toBe(text);
  });

  it("are all there, each beside its picture", () => {
    expect(names).toEqual([1, 2, 3, 4, 5].map((goal) => `goal-${goal}.json`));
    expect(readdirSync(folder).filter((name) => name.endsWith(".png"))).toEqual(names.map((name) => name.replace(".json", ".png")));
  });
});

describe("a new design", () => {
  it.each([{ kind: "square", columns: 9, rows: 4 }, { kind: "triangle", side: 3 }] as const)("of $kind survives saving", (size) => {
    const design = newDesign(size);
    expect(readDesign(writeDesign(design))).toEqual(design);
  });

  it("of triangles has six equal sides", () => {
    expect(hexagon(1)).toEqual([[0, 1, 3], [1, 0, 2]]);
    expect(hexagon(3).reduce((sum, [, first, last]) => sum + last - first + 1, 0)).toBe(54);
  });
});

describe("writing", () => {
  const ink = "#c8452f";
  const line = (runs: string[][]): Mark => ({ look: { ink, width: 0.1, dash: "solid", ends: ["none", "none"] }, runs });
  const dot = (size: number): Mark => ({ look: { shape: "dot", ink, size } });
  const withMarks = (start: [string, Mark][], more: Partial<Design> = {}): Design =>
    ({ ...newDesign({ kind: "square", columns: 5, rows: 5 }), start: new Map(start), ...more });

  it("shows nothing of what was deleted, redrawn or drawn in another order", () => {
    const run = [["g1/f:0,0", "g1/f:1,0"]];
    const one = withMarks([["line|#9", line(run)], ["symbol|g1/v:1,1~4", dot(0.3)], ["symbol|g1/v:1,1~2", dot(0.2)]]);
    const two = withMarks([["symbol|g1/v:1,1", dot(0.2)], ["symbol|g1/v:1,1~1", dot(0.3)], ["line|#3", line(run)]], { id: one.id });
    expect(writeDesign(one)).toBe(writeDesign(two));
    expect([...readDesign(writeDesign(one)).start.keys()]).toEqual(["line|#1", "symbol|g1/v:1,1", "symbol|g1/v:1,1~1"]);
  });

  it("writes the parts of a rule in one order, whichever the author said first", () => {
    const written = (rule: OwnRule) => writeDesign(withMarks([], { id: "one", meaning: { marks: {}, rules: [rule] } }));
    const [each, must]: [OwnRule["each"], Tree] = [["$a", ["every", "cell"]], ["value", "@Shade", "$a"]];
    expect(written({ must, each })).toBe(written({ each, must }));
  });

  it("renames the marks left out of the answer as it closes gaps in End", () => {
    const run = [["g1/f:0,0", "g1/f:1,0"]];
    const design = withMarks([["line|#40", line(run)]], {
      end: new Map([
        ["line|#82", line(run)], ["line|#4", line(run)],
        ["symbol|g1/v:1,1~9", dot(0.3)], ["symbol|g1/v:1,1~4", dot(0.2)],
        ["text|#71", { text: "Sum", look: { ink, size: 0.6, weight: 400, face: "sans" }, at: freeName([1, 2]) }],
        ["area|#37", { cells: run[0]!, look: { ink, width: 0.1, outline: "sides" } }],
      ]),
      play: { leftOut: ["text|#71", "line|#82", "symbol|g1/v:1,1~9", "area|#37"] },
    });
    const file = writeDesign(design);
    expect(JSON.parse(file).version).toBe(12);
    const opened = readDesign(file);
    expect(opened.play?.leftOut).toEqual(["area|#2", "line|#4", "symbol|g1/v:1,1~1", "text|#5"]);
    expect(writeDesign(opened)).toBe(file);
    design.play!.leftOut!.reverse();
    expect(writeDesign(design)).toBe(file);
  });

  it("validates the list, drops missing keys and never matches an old key against the new numbers", () => {
    const key = "line|#10";
    const design = withMarks([], {
      end: new Map([[key, line([["g1/f:0,0", "g1/f:1,0"]])]]), play: { leftOut: ["line|#1"] },
    });
    const file = JSON.parse(writeDesign(design));
    expect(file.version).toBe(6);
    file.version = 12;
    file.play = { leftOut: ["line|#1", "line|#1", "area|#2"] };
    expect(readDesign(JSON.stringify(file)).play).toEqual({ leftOut: ["line|#1"] });
    for (const invalid of ["line|#1", [5], null]) {
      file.play.leftOut = invalid;
      expect(() => readDesign(JSON.stringify(file))).toThrow(/left out of the answer/);
    }
  });

  it("keeps how many cells a ring covers, in a version that older prototypes refuse", () => {
    const design = newDesign({ kind: "square", columns: 4, rows: 1 });
    const line = { look: { ink: "auto", width: 0.06, dash: "solid", ends: ["ring", "arrow"] }, runs: [["g1/f:0,0", "g1/f:1,0", "g1/f:2,0"]] } as unknown as LineMark;
    const written = (mark: LineMark) => writeDesign({ ...design, end: new Map([["line|#1", mark]]) });
    expect(JSON.parse(written(line)).version).toBe(6);
    const pill = written({ ...line, over: 2 });
    expect(JSON.parse(pill).version).toBe(VERSION);
    expect(readDesign(pill).end.get("line|#1")).toEqual({ ...line, over: 2 });
    expect(writeDesign(readDesign(pill))).toBe(pill);
    expect(() => readDesign(pill.replace('"over": 2', '"over": 4'))).toThrow(/cells under its end/);
    expect(readDesign(pill.replace('"ring"', '"none"')).end.get("line|#1")).not.toHaveProperty("over");
  });

  it("keeps that a text runs on, in a version that older prototypes refuse", () => {
    const design = newDesign({ kind: "square", columns: 4, rows: 1 });
    const text = { look: { ink: "auto", size: 0.4, weight: 400, face: "sans" }, text: "Alexander Samson" } as TextMark;
    const long: TextMark = { ...text, look: { ...text.look, runsOn: true } };
    const written = (mark: TextMark) => writeDesign({ ...design, start: new Map([["text|g1/f:0,0", mark]]) });
    expect(JSON.parse(written(text)).version).toBe(6);
    expect(JSON.parse(written(long)).version).toBe(VERSION);
    expect(readDesign(written(long)).start.get("text|g1/f:0,0")).toEqual(long);
    expect(() => readDesign(written(long).replace('"runsOn": true', '"runsOn": 1'))).toThrow(/runsOn/);
  });

  it("goes on counting in End", () => {
    const end = new Map([["line|#1", line([["g1/f:0,0", "g1/f:1,0"]])]]);
    const written = readDesign(writeDesign(withMarks([["line|#7", line([["g1/f:2,0", "g1/f:1,0"]])]], { end })));
    expect([...written.start.keys(), ...written.end.keys()]).toEqual(["line|#1", "line|#2"]);
  });

  it("compares the numbers inside of names as numbers", () => {
    const keys = ["fill|g1/f:10,2", "fill|g1/f:2,10", "fill|g1/f:-3,0", "fill|g1/f:2,9", "fill|g1/p:2,9,0-10", "fill|g1/p:2,9,0-3", "area|#10", "area|#9"];
    expect(keys.sort(compareKeys)).toEqual([
      "area|#9", "area|#10", "fill|g1/f:-3,0", "fill|g1/f:2,9", "fill|g1/f:2,10", "fill|g1/f:10,2", "fill|g1/p:2,9,0-3", "fill|g1/p:2,9,0-10",
    ]);
  });

  it("leaves out own colours that nothing uses and adds those that are missing", () => {
    const fill = (paint: "#aabbcc" | "#c8452f"): Mark => ({ look: { paint } });
    const design = withMarks([["fill|g1/f:0,0", fill("#aabbcc")], ["fill|g1/f:1,0", fill("#c8452f")]], { colours: ["#123456"] });
    expect(readDesign(writeDesign(design)).colours).toEqual([]);
    const file = JSON.parse(writeDesign(new DesignDocument(design).toDesign())) as Json;
    expect(file.colours).toEqual(["#aabbcc"]);
  });

  it("keeps every character of a text, also separators that only some programs know", () => {
    const title = "one\u2028two\u2029three\ttab \u{1F409} \\ \"";
    expect(readDesign(writeDesign(withMarks([], { title }))).title).toBe(title);
  });

  it("opens free texts of the smallest and the largest size typed over grids of the smallest and the largest unit", () => {
    for (const [unit, size] of [[0.01, 0.15], [1000, 1.2]] as const) {
      const design = newDesign({ kind: "square", columns: 2, rows: 2 });
      design.grids.set("g1", { ...(design.grids.get("g1") as Grid), unit });
      const document = new DesignDocument(design);
      const typing = new Typing(document, { ink: "auto", size, weight: 400, face: "sans", lands: "auto", turn: 0, single: true, continues: false });
      typing.click(document.fields.list[0]!, freeName([1, 1]), { ctrl: false });
      typing.show("3");
      typing.write();
      typing.end();
      const opened = readDesign(writeDesign(document.toDesign()));
      expect([...opened.start.values()].map((mark) => (mark as TextMark).text)).toEqual(["3"]);
    }
  });

  it("opens a line with very many branches without delay", () => {
    const stop = (n: number) => `g1/f:${n},0`;
    const runs = Array.from({ length: 40_000 }, (_, n) => [stop(n), stop(n + 1)]);
    const started = performance.now();
    expect(readDesign(writeDesign(withMarks([["line|#1", line(runs)]]))).start.size).toBe(1);
    expect(performance.now() - started).toBeLessThan(3000);
  });

  it("lists the same cells in the same stretches, however they were cut", () => {
    const design = newDesign({ kind: "square", columns: 3, rows: 1 });
    const grid = design.grids.get("g1")!;
    if (grid.kind === "clues") throw new Error();
    const cut = { ...design, grids: new Map([["g1", { ...grid, cells: [[0, 2, 2], [0, 0, 1]] as [number, number, number][] }]]) };
    expect(writeDesign(cut)).toBe(writeDesign(design));
  });
});

describe("a file that cannot be opened is refused with a reason", () => {
  it.each<[string, string, RegExp]>([
    ["text", "not a file", /damaged/],
    ["a list", "[]", /must be an object/],
    ["something else", "{}", /not a Logic Grids design/],
    ["an earlier version", changed((f) => { f.version = 5; }), /earlier prototype/],
    ["an earlier format", changed((f) => { f.format = "logic-grid-drawing"; }), /earlier prototype/],
    ["a later version", changed((f) => { f.version = 14; }), /later version/],
    ["a missing grid", changed((f) => { f.version = 10; f.play = { answers: { Write: { grids: ["gone"] } } }; }), /grid in this design/],
    ["no places", changed((f) => { f.version = 10; f.play = { answers: { Place: { on: [] } } }; }), /at least one place/],
    ["a corner for paint", changed((f) => { f.version = 10; f.play = { answers: { Shade: { on: ["corner"] } } }; }), /Shade place/],
    ["no paint to offer", changed((f) => { f.version = 9; f.play = { answers: { Shade: { choices: [] } } }; }), /at least one choice/],
    ["unknown choice look", changed((f) => { f.version = 9; f.play = { answers: { Place: { choices: [{ look: "absent" }] } } }; }), /absent/],
    ["a bad comparison", changed((f) => { f.version = 9; f.play = { answers: { Connect: { perLine: "yes" } } }; }), /Separate lines/],
    ["an unknown answer tool", changed((f) => { f.version = 8; f.play = { answers: { constructor: {} } }; }), /Answer tool/],
    ["a name that is not text", changed((f) => { f.version = 8; f.play = { answers: { Shade: { name: 1 } } }; }), /Tool name/],
    ["an invisible keypad", changed((f) => { f.version = 8; f.play = { answers: { Write: { choices: " \u200b" } } }; }), /visible/],
    ["a bad case switch", changed((f) => { f.version = 8; f.play = { answers: { Write: { ignoreCase: "no" } } }; }), /Ignore case/],
    ["an unknown reading", changed((f) => { f.version = 7; f.play = { borders: "paint" }; }), /Borders must be/],
    ["an unknown kind of grid", changed((f) => { f.grids.g1.kind = "hexagon"; }), /kind this version does not know/],
    ["an inherited kind of grid", changed((f) => { f.grids.g1.kind = "toString"; }), /kind this version does not know/],
    ["an id that could be mistaken for a place", changed((f) => { f.grids["a/b"] = f.grids.g1; }), /letters, digits/],
    ["clues of a grid that is gone", changed((f) => { delete f.grids.g2; f.grids["g1.top"].of = "g2"; }), /not there/],
    ["clues of clues", changed((f) => { f.grids.x = { ...f.grids["g1.top"], of: "g1.top" }; }), /not there/],
    ["clues in an unknown direction", changed((f) => { f.grids["g1.top"].axis = "q"; }), /unknown direction/],
    ["a cell listed twice", changed((f) => { f.grids.g1.cells.push([0, 4, 6]); }), /cell twice/],
    ["too many cells", changed((f) => { f.grids.g1.cells = [[0, 0, 250_000]]; }), /more than 250,000/],
    ["a stretch that ends before it begins", changed((f) => { f.grids.g1.cells = [[0, 4, 1]]; }), /stretch of cells/],
    ["too many stacks of clues", changed((f) => { f.grids.g1.cells = Array.from({ length: 200_000 }, (_, row) => [row, 0, 0]); f.grids["g1.top"].axis = "x"; }), /more than 5,000 stacks/],
    ["too many slots of clues", changed((f) => { f.grids.g1.cells = [[0, 0, 2_999]]; f.grids["g1.top"].depth = 100; }), /more than 250,000 slots/],
    ["too many gaps", changed((f) => { f.grids.g1.gaps = Array.from({ length: 5_000 }, (_, before) => ({ axis: "x", before, size: 0.1 })); }), /more than 1,000 gaps/],
    ["half a cell", changed((f) => { f.grids.g1.cells = [[0, 0.5, 2]]; }), /whole number/],
    ["a number out of reach", changed((f) => { f.grids.g1.at = [2_000_000, 0]; }), /from -1000000 to 1000000/],
    ["a place of another kind", changed((f) => { f.start["fill|g1/f:0,0,L"] = { look: "l4" }; }), /not a place/],
    ["a place of no grid", changed((f) => { f.start["fill|g9/f:0,0"] = { look: "l4" }; }), /not a place/],
    ["another spelling of a place", changed((f) => { f.start["fill|g1/f:04,0"] = { look: "l4" }; }), /not a place/],
    ["the other name of a shared side", changed((f) => { f.start["border|g1.top/e:2;0,H"] = { look: "l2" }; }), /not a place/],
    ["a number out of reach in a name", changed((f) => { f.start["fill|g1/f:1000001,0"] = { look: "l4" }; }), /not a place/],
    ["a fill on a side", changed((f) => { f.start["fill|g1/e:0,0,N"] = { look: "l4" }; }), /cannot hold a fill/],
    ["two fills on one part", changed((f) => { f.start["fill|g1/p:4,0,0-3"] = { look: "l4" }; }), /lies on another fill/],
    ["two borders on one side", changed((f) => { f.start["border|g1/e:2,0,W~1"] = { look: "l2" }; }), /second border/],
    ["a mark of an unknown kind", changed((f) => { f.start["picture|g1/f:0,0"] = { look: "l4" }; }), /not the name of a mark/],
    ["a look that is gone", changed((f) => { delete f.looks.l4; }), /look "l4"/],
    ["a look of another kind", changed((f) => { f.start["fill|g1/f:3,0"] = { look: "l2" }; }), /look "l2"/],
    ["a tool that is gone", changed((f) => { f.tools = {}; }), /tool "t1"/],
    ["something that is no colour", changed((f) => { f.looks.l4.paint = "url(#x)"; }), /not a colour/],
    ["a line with one end", changed((f) => { f.start["line|#2"].runs = [["g1/f:0,1"]]; }), /two ends/],
    ["a branch beside its line", changed((f) => { f.start["line|#2"].runs.push(["g1/f:4,4", "g1/f:3,4"]); }), /does not begin on it/],
    ["a colour that begins where the cell has no spoke", changed((f) => { f.start["fill|g2/f:0,0,R"] = { look: "l5", from: 6 }; }), /direction of "fill/],
    ["an empty area", changed((f) => { f.start["area|#1"].cells = []; }), /no cells/],
    ["a number used twice", changed((f) => { f.end["line|#2"] = f.start["line|#2"]; }), /used twice/],
    ["a free text without a place", changed((f) => { delete f.start["text|#5"].at; }), /must be text/],
  ])("%s", (_, file, reason) => {
    expect(() => readDesign(file)).toThrow(reason);
  });
});
