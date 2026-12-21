import { describe, expect, it } from "vitest";
import { keyOf, type BorderMark, type Key, type LineLook, type LineMark, type Mark } from "../document/design";
import { DesignDocument } from "../document/document";
import { stretchName, stretchesOf } from "../document/lines";
import { newDesign } from "../document/newDesign";
import { halfName, spokeName, type Point } from "../geometry/names";
import { centreOf, middle, outlineOf, pointOf, sidesOf } from "../geometry/shape";
import { pathRows } from "../help/pathRows";
import { lineOf, samples } from "../testing/kinds";
import { example } from "../testing/pictures";
import { Game } from "./game";
import { pathList } from "./paths";
import { matches, propose } from "./proposal";

const border: BorderMark = { look: { ink: "#2f6fbf", dash: "solid", width: 0.1 } };
const ink: LineLook = { ink: "#2f6fbf", dash: "solid", width: 0.1, ends: ["none", "none"] };
const a = "g1/f:0,0", b = "g1/f:1,0", c = "g1/f:2,0", d = "g1/f:3,0";
const side = "g1/e:1,0,W";
const line = (run: string[], look = ink): LineMark => ({ look, runs: [run] });
const lines = (...marks: LineMark[]) => new Map(marks.map((mark, i) => ["line|#" + (i + 1), mark]));
const play = (document: DesignDocument) => new Game(document, propose(document));
function puzzle(end: Map<Key, Mark>, start = new Map<Key, Mark>()) {
  const design = newDesign({ kind: "square", columns: 4, rows: 4 });
  return play(new DesignDocument({ ...design, start, end }));
}
const drag = (game: Game, way: Point[], right = false, shift = false) => {
  const action = game.drag(game.sheet.fields.list[0]!, way[0]!, right, shift)!;
  for (const point of way.slice(1)) action.move(point);
  action.finish();
};
const along = (game: Game, ...cells: string[]) =>
  drag(game, cells.map((cell) => pointOf(game.sheet.fields.list[0]!.lattice, cell)));

describe("Trace", () => {
  it.each(["edge-loop", "seven-by-seven-loop"])("accepts %s backwards, split up and in another look, with every side required", (name) => {
    const doc = example(name);
    const game = play(doc);
    expect(game.tools).toEqual(["Trace"]);
    const field = game.sheet.fields.list[0]!;
    expect(matches(game.proposal, doc.marks("end"))).toBe(true);
    for (const key of [...doc.marks("end").keys()].reverse()) {
      const corners = field.lattice.ends(key.slice("border|".length));
      along(game, ...corners.toReversed());
    }
    game.check();
    expect(game.result).toBe("match");
    const changed = new Map(game.marks);
    const first = changed.keys().next().value!;
    changed.set(first, { look: { ...border.look, ink: "#cc3300" } });
    expect(matches(game.proposal, changed)).toBe(true);
    expect(pathList(changed, { anySide: false })).not.toEqual(pathList(game.marks, { anySide: false }));
    changed.delete(first);
    expect(matches(game.proposal, changed)).toBe(false);
    expect(game.proposal.extraPaths(changed)).toEqual([]);
    game.history("undo");
    game.check();
    expect(game.result).toBe("different");
  });

  it("counts an extra side, including on the rim, but ignores crosses", () => {
    const game = puzzle(new Map([[keyOf("border", side), border]]));
    drag(game, [[1, 0], [1, 1]]);
    drag(game, [[0.5, 0]], true);
    expect(game.sheet.crosses.size).toBe(1);
    expect(matches(game.proposal, game.marks)).toBe(true);
    drag(game, [[0, 0], [1, 0]]);
    expect(game.sheet.crosses.size).toBe(0);
    expect(matches(game.proposal, game.marks)).toBe(false);
    game.history("undo");
    expect(game.sheet.crosses.size).toBe(1);
    expect(matches(game.proposal, game.marks)).toBe(true);
  });

  it("accepts cuts, keeps a printed half and checks the other half", () => {
    const game = puzzle(new Map([keyOf("border", side), keyOf("border", spokeName(a, 0))].map((key) => [key, border])),
      new Map([[keyOf("border", halfName(side, 0)), border]]));
    drag(game, [[1, 0], [1, 1]]);
    expect([...game.marks.keys()]).toEqual([keyOf("border", halfName(side, 1))]);
    drag(game, [[0, 0], [0.5, 0.5]], false, true);
    expect(matches(game.proposal, game.marks)).toBe(true);
    drag(game, [[0, 0], [0.5, 0.5]], true, true);
    expect(game.sheet.crosses.size).toBe(1);
    expect(matches(game.proposal, game.marks)).toBe(false);
    game.history("undo");
    drag(game, [[1, 0.5]], true);
    expect(game.sheet.crosses.size).toBe(0);
    expect(matches(game.proposal, game.marks)).toBe(true);
  });

  it("uses the first side for the whole right drag, with no click when backing up", () => {
    const game = puzzle(new Map([[keyOf("border", side), border]]));
    drag(game, [[0.5, 0], [2, 0], [0.5, 0]], true);
    expect(game.sheet.crosses.size).toBe(0);
    drag(game, [[0, 0], [3, 0]], true);
    expect(game.sheet.crosses.size).toBe(3);
    drag(game, [[0, 0], [4, 0]], true);
    expect(game.sheet.crosses.size).toBe(0);
    game.history("undo");
    game.type("0");
    drag(game, [[0, 0], [4, 0]]);
    expect(game.sheet.crosses.size).toBe(0);
    expect(game.marks.size).toBe(0);
  });
});

