import { expect, it } from "vitest";
import { drawnAs, example, linesWithClues, picturesFor } from "../src/testing/pictures";

it("has sixteen numbers and one solution", () => {
  const document = example("coloured-picture");
  const lines = linesWithClues(document, "g1");
  expect(lines.flatMap(({ runs }) => runs)).toHaveLength(16);
  const solutions = picturesFor(lines);
  expect(solutions.map((picture) => drawnAs(document, "g1", picture, new Map([["#c8452f", "R"], ["#2f9c95", "T"]])))).toEqual([[
    "R.R.R",
    "RRRRR",
    ".RRR.",
    "..T.T",
    "..TT.",
  ]]);
});
