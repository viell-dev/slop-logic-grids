import { describe, expect, it } from "vitest";
import { keyOf, type FillMark, type Ink, type Key, type Mark, type Paint, type SymbolMark, type TextMark } from "../document/design";
import { DesignDocument } from "../document/document";
import { newDesign } from "../document/newDesign";
import { writeDesign } from "../document/writeFile";
import { partName, spokeName, spotName, type Point } from "../geometry/names";
import { pointOf, sidesOf } from "../geometry/shape";
import { brushRows } from "../help/answerRows";
import { centres, lineOf, samples } from "../testing/kinds";
import { example } from "../testing/pictures";
import { choiceKey, drawingList } from "./brushes";
import { Game } from "./game";
import { matches, propose } from "./proposal";

const red = "#c8452f";
const blue = "#2f6fbf";
const fill = (paint: Paint, from = 0): FillMark => ({ look: { paint }, from });
const split = (from: number) => fill({ split: [blue, red] }, from);
const symbol = (shape: string, turn = 0, ink: Ink = "auto"): SymbolMark => ({ look: { shape, ink, size: 0.6 }, turn });
const dot = symbol("dot");
const arrow = symbol("arrow");
const a = "g1/f:0,0";
const b = "g1/f:1,0";
const c = "g1/f:2,0";
const f = (cell: string) => keyOf("fill", cell);
const s = (place: string) => keyOf("symbol", place);
type Marks = [Key, Mark][];
function puzzle(end: Marks, start: Marks = [], size = 4) {
  const design = newDesign({ kind: "square", columns: size, rows: size });
  design.start = new Map(start);
  design.end = new Map(end);
  return new DesignDocument(design);
}
const play = (document: DesignDocument) => new Game(document, propose(document));
const hit = (game: Game, place: string, right = false, shift = false) => {
  const field = game.sheet.fields.of(place)!;
  game.drag(field, pointOf(field.lattice, place), right, shift)?.finish();
};
const side = sidesOf(puzzle([]).fields.list[0]!.lattice, a)[1]!;

describe("comparing paintings and sets of symbols, in both directions", () => {
  const halves = (left: Ink, right: Ink): Marks =>
    [[f(partName(a, 0, 3)), fill(left)], [f(partName(a, 4, 7)), fill(right)]];
  const cases: [string, Marks, Marks, boolean][] = [
    ["one colour in two halves", [[f(a), fill(red)]], halves(red, red), true],
    ["a tile and separate halves", [[f(a), split(0)]], halves(blue, red), true],
    ["the halves swapped", [[f(a), split(0)]], [[f(a), split(4)]], false],
    ["the other diagonal", [[f(a), split(0)]], [[f(a), split(2)]], false],
    ["white and no paint", [[f(a), fill("#ffffff")]], [], false],
    ["order on a side", [[s(side), dot], [s(side) + "~1", arrow]], [[s(side), arrow], [s(side) + "~2", dot]], true],
    ["a missing dot", [[s(side), dot], [s(side) + "~1", arrow]], [[s(side), arrow]], false],
    ["an arrow turned", [[s(a), arrow]], [[s(a), symbol("arrow", 180)]], false],
  ];
  it.each(cases)("%s", (_, left, right, same) => {
    const list = (entries: Marks) => drawingList(puzzle([]).fields, new Map(entries), new Set());
    for (const [one, other] of [[left, right], [right, left]] as const) {
      if (same) expect(list(one)).toEqual(list(other));
      else expect(list(one)).not.toEqual(list(other));
      if (one.length) {
        const proposal = propose(puzzle(one));
        expect(proposal.ready).toBe(true);
        expect(matches(proposal, new Map(other))).toBe(same);
        const wanted = list(one);
        const extra = other.filter((entry) => [...list([entry])].some((item) => !wanted.has(item)));
        expect(proposal.extraDrawings(new Map(other))).toEqual(new Set(extra.map(([key]) => key)));
      }
    }
  });

  it.each(["one-star-per-region", "three-axis-with-zero", "split-colour-picture"])("%s has a match, another drawing and a near miss", (name) => {
    const document = example(name);
    const proposal = propose(document);
    const marks = new Map(document.marks("end"));
    expect(proposal.missing).toEqual(new Map());
    expect(matches(proposal, marks)).toBe(true);
    expect(proposal.extraDrawings(marks).size).toBe(0);
    const [key, mark] = marks.entries().next().value!;
    if (name === "one-star-per-region") {
      marks.delete(key);
      marks.set(key + "~1", { ...mark, z: 2 });
      expect(matches(proposal, marks)).toBe(true);
      marks.delete(key + "~1");
      marks.set(s(a), mark); // Same region. Only the star at its new place is extra.
      expect([...proposal.extraDrawings(marks)]).toEqual([s(a)]);
    } else {
      const field = document.fields.list[0]!;
      const cell = key.slice(5);
      const half = field.lattice.corners(cell).length;
      marks.delete(key);
      marks.set(f(partName(cell, 0, half - 1)), mark);
      marks.set(f(partName(cell, half, 2 * half - 1)), mark);
      expect(matches(proposal, marks)).toBe(true);
      expect(proposal.extraDrawings(marks).size).toBe(0);
      if (name === "three-axis-with-zero") {
        const whole = new Map(document.marks("end"));
        whole.set(key, fill("#22335c"));
        expect(matches(proposal, whole)).toBe(false);
        expect([...proposal.extraDrawings(whole)]).toEqual([key]);
      }
      const extra = name === "split-colour-picture" ? f(a) : f(partName(cell, 0, half - 1));
      marks.set(extra, fill(name === "split-colour-picture" ? red : "#ffffff"));
      expect([...proposal.extraDrawings(marks)]).toEqual([extra]);
    }
    expect(matches(proposal, marks)).toBe(false);
  });

  it("outlines one turned two-colour tile once, regardless of how many slices are wrong", () => {
    const document = example("split-colour-picture");
    const marks = new Map(document.marks("end"));
    const key = f("g1/f:1,2");
    const tile = marks.get(key) as FillMark;
    marks.set(key, { ...tile, from: (tile.from! + 4) % 8 });
    const proposal = propose(document);
    expect(matches(proposal, marks)).toBe(false);
    expect([...proposal.extraDrawings(marks)]).toEqual([key]);
  });
});

