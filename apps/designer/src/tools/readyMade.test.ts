import { describe, expect, it } from "vitest";
import type { Ink, Key, Mark } from "../document/design";
import { LIMITS } from "./limits";
import { BASICS, LOOPS_AND_WALLS, NUMBER_GRIDS, paintedWith, pictureClues, pictureColoursOf, PICTURE_START, sameSettings, toolsets, withColours, WORDS } from "./readyMade";

const NAVY: Ink = "#22335c";
const ORANGE: Ink = "#e07a1f";
const PLUM: Ink = "#7a3e8f";
const filled = (...paints: Mark["look"][]): [Key, Mark][] => paints.map((look, i) => [`fill|g1/f:${i},0`, { look } as Mark]);

describe("ready-made tools", () => {
  const every = toolsets([NAVY, ORANGE, PLUM, "#2f9c95", "#c8452f"]).flatMap(({ tools }) => tools);

  it("set no number that the panel of their rail tool cannot set", () => {
    for (const { name, tool, settings } of every) {
      const limits: Record<string, readonly [number, number, number]> = tool in LIMITS ? LIMITS[tool as keyof typeof LIMITS] : {};
      for (const [setting, [lowest, highest, step]] of Object.entries(limits)) {
        const value = (settings as unknown as Record<string, number>)[setting]!;
        const steps = (value - lowest) / step;
        expect({ name, setting, within: value >= lowest && value <= highest && Math.abs(steps - Math.round(steps)) < 1e-9 })
          .toEqual({ name, setting, within: true });
      }
    }
  });

  it("have names that differ within a toolset", () => {
    for (const { tools } of toolsets(PICTURE_START)) expect(new Set(tools.map(({ name }) => name)).size).toBe(tools.length);
  });

  it.each([
    [BASICS, ["Digit:text", "Letter:text", "Small number:text", "Fill:fill", "Wall:border", "Thin line:line", "Dot:symbol", "Cage:area"]],
    [NUMBER_GRIDS, [
      "Given digit:text", "Answer digit:text", "Small number:text", "Wall:border", "Cage:area", "Thermometer:line", "Arrow:line",
      "White dot:symbol", "Black dot:symbol", "Inequality sign:symbol", "Ringed number:text", "Dark cell:fill",
    ]],
    [LOOPS_AND_WALLS, [
      "Wall:border", "Loop:line", "Cross:symbol", "White pearl:symbol", "Black pearl:symbol", "Area number:text", "Dashed guide:border", "Shaded cell:fill",
    ]],
    [WORDS, ["Letter:text", "Block:fill", "Cut block:fill", "Clue text:text", "Bent arrow:symbol", "Highlight:line", "Long label:text"]],
  ])("give $name the tools of the plan", ({ tools }, expected) => {
    expect(tools.map(({ name, tool }) => `${name}:${tool}`)).toEqual(expected);
  });

  it("are listed in the order of the plan, with one's own at the end", () => {
    expect(toolsets(PICTURE_START).map(({ name }) => name)).toEqual(["Basics", "Number grids", "Picture clues", "Loops and walls", "Words", "My tools"]);
  });
});

describe("Picture clues", () => {
  it("has a cell and its clue for each colour, in their order, then the rest", () => {
    const { tools } = pictureClues([NAVY, ORANGE]);
    expect(tools.map(({ name }) => name)).toEqual(["Cell 1", "Clue 1", "Cell 2", "Clue 2", "Ruled out", "Half cell", "Half clue", "Wall"]);
    expect(tools[2]!.settings).toMatchObject({ paint: ORANGE });
    expect(tools[3]!.settings).toMatchObject({ backing: "place", backingPaint: ORANGE, ink: "auto" });
    expect(tools[5]!.settings).toMatchObject({ paint: { split: [NAVY, ORANGE] } });
  });

  it("starts with navy, red and teal, and fills a design's colours up to three with them", () => {
    expect(pictureColoursOf([])).toEqual(PICTURE_START);
    expect(pictureColoursOf(filled({ paint: ORANGE }))).toEqual([ORANGE, ...PICTURE_START.slice(0, 2)]);
    expect(pictureColoursOf(filled({ paint: ORANGE }, { paint: { split: [PLUM, NAVY] } }))).toEqual([ORANGE, PLUM, NAVY]);
  });

  it("follows what cells are painted with, by fills and by clues that fill their slots", () => {
    const words = { ink: "auto", size: 0.5, weight: 400, face: "sans" } as const;
    expect(paintedWith([
      ...filled({ paint: { pattern: "dots", ink: PLUM } }),
      ["border|g1/e:0,0,W", { look: { ink: ORANGE, width: 0.1, dash: "solid" } }],
      ["text|g1/f:0,0", { look: { ...words, backing: "disc", backingPaint: ORANGE }, text: "1" }],
      ["text|g1.top/f:0;0", { look: { ...words, backing: "place", backingPaint: { split: [NAVY, PLUM] } }, text: "" }],
    ])).toEqual([PLUM, NAVY]);
  });

  it("gives a new colour the place of one that it starts with and nothing has, and after those one at the end", () => {
    const [, red, teal] = PICTURE_START as [Ink, Ink, Ink];
    expect(withColours(PICTURE_START, [red], [red])).toEqual(PICTURE_START);
    expect(withColours(PICTURE_START, [ORANGE, PLUM], [ORANGE, PLUM])).toEqual([ORANGE, PLUM, teal]);
    expect(withColours(PICTURE_START, [ORANGE], [NAVY, ORANGE])).toEqual([NAVY, ORANGE, teal]);
    expect(withColours(PICTURE_START, [ORANGE], [...PICTURE_START, ORANGE])).toEqual([...PICTURE_START, ORANGE]);
    // A colour of one's own keeps its place, also once nothing has it any more.
    expect(withColours([ORANGE, red, teal], [PLUM], [red, teal, PLUM])).toEqual([ORANGE, red, teal, PLUM]);
  });
});

describe("the same settings", () => {
  it("count a setting that is not there as undefined, and compare lists by their items", () => {
    expect(sameSettings({ ink: "auto", backing: undefined }, { ink: "auto" })).toBe(true);
    expect(sameSettings({ ends: ["bulb", "none"] }, { ends: ["bulb", "none"] })).toBe(true);
    expect(sameSettings({ ends: ["bulb", "none"] }, { ends: ["none", "bulb"] })).toBe(false);
    expect(sameSettings({ size: 0.6 }, { size: 0.6, facing: 45 })).toBe(false);
  });
});
