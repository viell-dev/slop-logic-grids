import { expect, it } from "vitest";
import type { Layer } from "../meaning/entered";
import type { Survey } from "../meaning/survey";
import { surveyWords } from "./surveyWords";

const places = ["a", "b", "c", "d"];
const digits: Layer = {
  tool: "Write", word: "digit", on: "cell", places, numbers: [1, 2, 3], empty: false,
  printed: new Map([["a", 1]]), end: new Map(), misprinted: [], odd: [], open: [],
};
const lines: Layer = { ...digits, tool: "Connect", word: "line", on: "inner side", numbers: undefined, printed: new Map() } as unknown as Layer;
const survey = (over: Partial<Survey>): Survey => ({ same: new Map(), never: [], some: [], several: [], ...over });
const several = (place: string, open = false, empty = false) => ({ place, values: [1, 2], empty, open });

it("says what is the same in every answer, and what the signs mean", () => {
  const some = survey({ same: new Map([["b", 2]]), several: [several("c"), several("d", false, true)] });
  expect(surveyWords({ known: {}, minutes: 1, end: "all" }, digits, some)).toEqual({
    words: "1 of 3 cells is the same in every answer.",
    signs: "Large: in every answer. Small: in some answers. Two of these in different cells needn't go together. ×: nothing there.",
  });
  expect(surveyWords({ known: {}, minutes: 1, end: "all" }, lines, survey({ same: new Map([["a", true]]), never: ["b"], some: ["c", "d"] }))).toEqual({
    words: "2 of 4 sides are the same in every answer.",
    signs: "Strong: in every answer. Pale: in some answers. Two of these on different sides needn't go together. ×: nothing there.",
  });
  expect(surveyWords({ known: {}, minutes: 1, end: "all" }, lines, survey({ some: places })).words).toBe("None of 4 sides is the same in every answer.");
  const all = survey({ same: new Map([["b", 2], ["c", 1], ["d", 3]]) });
  expect(surveyWords({ known: {}, minutes: 1, end: "all" }, digits, all)).toEqual({ words: "Every answer has the same here.", signs: "" });
});

it("never lets an unfinished search pass as a result", () => {
  const some = survey({ same: new Map([["b", 2]]), several: [several("c", true), several("d", true)] });
  const say = (end: "author" | "time" | "memory" | undefined, minutes = 1) => surveyWords({ known: {}, minutes, ...(end && { end }) }, digits, some);
  expect(say(undefined)).toMatchObject({ words: "Going through the answers … 1 of 3 cells is done." });
  expect(say(undefined).longer).toBeUndefined();
  expect(say("author")).toMatchObject({ words: "Stopped. 1 of 3 cells is done.", longer: 1, goesOn: "Go on" });
  expect(say("time")).toMatchObject({ words: "A minute wasn't enough. 1 of 3 cells is done.", longer: 10, goesOn: "Go on for 10 minutes" });
  expect(say("time", 60)).toEqual({ words: "60 minutes weren't enough. 1 of 3 cells is done.", signs: expect.any(String) });
  expect(say("memory")).toEqual({ words: "This needs more memory than there is. 1 of 3 cells is done.", signs: expect.any(String) });
  for (const end of [undefined, "author", "time", "memory"] as const) {
    expect(say(end).words).not.toContain("the same in every answer");
    expect(say(end).signs).toContain("?: nobody knows yet what else can be there.");
  }
});
