import { expect, it, vi } from "vitest";
import { keyOf, type Mark } from "../document/design";
import { halfName } from "../geometry/names";
import { sidesOf } from "../geometry/shape";
import { Game } from "../play/game";
import { propose } from "../play/proposal";
import { lineOf, samples } from "../testing/kinds";
import { mistakeCovers, mistakeShapes } from "./mistakes";

const red = "#d61636";
const wall = { look: { ink: red, width: 0.1, dash: "solid" } } as const;

it.each(samples())("outlines only the extra marks on $name, including red on red", (sample) => {
  const { field, document } = sample;
  Object.assign(document.fields.get(field.id)!, field);
  const [a, b] = lineOf(sample, 2) as [string, string];
  const [first, second] = sidesOf(field.lattice, a) as [string, string, ...string[]];
  const answers = (cell: string, side: string, text: string) => new Map<string, Mark>([
    [keyOf("text", cell), { text, look: { ink: red, weight: 400, size: 0.5, face: "sans" } }],
    [keyOf("fill", cell), { look: { paint: red } }],
    [keyOf("symbol", cell), { look: { shape: "dot", ink: red, size: 0.2 } }],
    [keyOf("border", side), wall],
  ]);
  const end = answers(a, first, "A");
  end.set("line|#1", { runs: [[a, b]], look: { ...wall.look, ends: ["none", "none"] } });
  document.edit((draft) => {
    for (const [key, mark] of end) draft.set("end", key, mark);
  }, "end");
  const proposal = propose(document);
  const game = new Game(document, proposal);
  Object.assign(game.sheet.fields.get(field.id)!, field);
  expect(proposal.ready).toBe(true);
  const compare = vi.spyOn(proposal, "extraDrawings");
  const errors = () => mistakeShapes(mistakeCovers(game), 0.75);
  const extra = answers(b, halfName(second, 0), "B");
  extra.set("line|#1", { runs: [[a, b]], look: { ...wall.look, ink: "auto", ends: ["none", "none"] } });
  game.sheet.edit((draft) => {
    for (const [key, mark] of extra) draft.set("end", key, mark);
  }, null);
  expect(errors()).toEqual([]);
  expect(compare).not.toHaveBeenCalled();
  game.guides.helpers.mistakes = true;
  proposal.ready = false;
  expect(errors()).toEqual([]);
  expect(compare).not.toHaveBeenCalled();
  proposal.ready = true;
  const before = game.progress();
  const shapes = errors();
  expect(shapes.map((shape) => shape.attributes["data-mistake"]).sort()).toEqual(["Connect", "Place", "Shade", "Trace", "Write"]);
  for (const shape of shapes) {
    const svg = JSON.stringify(shape);
    expect(svg).toContain(red);
    expect(svg).toContain("#ffd1df");
    expect(svg).not.toMatch(/NaN|Infinity|null/);
  }
  expect(game.result).toBeNull();
  expect(game.progress()).toEqual(before);
  game.history("undo");
  expect(errors()).toEqual([]);
  game.sheet.edit((draft) => {
    for (const [key, mark] of end) draft.set("end", key, mark);
  }, null);
  expect(errors()).toEqual([]);
  game.check();
  expect(game.result).toBe("match");
});
