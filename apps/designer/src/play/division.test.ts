import { describe, expect, it } from "vitest";
import { keyOf, type AreaMark, type BorderMark, type Key, type Mark, type Play } from "../document/design";
import { DesignDocument } from "../document/document";
import { newDesign } from "../document/newDesign";
import { readDesign } from "../document/readFile";
import { writeDesign } from "../document/writeFile";
import { halfName, spokeName, type Point } from "../geometry/names";
import { centreOf, middle, outlineOf, sidesOf } from "../geometry/shape";
import { divideRows } from "../help/pathRows";
import { answerSelection } from "../sheet/answerSelection";
import { mistakeCovers } from "../sheet/mistakes";
import { lineOf, samples } from "../testing/kinds";
import { example, withoutRules } from "../testing/pictures";
import { Game } from "./game";
import { extraDivision } from "./division";
import { matches, propose } from "./proposal";

const area = (...cells: string[]): AreaMark => ({ cells, look: { outline: "sides", ink: "auto", width: 0.05 } });
const wall: BorderMark = { look: { ink: "#2f6fbf", dash: "solid", width: 0.1 } };
const a = "g1/f:0,0", b = "g1/f:1,0", c = "g1/f:2,0";
const ab = "g1/e:1,0,W", bc = "g1/e:2,0,W";
const end = new Map<Key, Mark>([["area|#1", area(a)], ["area|#2", area(b)], ["area|#3", area(c)]]);
const play = (doc: DesignDocument) => new Game(doc, propose(doc));
function row(marks = end, start = new Map<Key, Mark>(), play: Play = {}) {
  const design = newDesign({ kind: "square", columns: 3, rows: 1 });
  return new DesignDocument({ ...design, start, end: marks, play });
}
function drag(game: Game, way: Point[], right = false, shift = false) {
  const stroke = game.drag(game.sheet.fields.list[0]!, way[0]!, right, shift)!;
  for (const point of way.slice(1)) stroke.move(point, shift);
  stroke.finish();
}
const border = (x: number): Point[] => [[x, 0], [x, 1]];
const paint = (...xs: number[]): Point[] => xs.map((x) => [x + 0.5, 0.5]);
const extras = (game: Game) => extraDivision(game.sheet.fields, game.proposal.division!, game.marks, game.sheet.walls);

