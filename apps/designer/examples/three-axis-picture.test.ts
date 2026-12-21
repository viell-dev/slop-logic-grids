import { expect, it } from "vitest";
import { drawnAs, example, linesWithClues, pictureIn, picturesFor } from "../src/testing/pictures";

it.each(["three-axis-picture", "three-axis-with-zero"])("%s has an empty line in each direction and one solution, which End shows", (name) => {
  const document = example(name);
  const lines = linesWithClues(document, "g1");
  expect(lines).toHaveLength(18);
  expect(lines.filter(({ runs }) => !runs.length).map(({ name }) => name)).toEqual(["g1.left 5", "g1.lower-right 0", "g1.upper-right 3"]);
  const solutions = picturesFor(lines);
  expect(solutions).toEqual([pictureIn(document)]);
  // The rows from their first triangle to their last. The top one begins with one that points up.
  expect(solutions.map((picture) => drawnAs(document, "g1", picture, new Map([["#c8452f", "R"], ["#22335c", "N"]])))).toEqual([[
    "....R..",
    "....RRR..",
    "..R.RRRRR..",
    "..NNNNNNNNN",
    "..NNNNNNN",
    ".......",
  ]]);
});
