import { expect, it } from "vitest";
import { keyOf, type Key, type Mark, type TextMark } from "../document/design";
import { toField } from "../geometry/fields";
import { depths, outlineOf, sidesOf } from "../geometry/shape";
import { lineOf, samples } from "../testing/kinds";
import { sceneOf } from "./scene";
import type { Shape } from "./shapes";
import { surveyShapes } from "./surveyShapes";
import { UNIT } from "./units";

const text = (words: string): TextMark => ({ text: words, look: { ink: "auto", size: 0.6, weight: 400, face: "sans" } });
const named = (shapes: Shape[], name: string) => shapes.filter(({ attributes }) => attributes["data-survey"] === name);
/** Where the numbers and the sign for what isn't known are drawn, with the groups that move them. */
function* textsIn(shapes: readonly Shape[], move = ([x, y]: [number, number]): [number, number] => [x, y]): Generator<{ text: string; at: [number, number] }> {
  for (const { tag, attributes, text: words, children = [] } of shapes) {
    const [, dx, dy, by] = /^translate\((\S+) (\S+)\) scale\((\S+)\)$/.exec(String(attributes.transform)) ?? [];
    const inside = dx === undefined ? move : ([x, y]: [number, number]) => move([Number(dx) + x * Number(by), Number(dy) + y * Number(by)]);
    if (tag === "text") yield { text: words!, at: inside([Number(attributes.x), Number(attributes.y)]) };
    yield* textsIn(children, inside);
  }
}

it.each(samples())("keeps everything that a place can hold inside of it on $name", (sample) => {
  const { document, field } = sample;
  Object.assign(document.fields.get(field.id)!, field);
  const scene = sceneOf(document, ["start", "end"]);
  for (const place of lineOf(sample, 2)) {
    const outline = outlineOf(field.lattice, place);
    for (const count of [2, 3, 4, 5, 7, 9]) for (const [empty, open] of [[false, false], [true, false], [false, true]] as const) {
      const marks = Array.from({ length: count }, (_, i): [Key, Mark] => [keyOf("text", place), text(`${i + 1}`)]);
      const [shape, ...more] = surveyShapes(scene, { never: [], some: [], several: [{ place, marks, empty, open }] });
      expect(more).toEqual([]);
      expect(shape!.attributes["data-survey"]).toBe(open ? "open" : "several");
      const texts = [...textsIn([shape!])];
      expect(texts.map(({ text }) => text)).toEqual([...marks.map((_, i) => `${i + 1}`), ...(open ? ["?"] : [])]);
      // Each stands on its own, with its middle well inside.
      expect(new Set(texts.map(({ at }) => at.join())).size).toBe(texts.length);
      for (const { at: [x, y] } of texts) expect(Math.min(...depths(outline, toField(field, [x / UNIT, y / UNIT])))).toBeGreaterThan(0);
    }
  }
});

it.each(samples())("tells apart what is in some answers, in none, and what isn't known on $name", (sample) => {
  const { document, field } = sample;
  const [a, b] = lineOf(sample, 2) as [string, string];
  const [side, other] = sidesOf(field.lattice, a) as [string, string];
  const wall: Mark = { look: { ink: "auto", width: 0.06, dash: "solid" } };
  const shapes = surveyShapes(sceneOf(document, ["start", "end"]), {
    never: [b, other], some: [[keyOf("border", side), wall]], several: [{ place: a, marks: [], empty: false, open: true }],
  });
  expect(shapes).toHaveLength(3);
  expect(named(shapes, "never")).toHaveLength(1);
  // Two crosses of two strokes.
  expect(String(named(shapes, "never")[0]!.attributes.d).match(/M/g)).toHaveLength(4);
  expect(Number(named(shapes, "some")[0]!.attributes.opacity)).toBeLessThan(0.5);
  expect([...textsIn(named(shapes, "open"))].map(({ text }) => text)).toEqual(["?"]);
});

it("puts a cross beside what is printed", () => {
  const { document, start } = samples()[0]!;
  const cross = () => surveyShapes(sceneOf(document, ["start", "end"]), { never: [start], some: [], several: [] })[0]!.attributes.d;
  const alone = cross();
  document.edit((draft) => { draft.set("start", keyOf("text", start), text("5")); });
  expect(cross()).not.toBe(alone);
});