describe("which marks Divide compares", () => {
  it("outlines only the painted part still joined across a border, without pointing to the hidden side", () => {
    const game = play(row());
    drag(game, paint(0, 1, 2));
    expect(extras(game)).toEqual({ borders: [], areas: [[a, b, c]] });
    drag(game, border(1));
    expect(extras(game)).toEqual({ borders: [], areas: [[b, c]] });
    drag(game, border(2));
    expect(extras(game)).toEqual({ borders: [], areas: [] });
    game.check();
    expect(game.result).toBe("match");
  });

  it("outlines the same extra border whether painted, drawn or both, and never an open edge", () => {
    const game = play(row(new Map([["area|#1", area(a, b)], ["area|#2", area(c)]])));
    drag(game, paint(0));
    expect(extras(game)).toEqual({ borders: [], areas: [] });
    drag(game, paint(1));
    const extra = { borders: [halfName(ab, 0), halfName(ab, 1)], areas: [] };
    expect(extras(game)).toEqual(extra);
    drag(game, border(1));
    expect(extras(game)).toEqual(extra);
    drag(game, paint(1), true);
    expect(extras(game)).toEqual(extra);
  });

  it("counts two adjacent areas of one colour separately, even in a mix with untouched cells", () => {
    const game = play(row());
    expect(game.tools).toEqual(["Divide"]);
    expect(game.proposal.division!.count).toBe(3);
    game.pick(2);
    drag(game, paint(0));
    drag(game, paint(1));
    expect(new Set([...game.marks.values()].map((mark) => (mark as AreaMark).look.wash)).size).toBe(2);
    game.check();
    expect(game.result).toBe("different");
    drag(game, border(2));
    const marks = [...game.marks];
    const thin = answerSelection(game);
    game.check();
    expect(game.result).toBe("match");
    expect(answerSelection(game)).not.toEqual(thin);
    expect([...game.marks]).toEqual(marks);
    expect(game.sheet.walls.size).toBe(1);
    drag(game, paint(0, 1));
    game.check();
    expect(game.result).toBe("different");
    game.history("undo");
    game.tellWhenSolved(true);
    expect(game.result).toBe("match");
    game.history("restart");
    expect(game.sheet.walls.size + game.marks.size).toBe(0);
    game.history("undo");
    expect(game.result).toBe("match");
  });

  it("keeps a drawn border under an implied one and will not mark a cross on the seam", () => {
    const game = play(row());
    drag(game, paint(0));
    drag(game, paint(1));
    drag(game, border(1), true);
    expect(game.sheet.crosses.size).toBe(0);
    drag(game, border(1));
    expect(game.sheet.walls.size).toBe(1);
    drag(game, paint(1), true);
    drag(game, border(2));
    game.check();
    expect(game.result).toBe("match");
    drag(game, border(1), true);
    expect(game.sheet.crosses.size).toBe(1);
    expect(game.sheet.walls.size).toBe(1);
    game.check();
    expect(game.result).toBe("different");
  });

  it("uses Empty to clear paint, borders and crosses, leaving other tools alone", () => {
    const game = play(row());
    drag(game, paint(0, 1));
    drag(game, border(2));
    drag(game, border(1), true);
    game.type("0");
    drag(game, paint(1, 0));
    drag(game, border(1));
    drag(game, border(2));
    expect(game.sheet.walls.size + game.marks.size + game.sheet.crosses.size).toBe(0);
    game.type("1");
    drag(game, border(1));
    expect(game.sheet.walls.size).toBe(1);
  });

  it("takes back a cross with the paint that displaced it, mid-stroke and through undo", () => {
    const game = play(row());
    drag(game, paint(0));
    drag(game, [[1.05, 0.5]], true);
    const stroke = game.drag(game.sheet.fields.list[0]!, [2.5, 0.5], false, false)!;
    stroke.move([1.5, 0.5]);
    expect(game.sheet.crosses.size).toBe(0);
    stroke.move([2.5, 0.5]);
    expect(game.sheet.crosses.size).toBe(1);
    stroke.move([1.5, 0.5]);
    stroke.finish();
    expect(game.sheet.crosses.size).toBe(0);
    game.history("undo");
    expect(game.sheet.crosses.size).toBe(1);
    expect(game.marks.size).toBe(1);
  });

  it("counts locked borders by look and leaves the other half of a given side open", () => {
    const start = new Map([[keyOf("border", halfName(ab, 0)), wall]]);
    const game = play(row(end, start));
    expect(game.proposal.division!.given.size).toBe(1);
    drag(game, border(1), true);
    expect(game.sheet.crosses.size).toBe(0);
    drag(game, border(1));
    expect([...game.sheet.walls.keys()]).toEqual([keyOf("border", halfName(ab, 1))]);
    drag(game, border(2));
    game.check();
    expect(game.result).toBe("match");
    const two = new Map([["area|#1", area(a)], ["area|#2", area(b, c)]]);
    start.set(keyOf("border", bc), wall);
    expect(propose(row(two, start)).division!.given.size).toBe(0);
  });

  it("divides with printed walls of the same look, and leaves those with another look alone", () => {
    const start = new Map<Key, Mark>([[keyOf("border", bc), wall], ["border|g1/e:1,0,N", { look: { ...wall.look, ink: "#c8452f" } }]]);
    const { division, questions } = propose(row(new Map([[keyOf("border", ab), wall]]), start, { borders: "divide" }));
    expect(questions).toEqual(new Set(["borders"]));
    expect([division!.count, [...division!.given].sort()]).toEqual([3, [halfName(bc, 0), halfName(bc, 1)]]);
    // Neither of these divides anything on its own.
    const design = newDesign({ kind: "square", columns: 2, rows: 2 });
    const [left, right] = ["g1/e:1,0,W", "g1/e:1,1,W"].map((side) => new Map<Key, Mark>([[keyOf("border", side), wall]]));
    const both = propose(new DesignDocument({ ...design, start: left!, end: right!, play: { borders: "divide" } }));
    expect([both.division!.count, both.pens]).toEqual([2, []]);
  });

  it("counts cuts through cells, ignores the rim and refuses an extra border", () => {
    const marks = new Map<Key, Mark>([["area|#1", area(a, b, c)], ["border|g1/e:0,0,N", wall]]);
    for (const spoke of [0, 4]) marks.set(keyOf("border", spokeName(a, spoke)), wall);
    const game = play(row(marks));
    expect(game.proposal.division!.count).toBe(2);
    drag(game, paint(0, 2));
    expect(extras(game).areas).toEqual([[a, b, c]]);
    drag(game, [[0, 0], [3, 0]]);
    expect(game.sheet.walls.size).toBe(0);
    game.check();
    expect(game.result).toBe("different");
    drag(game, [[0, 0], [1, 1]], false, true);
    expect(extras(game)).toEqual({ borders: [], areas: [] });
    game.check();
    expect(game.result).toBe("match");
    drag(game, border(2));
    game.check();
    expect(game.result).toBe("different");
  });

  it("keeps a distinct Trace beside Divide without letting one satisfy the other", () => {
    const marks = new Map<Key, Mark>([["area|#1", area(a)], ["area|#2", area(b, c)], [keyOf("border", bc), wall]]);
    const game = play(row(marks));
    expect(game.tools).toEqual(["Trace", "Divide"]);
    drag(game, border(2));
    game.use("Divide");
    drag(game, border(1));
    game.check();
    expect(game.result).toBe("match");
    drag(game, border(2));
    game.check();
    expect(game.result).toBe("different");
    expect(game.marks.has(keyOf("border", bc))).toBe(true);
  });

  it("identifies both sides of every open edge but lets a drawn border close it", () => {
    const marks = new Map<Key, Mark>([["area|#1", area(a, b)]]);
    const open = propose(row(marks));
    expect(open.division!.open).toEqual(new Set([b, c]));
    expect(open.ready).toBe(false);
    marks.set(keyOf("border", bc), wall);
    const closed = propose(row(marks));
    expect(closed.division!.count).toBe(2);
    expect(closed.ready).toBe(true);
    marks.set("area|#2", area(b, c));
    expect(propose(row(marks)).ready).toBe(false);
  });

  it("asks about a separating loop once, and saves the answer without changing the original drawing", () => {
    const design = withoutRules("seven-by-seven-loop").toDesign();
    delete design.play;
    const doc = new DesignDocument(design);
    const before = writeDesign(doc.toDesign());
    const plain = propose(doc);
    expect(plain.questions).toEqual(new Set(["borders"]));
    expect(plain.pens[0]!.name).toBe("Trace");
    const draft = doc.begin(null);
    draft.set("play", "settings", { borders: "divide" });
    expect(writeDesign(doc.asOfLastStep())).toBe(before);
    draft.commit();
    const file = writeDesign(doc.toDesign());
    expect(JSON.parse(file).version).toBe(7);
    const reopened = new DesignDocument(readDesign(file));
    expect(reopened.play).toEqual({ borders: "divide" });
    expect(play(reopened).tools).toEqual(["Divide"]);
    expect(propose(reopened).division!.count).toBe(2);
    expect(writeDesign(reopened.toDesign())).toBe(file);
    doc.undo();
    expect(writeDesign(doc.toDesign())).toBe(before);
    expect(propose(example("rectangle-division")).questions.size).toBe(0);
  });

  it("rejects swapped colours for a picture and treats touching fills of one colour as one area for Divide", () => {
    const red = { look: { paint: "#c8452f" } } as const;
    const blue = { look: { paint: "#2f6fbf" } } as const;
    const colour = (swap: boolean) => new Map<Key, Mark>([a, b, c].map((cell) => [keyOf("fill", cell), (cell === c) === swap ? red : blue]));
    const picture = propose(row(colour(false), undefined, { fills: "shade" }));
    expect(picture.questions).toEqual(new Set(["fills"]));
    expect(matches(picture, colour(false))).toBe(true);
    expect(matches(picture, colour(true))).toBe(false);
    const game = play(row(colour(false), undefined, { fills: "divide" }));
    expect(game.tools).toEqual(["Divide"]);
    expect(game.proposal.division!.count).toBe(2);
    drag(game, paint(0, 1));
    drag(game, paint(2));
    game.check();
    expect(game.result).toBe("match");
  });

  it("plays the moves shown in the picture rows", () => {
    const rows = divideRows();
    expect(rows[0]!.walls.size).toBe(2);
    expect(rows[1]!.marks.size).toBe(2);
    expect(rows[1]!.walls.size).toBe(1);
    expect(rows[4]!.crosses.size).toBe(0);
    expect(rows[5]!.walls.size).toBe(3);
  });
});