describe("Connect", () => {
  it("accepts the pearl loop as drawn or from another cell in reverse and in two strokes, but no spur or early turn", () => {
    const doc = example("pearl-loop");
    const game = play(doc);
    expect(game.tools).toEqual(["Connect"]);
    expect(matches(game.proposal, doc.marks("end"))).toBe(true);
    const mark = [...doc.marks("end").values()][0] as LineMark;
    const run = mark.runs[0]!.slice(0, -1).reverse();
    along(game, ...run.slice(0, 9));
    along(game, run[0]!, ...run.slice(8).reverse());
    game.check();
    expect(game.result).toBe("match");
    along(game, "g1/f:4,1", "g1/f:5,1");
    expect(matches(game.proposal, game.marks)).toBe(false);
    const extra = game.proposal.extraPaths(game.marks);
    expect(extra).toMatchObject([{ run: expect.arrayContaining(["g1/f:4,1", "g1/f:5,1"]) }]);
    game.history("undo");
    expect(matches(game.proposal, game.marks)).toBe(true);
    const wrong = [...run, run[0]!];
    wrong[wrong.indexOf("g1/f:4,1")] = "g1/f:3,2";
    expect(matches(game.proposal, lines(line(wrong, mark.look)))).toBe(false);
  });

  it("keeps the shared letters of the cut-out search in separate highlights, in either direction", () => {
    const doc = example("cut-out-word-search");
    const game = play(doc);
    const words = [...doc.marks("end").values()] as LineMark[];
    expect(matches(game.proposal, doc.marks("end"))).toBe(true);
    for (const word of words) along(game, ...word.runs[0]!.toReversed());
    expect(game.marks.size).toBe(3);
    expect(matches(game.proposal, game.marks)).toBe(true);
    along(game, ...words[0]!.runs[0]!);
    expect(game.marks.size).toBe(2);
    expect(matches(game.proposal, game.marks)).toBe(false);
    // Join the first word to a piece of the last. All the same stretches remain.
    const last = words[2]!.runs[0]!;
    const combined = lines(line([...words[0]!.runs[0]!, last.at(-1)!], words[0]!.look), words[1]!, line(last.slice(0, -1), words[2]!.look));
    expect(pathList(combined, { separate: false })).toEqual(pathList(doc.marks("end"), { separate: false }));
    expect(matches(game.proposal, combined)).toBe(false);
    expect(game.proposal.extraPaths(combined)).toMatchObject([{ run: combined.get("line|#1")!.runs[0] }]);
    expect(game.proposal.extraPaths(lines(line(last.slice(1).reverse(), words[2]!.look)))).toEqual([]);
    const apart = { ...ink, apart: true as const };
    const two = puzzle(lines(line([a, b], apart), line([b, c], apart)));
    along(two, a, b, c);
    expect(matches(two.proposal, two.marks)).toBe(false);
    expect(two.proposal.extraPaths(two.marks)).toMatchObject([{ run: [a, b, c] }]);
  });

  it("uses the same direction and look for part of a word as for the whole word", () => {
    const design = newDesign({ kind: "square", columns: 4, rows: 1 });
    const look: LineLook = { ...ink, apart: true, ends: ["arrow", "none"] };
    design.end = lines(line([a, b, c, d], look));
    design.play = { answers: { Connect: { directed: true } } };
    const proposal = propose(new DesignDocument(design));
    expect(proposal.extraPaths(lines(line([b, c], look)))).toEqual([]);
    expect(proposal.extraPaths(lines(line([c, b], look)))).toHaveLength(1);
    expect(proposal.extraPaths(lines(line([c, b], { ...look, ends: ["none", "arrow"] })))).toEqual([]);
    expect(proposal.extraPaths(lines(line([b, c], { ...look, ink: "auto" })))).toHaveLength(1);
  });

  it("recognises a stretch across the starting point of a separate closed line", () => {
    const look = { ...ink, apart: true as const };
    const bottom = "g1/f:0,1";
    const game = puzzle(lines(line([a, b, "g1/f:1,1", bottom, a], look)));
    expect(game.proposal.ready).toBe(true);
    expect(game.proposal.extraPaths(lines(line([bottom, a, b], look)))).toEqual([]);
    expect(game.proposal.extraPaths(lines(line([b, a, bottom], look)))).toEqual([]);
    expect(game.proposal.extraPaths(lines(line([a, b, c], look)))).toMatchObject([{ run: [a, b, c] }]);
  });

  it("compares looks and can count direction from an arrow or bulb, never from a plain end", () => {
    const drawn = lines(line([a, b, c]));
    const other = lines(line([c, b, a], { ...ink, ink: "#773300" }));
    expect(pathList(drawn)).not.toEqual(pathList(other));
    expect(pathList(drawn, { anyLine: true, directed: true })).toEqual(pathList(other, { anyLine: true, directed: true }));
    for (const end of ["arrow", "bulb"] as const) {
      const withEnd = lines(line([a, b], { ...ink, ends: [end, "none"] }));
      const reversed = lines(line([b, a], { ...ink, ends: ["none", end] }));
      const opposite = lines(line([b, a], { ...ink, ends: [end, "none"] }));
      expect(pathList(withEnd, { directed: true })).toEqual(pathList(reversed, { directed: true }));
      expect(pathList(withEnd, { directed: true })).not.toEqual(pathList(opposite, { directed: true }));
    }
  });

  it("leaves unplayable lines and off-grid borders for the author to fix", () => {
    const end = new Map<Key, Mark>(lines(line([a, c]), line([a, "g1/v:0,0"]), line([a, b, a], { ...ink, apart: true })));
    end.set("border|g1/e:8,0,W", border);
    const game = puzzle(end);
    expect(game.tools).toEqual([]);
    expect([...game.proposal.missing.values()].flat().sort()).toEqual([...end.keys()].sort());
    expect(game.proposal.ready).toBe(false);
  });

  it("allows a drag over a printed stretch but cannot erase or cross it", () => {
    const game = puzzle(lines(line([a, b, c, d])), lines(line([b, c])));
    along(game, a, b, c, d);
    expect(matches(game.proposal, game.marks)).toBe(true);
    drag(game, [[2, 0.5]], true);
    expect(game.sheet.crosses.size).toBe(0);
    drag(game, [[0.5, 0.5], [3.5, 0.5]], true);
    expect(game.sheet.crosses.size).toBe(2);
    expect(game.marks.size).toBe(0);
    game.history("undo");
    expect(matches(game.proposal, game.marks)).toBe(true);
  });

  it("lets a highlight overlap a printed word without overwriting or crossing it", () => {
    const word = { ...ink, apart: true as const };
    const other = { ...word, ink: "#cc3300" as const };
    const game = puzzle(lines(line([b, c, d], word), line([a, b], other)), lines(line([a, b, c], word)));
    const pen = game.pen!;
    game.pick(pen.choices.indexOf(other) + 1);
    along(game, c, b, a);
    drag(game, [[1, 0.5]], true);
    expect(game.sheet.crosses.size).toBe(0);
    expect(game.marks.size).toBe(0);
    along(game, a, b);
    game.pick(pen.choices.indexOf(word) + 1);
    along(game, d, c, b);
    expect(matches(game.proposal, game.marks)).toBe(true);
  });

  it("reports conflicting looks on one stretch and leaves scenery unlocked", () => {
    const red = { ...ink, ink: "#cc3300" as const };
    const game = puzzle(lines(line([a, b, c]), line([c, d], red)), lines(line([a, b], red)));
    expect([...game.proposal.missing.values()].flat()).toEqual(["line|#1"]);
    const scene = puzzle(lines(line([a, b, c])), lines(line([a, b], red)));
    along(scene, a, b, c);
    expect(matches(scene.proposal, scene.marks)).toBe(true);
  });

  it("takes a right click within reach of only one pair, clears it and splits a drawn line", () => {
    const game = puzzle(lines(line([a, b, c, d])));
    along(game, a, b, c, d);
    for (const point of [[1, 1], [1.01, 0.95], [1.21, 0.5], [0, 0.5]] as Point[]) drag(game, [point], true);
    expect(game.sheet.crosses.size).toBe(0);
    drag(game, [[2.19, 0.5]], true);
    expect([...game.sheet.crosses.keys()]).toEqual(["Connect|" + stretchName(b, c)]);
    expect(game.marks.size).toBe(2);
    expect(matches(game.proposal, game.marks)).toBe(false);
    drag(game, [[2, 0.5]], true);
    expect(game.sheet.crosses.size).toBe(0);
    along(game, c, b);
    expect(matches(game.proposal, game.marks)).toBe(true);
  });
});

