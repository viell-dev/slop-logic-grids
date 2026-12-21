import { expect, it } from "vitest";
import { example, linesWithClues, pictureIn, picturesFor } from "../src/testing/pictures";

it("has one picture from the clues alone, with two different diagonals among its five tiles", () => {
  const document = example("up-and-away");
  const lines = linesWithClues(document, "g1");
  expect(lines).toHaveLength(30);
  const answer = pictureIn(document);
  expect(new Set(answer.values())).toEqual(new Set([
    "#e6533e", "#ffca57", "#126579", "#ffca57/#e6533e 2", "#ffca57/#e6533e 4",
  ]));
  expect(picturesFor(lines)).toEqual([answer]);
});