describe("what the tools offer", () => {
  it("uses the palette, own colours, then tiles, never the order or positions in End", () => {
    const file = example("split-colour-picture").toDesign();
    file.end.set(f(a), fill(blue));
    file.end.set(f(b), fill(red));
    for (const order of [file.end, new Map([...file.end].reverse())]) {
      const game = play(new DesignDocument({ ...file, end: order }));
      expect(game.brush!.choices.map(choiceKey)).toEqual([
        red + " 0", blue + " 0", "#e07a1f 0", "#7a3e8f 0", "#7a3e8f/#e07a1f 135", "#7a3e8f/#e07a1f 225",
      ]);
      expect(game.brush!.grids).toEqual(["g1"]);
      expect(game.brush!.given.size).toBe(0);
    }
  });

  it("offers 35 keys and keeps additional choices available in the panel", () => {
    const field = puzzle([], [], 7).fields.list[0]!;
    const game = play(puzzle([...field.cells].map((cell, i) => [f(cell), fill(`#1234${(i + 16).toString(16)}`)]), [], 7));
    for (const [key, number] of [["9", 9], ["a", 10], ["Z", 35], ["0", 0]] as const) {
      game.type(key);
      expect(game.choice).toBe(number);
    }
    game.pick(49);
    hit(game, a);
    expect(game.marks.get(f(a))!.look).toEqual({ paint: "#123440" });
  });

  it("locks an offered fill anywhere, leaves other paints open and reports a clash with a given", () => {
    const game = play(puzzle([[f(a), fill(red)]], [[f(b), fill(red)], [f(c), fill("#888888")]]));
    hit(game, b, true);
    hit(game, b);
    expect(game.sheet.crossed.has(f(b))).toBe(true);
    expect(game.marks.has(f(b))).toBe(false);
    game.history("undo");
    expect(game.sheet.crossed.size).toBe(0);
    expect(game.sheet.canUndo).toBe(false);
    hit(game, c);
    expect(game.marks.has(f(c))).toBe(true);
    hit(game, c);
    hit(game, a);
    game.check();
    expect(game.result).toBe("match");
    const conflict = propose(puzzle([[f(a), fill(red)], [f(b), fill(blue)]], [[f(b), fill(red)]]));
    expect([...conflict.missing.values()].flat()).toEqual([f(b)]);
    expect(conflict.ready).toBe(false);
  });

  it("counts a clue background that fills its place as given and keeps it in the answer", () => {
    const clue: TextMark = { text: "3", look: { ink: "auto", size: 0.5, face: "sans", weight: 400, backing: "place", backingPaint: red } };
    const game = play(puzzle([[f(a), fill(red)]], [[keyOf("text", b), clue]]));
    hit(game, b, true);
    expect(game.sheet.crosses.size).toBe(0);
    hit(game, a);
    game.check();
    expect(game.result).toBe("match");
  });

  it("leaves a whole look out together and refuses unreachable or competing answers", () => {
    const game = play(puzzle([[s(a), dot], [s(b), dot]], [[f("g1/f:0,1"), fill(red)], [f("g1/f:1,1"), fill(red)]], 2));
    expect(game.brush!.skip.size).toBe(2);
    hit(game, "g1/f:1,1");
    expect(game.marks.size).toBe(0);
    const blocked = propose(puzzle([[s(a), dot], [s(a) + "~1", arrow], [f("g1/f:4,0"), fill(red)]]));
    expect([...blocked.missing.values()].flat().sort()).toEqual([f("g1/f:4,0"), s(a) + "~1"]);
  });

  it("takes a tile before a coloured character and a turned symbol beside the grid without drawing", () => {
    const clue: TextMark = { text: "3", look: { ink: blue, size: 0.5, face: "sans", weight: 400, backing: "place", backingPaint: red } };
    const game = play(puzzle([[f(a), fill(red)], [f(b), fill(blue)], [s(a), arrow], [s(b), symbol("arrow", 180)]], [
      [keyOf("text", "g1/f:0,-1"), clue],
      [keyOf("text", "g1/f:1,-1"), { ...clue, look: { ...clue.look, backingPaint: "#ffffff" } }],
      [s("g1/f:2,-1"), symbol("arrow", 180)],
    ]));
    hit(game, "g1/f:1,-1");
    expect(game.choice).toBe(2);
    hit(game, "g1/f:0,-1");
    expect(game.choice).toBe(1);
    game.use("Place");
    hit(game, "g1/f:2,-1");
    expect(game.choice).toBe(2);
    expect(game.sheet.canUndo).toBe(false);
    hit(game, c);
    expect(game.marks.get(s(c))).toEqual(symbol("arrow", 180));
  });
});