it.each(samples())("traces, joins, crosses and rewinds on $name", (sample) => {
  const { document, field } = sample;
  // The stacked test lattice comes as a field because the file has no such grid kind.
  Object.assign(document.fields.get(field.id)!, field);
  const { lattice } = field;
  const [a, b] = lineOf(sample, 2) as [string, string];
  const [p, q] = outlineOf(lattice, a) as [Point, Point, ...Point[]];
  const side = sidesOf(lattice, a)[0]!;
  document.edit((draft) => {
    draft.set("end", keyOf("border", side), border);
    draft.set("end", "line|#1", line([a, b]));
  }, "end");
  const game = play(document);
  expect(game.tools).toEqual(["Trace", "Connect"]);
  for (const [tool, from, to] of [["Trace", p, q], ["Connect", centreOf(lattice, a), centreOf(lattice, b)]] as const) {
    game.use(tool);
    const go = (right: boolean) => game.drag(field, from, right, false)!;
    const before = game.marks.size;
    go(false).finish();
    expect(game.marks.size).toBe(before);
    const right = go(true);
    right.move(to);
    right.finish();
    expect(game.sheet.crosses.size).toBe(1);
    const stroke = go(false);
    stroke.move(middle(from, to));
    stroke.move(to);
    expect(game.sheet.crosses.size).toBe(0);
    stroke.move(from);
    expect(game.sheet.crosses.size).toBe(1);
    stroke.move(to);
    stroke.finish(true);
    expect(game.sheet.crosses.size).toBe(1);
    const draw = go(false);
    draw.move(to);
    draw.finish();
    expect(game.sheet.crosses.size).toBe(0);
    const erase = go(false);
    erase.move(to);
    erase.finish();
    expect(game.marks.size).toBe(before);
    game.history("undo");
  }
  expect(matches(game.proposal, game.marks)).toBe(true);
});

it.each(["edge-loop", "pearl-loop", "cut-out-word-search"])("draws the help rows for %s with the tool", (file) => {
  const game = play(example(file));
  const rows = pathRows(game.pen!, 1);
  const trace = file === "edge-loop";
  expect(rows[0]!.marks.size).toBe(trace ? 2 : 1);
  expect(pathList(rows[0]!.marks)).toEqual(pathList(rows[1]!.marks));
  expect(rows[2]!.marks.size).toBe(1);
  expect(rows[3]!.crosses.size).toBe(2);
  expect(rows[4]!.crosses.size).toBe(1);
  if (trace) expect(rows[5]!.marks.size).toBe(3);
  else expect(stretchesOf([...rows[0]!.marks.values()][0] as LineMark).size).toBe(2);
});
