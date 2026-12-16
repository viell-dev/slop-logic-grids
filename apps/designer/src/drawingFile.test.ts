import { expect, it } from "vitest";
import { readFile, writeFile, type GridCodec } from "./drawingFile";
import { parseDesign } from "./document";

it("leaves address dimensions and the representation of both drawings to the registered geometry", () => {
  // A test codec only. No rectangular dimensions, string cell keys or horizontal/vertical edges.
  type Volume = { axes: string[]; start: number[][]; end: number[][] };
  const volume: GridCodec<"volume", Volume> = {
    kind: "volume",
    write: ({ axes, start, end }) => ({ grid: { kind: "volume", axes }, start, end }),
    read(grid, start, end) {
      const axes = grid.axes;
      if (!Array.isArray(axes) || !Array.isArray(start) || !Array.isArray(end)) throw new Error("Bad volume");
      return { axes, start, end };
    },
  };
  const sample = {
    title: "Test", rules: "Some marks", axes: ["x", "y", "z", "w"],
    start: [[0, 0, 1, 2]], end: [[0, 0, 1, 2], [1, 2, 3, 4]],
  };
  const file = writeFile(sample, volume);
  expect(readFile(file, [volume])).toEqual(sample);
  expect(() => parseDesign(file)).toThrow(/Unsupported grid kind/);
});
