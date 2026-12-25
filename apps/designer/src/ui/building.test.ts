/** What the workbench lists for the words that the author searches for. */
import { expect, test } from "vitest";
import { like, type Option } from "./building";

const option = (text: string, more: Partial<Option> = {}): Option => ({ group: "piece", text, marks: [], ...more });
const options = [
  option("the cell has a digit"),
  option("___ is ___", { help: "Whether both are the same.", alike: [option("___ is not ___"), option("___ is more than ___"), option("___ is at most ___")] }),
  option("the most common of ___"),
  option("what 3 cells hold"),
];
const found = (wanted: string) => like(options, wanted).map(({ text }) => text);

test("the start of a word goes before its middle, and that before the help", () => {
  expect(found("")).toEqual(options.map(({ text }) => text));
  expect(found("ha")).toEqual(["the cell has a digit"]);
  expect(found("igit")).toEqual(["the cell has a digit"]);
  expect(found("same")).toEqual(["___ is ___"]);
  expect(found("3")).toEqual(["what 3 cells hold"]);
});

test("the other words that a block can have are found, unless it has the right ones already", () => {
  expect(found("is")).toEqual(["___ is ___"]);
  expect(found("is not")).toEqual(["___ is not ___"]);
  expect(found("more than")).toEqual(["___ is more than ___"]);
  // They come behind what has the words by itself.
  expect(found("most")).toEqual(["the most common of ___", "___ is at most ___"]);
});