describe("drawing answers", () => {
  it("allows another sort beside a given, and no cross beside it", () => {
    const other = sidesOf(puzzle([]).fields.list[0]!.lattice, b)[1]!;
    const game = play(puzzle([[s(side), arrow], [s(other), dot], [s(other) + "~1", arrow]], [[s(side), dot]]));
    game.pick(2);
    hit(game, side);
    hit(game, side, true);
    hit(game, other);
    game.pick(1);
    hit(game, other);
    game.check();
    expect(game.result).toBe("match");
    expect(game.sheet.crosses.size).toBe(0);
    hit(game, other, true);
    expect(game.sheet.at("end", "symbol", other)).toHaveLength(0);
    expect(game.sheet.crosses.size).toBe(1);
    game.history("undo");
    game.check();
    expect(game.result).toBe("match");
  });

  it("keeps Empty, crosses and keys local to one answer tool and counts both tools", () => {
    const game = play(puzzle([[s(a), dot], [f(a), fill(blue)]]));
    hit(game, a);
    game.use("Place");
    hit(game, a);
    game.check();
    expect(game.result).toBe("match");
    hit(game, b, true);
    game.use("Shade");
    hit(game, b, true);
    game.check();
    expect(game.result).toBe("match");
    game.type("0");
    hit(game, b);
    expect(game.sheet.crosses.size).toBe(1);
    hit(game, a);
    expect([...game.marks.keys()]).toEqual([s(a)]);
    game.check();
    expect(game.result).toBe("different");
    game.history("restart");
    expect(game.sheet.crosses.size).toBe(0);
    game.history("undo");
    expect(game.sheet.crosses.size).toBe(1);
    expect(game.marks.has(s(a))).toBe(true);
  });

  it("takes corners, spots and printed pieces wherever they occur", () => {
    const { lattice } = puzzle([]).fields.list[0]!;
    const corner = lattice.corners(b)[0]!;
    const piece = partName(a, 0, 3);
    const border = { look: { ink: "auto", width: 0.05, dash: "solid" } } as const;
    const game = play(puzzle([[s(corner), dot], [s(spotName(b, 1)), dot], [f(piece), fill(red)]], [
      [keyOf("border", spokeName(a, 0)), border], [keyOf("border", spokeName(a, 4)), border],
    ]));
    hit(game, piece);
    game.use("Place");
    hit(game, corner);
    hit(game, spotName(b, 1), false, true);
    game.check();
    expect(game.result).toBe("match");
  });

  it("keeps paint on the way back and restores a tile and a cross with Undo", () => {
    const doc = puzzle([[f(a), fill("#bb22cc")], [f(c), split(2)]], [], 15);
    const game = play(doc);
    const field = game.sheet.fields.list[0]!;
    const before = writeDesign(doc.toDesign());
    const row = (y: number): Point[] => [[0.5, y + 0.5], [14.5, y + 0.5]];
    const drag = ([from, ...rest]: Point[], right: boolean) => {
      const stroke = game.drag(field, from!, right, false)!;
      for (const to of rest) stroke.move(to);
      stroke.finish();
    };
    for (let y = 0; y < 15; y++) drag(row(y), true);
    expect(game.sheet.crosses.size).toBe(225);
    game.type("2");
    hit(game, c);
    game.type("1");
    drag([[0.5, 0.5], [2.5, 0.5], [0.5, 0.5]], false);
    game.check();
    expect(game.result).toBe("different");
    expect(game.sheet.crosses.size).toBe(222);
    expect([...game.marks.values()].map((mark) => mark.look)).toEqual(Array(3).fill({ paint: "#bb22cc" }));
    drag([[0.5, 0.5], [2.5, 0.5], [0.5, 0.5]], false);
    expect(game.marks.size).toBe(0);
    game.history("undo");
    expect(game.marks.size).toBe(3);
    game.history("undo");
    expect(game.sheet.crosses.size).toBe(224);
    expect([...game.marks.keys()]).toEqual([f(c)]);
    hit(game, a);
    game.check();
    expect(game.result).toBe("match");
    expect(game.sheet.crosses.size).toBe(223);
    drag([[2.5, 0.5], [0.5, 0.5], [2.5, 0.5]], true);
    expect([...game.marks.keys()]).toEqual([f(a)]);
    game.history("undo");
    game.check();
    expect(game.result).toBe("match");
    expect(writeDesign(doc.toDesign())).toBe(before);
  });

  it.each(["split-colour-picture", "one-star-per-region"])("carries out the picture rows for %s", (file) => {
    const withClues = file === "split-colour-picture";
    const rows = brushRows(play(example(file)).brush!, withClues);
    expect(rows.map((row) => row.marks.size)).toEqual(withClues ? [2, 0, 0, 1, 2, 1, 0, 0] : [2, 0, 0, 1]);
    if (withClues) {
      const pictures = rows.at(-1)!.pictures;
      expect(pictures.map(({ shapes }) => shapes.some((shape) => "data-finished" in shape.attributes))).toEqual([false, true, false]);
    }
    expect(rows[2]!.crosses.size).toBe(0);
    expect(rows[3]!.crosses.size).toBe(1);
  });
});

