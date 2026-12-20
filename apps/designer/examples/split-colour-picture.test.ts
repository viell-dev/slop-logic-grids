import { expect, it } from "vitest";
import { drawnAs, example, linesWithClues, pictureIn, picturesFor } from "../src/testing/pictures";

it("has clues in one and in two colours, and one solution, which End shows", () => {
  const document = example("split-colour-picture");
  const lines = linesWithClues(document, "g1");
  expect(lines).toHaveLength(18);
  const solutions = picturesFor(lines);
  expect(solutions).toEqual([pictureIn(document)]);
  // Orange and plum, and the two in one cell with orange to the upper right and to the upper left.
  const [orange, plum] = ["#e07a1f", "#7a3e8f"];
  const letters = new Map([[orange, "O"], [plum, "P"], [`${plum}/${orange} 4`, "a"], [`${plum}/${orange} 2`, "b"]]);
  expect(solutions.map((picture) => drawnAs(document, "g1", picture, letters))).toEqual([[
    "..OOOOOO..",
    ".ObPPPPaO.",
    "ObPPPPPPaO",
    "OOOOOOOOOO",
    ".PaOOOObP.",
    "..PaOObP..",
    "...PabP...",
    "....PP....",
  ]]);
});