it.each(samples())("separates inside from side and rewinds both strokes on $name", (sample) => {
  const { field, document } = sample;
  Object.assign(document.fields.get(field.id)!, field);
  const [first, second] = lineOf(sample, 2) as [string, string];
  document.edit((draft) => {
    draft.set("end", "area|#1", area(first));
    draft.set("end", "area|#2", area(...[...field.cells].filter((cell) => cell !== first)));
  }, "end");
  const game = play(document);
  Object.assign(game.sheet.fields.get(field.id)!, field);
  expect(game.proposal.ready).toBe(true);
  const { lattice } = field;
  const side = sidesOf(lattice, first).findIndex((side) => lattice.beside(side).includes(second));
  const outline = outlineOf(lattice, first);
  const p = outline[side]!, q = outline[(side + 1) % outline.length]!;
  expect(game.divider.at(field, middle(p, q), false)).toBe("Border");
  const a = centreOf(lattice, first), b = centreOf(lattice, second);
  expect(game.divider.at(field, a, false)).toBe("Paint");
  const line = game.drag(field, p, false, false)!;
  line.move(q);
  expect(game.sheet.walls.size).toBe(1);
  line.move(p);
  expect(game.sheet.walls.size).toBe(0);
  line.finish();
  const stroke = game.drag(field, a, false, false)!;
  stroke.move(b);
  expect([...game.marks.values()]).toMatchObject([{ cells: expect.arrayContaining([first, second]) }]);
  stroke.move(a);
  expect([...game.marks.values()]).toMatchObject([{ cells: [first] }]);
  stroke.finish(true);
  expect(game.marks.size).toBe(0);
  game.guides.helpers.mistakes = true;
  const across = game.drag(field, a, false, false)!;
  across.move(b);
  across.finish();
  const outlines = mistakeCovers(game);
  expect(outlines).toHaveLength(1);
  expect(outlines[0]!.body.filled[0]).toMatch(/^M/);
  expect(outlines[0]!.body.filled[0]).not.toMatch(/NaN|Infinity/);
  const separate = game.drag(field, p, false, false)!;
  separate.move(q);
  separate.finish();
  expect(extras(game)).toEqual({ borders: [], areas: [] });
});