it.each(samples())("keeps paint, takes back symbols and cancels crosses on $name", (sample) => {
  const { field, document } = sample;
  const line = lineOf(sample, 3);
  if (!field.cells.has(line[2]!)) line.unshift(field.lattice.step(sample.start, sample.axis, -1)!.cell);
  const points = centres(sample, line.slice(0, 3));
  for (const mark of [fill(red), dot]) {
    const proposal = propose(puzzle([["paint" in mark.look ? f(a) : s(a), mark]]));
    proposal.brushes[0]!.grids = [field.id];
    const game = new Game(document, proposal);
    const stroke = game.drag(field, points[0]!, false, false)!;
    stroke.move(points[1]!);
    stroke.move(points[2]!);
    const across = new Map(game.marks);
    expect(across.size).toBeGreaterThan(1);
    stroke.move(points[1]!);
    stroke.move(points[0]!);
    stroke.finish();
    if ("paint" in mark.look) expect(game.marks).toEqual(across);
    else expect(game.marks.size).toBe(1);
    const before = new Map(game.marks);
    const cross = game.drag(field, points[0]!, true, false)!;
    cross.move(points[1]!);
    expect(game.sheet.crosses.size).toBeGreaterThan(1);
    cross.finish(true);
    expect(game.marks).toEqual(before);
    expect(game.sheet.crosses.size).toBe(0);
    game.history("undo");
    expect(game.marks.size).toBe(0);
  }
});
