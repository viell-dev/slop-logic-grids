import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import type { AreaMark, Key, Mark, TextMark } from "../document/design";
import { writeDesign } from "../document/writeFile";
import { halfName } from "../geometry/names";
import { mistakeCovers } from "../sheet/mistakes";
import { example } from "../testing/pictures";
import { WALL } from "./divide";
import { extraDivision } from "./division";
import { Game } from "./game";
import { extraMarks, matches, needsReading, propose } from "./proposal";

// The ten play puzzles, then the extra files for the trials. A solver cannot settle an author's choices.
it.each([
  "binary-strip", "four-elements", "split-colour-picture", "edge-loop", "pearl-loop",
  "one-star-per-region", "rectangle-division", "cut-out-word-search", "three-axis-with-zero", "shaded-latin-board",
  "nine-boxes-play", "up-and-away", "seven-by-seven-loop", "fireflies",
])("%s is ready to open under Play and accepts its own End", (name) => {
  const document = example(name);
  const proposal = propose(document);
  expect(proposal.ready).toBe(true);
  expect(needsReading(proposal)).toBe(false);
  expect(matches(proposal, document.marks("end"))).toBe(true);
  expect(writeDesign(document.toDesign())).toBe(readFileSync(new URL(`../../examples/${name}.json`, import.meta.url), "utf8"));
});

it("a pencilled zero on Binary strip does not finish it or count as a mistake", () => {
  const doc = example("binary-strip");
  const game = new Game(doc, propose(doc));
  game.guides.helpers.mistakes = true;
  let pencilled = false;
  for (let i = 0; i < game.proposal.total; i++) {
    game.nextEmpty();
    const digit = game.proposal.answer.get(game.cursor!)!;
    if (!pencilled && digit === "0") {
      game.type("0", "Corner");
      pencilled = true;
    } else game.type(digit);
  }
  expect(game.sheet.notes.size).toBe(1);
  game.check();
  expect(game.result).toBe("different");
  expect(mistakeCovers(game)).toEqual([]);
  game.nextEmpty();
  expect(game.sheet.notes.has(game.cursor!)).toBe(true);
  game.type("0");
  game.check();
  expect(game.result).toBe("match");
});

it("compares the digit and the shading in the same Latin cell independently", () => {
  const doc = example("shaded-latin-board");
  const proposal = propose(doc);
  const answer = new Map(doc.marks("end"));
  const key = "text|g1/f:0,1", fill = "fill|g1/f:0,1";
  const digit = answer.get(key) as TextMark;
  answer.set(key, { ...digit, look: { ...digit.look, weight: 700 } });
  expect(matches(proposal, answer)).toBe(true);
  answer.set(key, { ...digit, text: "2" });
  expect(matches(proposal, answer)).toBe(false);
  expect([...extraMarks(proposal, answer)]).toEqual([key]);
  answer.set(key, digit);
  answer.delete(fill);
  expect(matches(proposal, answer)).toBe(false);
  expect(extraMarks(proposal, answer).size).toBe(0);
  answer.set(fill, doc.marks("end").get(fill)!);
  const spare = "fill|g1/f:0,0";
  answer.set(spare, doc.marks("end").get(fill)!);
  expect(matches(proposal, answer)).toBe(false);
  expect([...extraMarks(proposal, answer)]).toEqual([spare]);
});

it("checks Rectangle division with the same paint on neighbours, a gap, a merger and a stray border", () => {
  const doc = example("rectangle-division");
  const proposal = propose(doc);
  const areas = new Map<Key, Mark>();
  const walls = new Map<Key, Mark>();
  const extra = () => extraDivision(doc.fields, proposal.division!, areas, walls);
  // Two verticals all the way down and one horizontal across each of the three strips.
  for (let y = 0; y < 6; y++) {
    for (const x of [3, 5]) walls.set(`border|g1/e:${x},${y},W`, { look: WALL });
  }
  for (const [x, y] of [2, 2, 2, 4, 4, 3].entries()) walls.set(`border|g1/e:${x},${y},N`, { look: WALL });
  expect(matches(proposal, areas, walls)).toBe(true);
  walls.clear();
  for (const [key, mark] of doc.marks("end")) {
    if ("cells" in mark) areas.set(key, { cells: mark.cells, look: { ...mark.look, wash: "#008844" } });
  }
  expect(matches(proposal, areas)).toBe(true);
  const top = areas.get("area|#3") as AreaMark;
  const bottom = areas.get("area|#5") as AreaMark;
  areas.delete("area|#5");
  expect(matches(proposal, areas)).toBe(false);
  expect(extra()).toEqual({ areas: [], borders: [] });
  const joined = [...top.cells, ...bottom.cells];
  areas.set("area|#3", { ...top, cells: joined });
  expect(matches(proposal, areas)).toBe(false);
  expect(extra()).toEqual({ areas: [joined], borders: [] });
  walls.set("border|g1/e:5,3,N", { look: WALL });
  expect(matches(proposal, areas, walls)).toBe(true);
  expect(extra()).toEqual({ areas: [], borders: [] });
  const spare = "g1/e:1,0,W";
  walls.set(`border|${spare}`, { look: WALL });
  expect(matches(proposal, areas, walls)).toBe(false);
  expect(extra()).toEqual({ areas: [], borders: [halfName(spare, 0), halfName(spare, 1)] });
});
