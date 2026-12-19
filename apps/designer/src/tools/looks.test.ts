/** The looks of a grid: parts that switch on their own, and the presets that set them. */
import { describe, expect, it } from "vitest";
import type { GridLook } from "../document/design";
import { BARE, clueLookBeside, TRAYS } from "../document/clueBlocks";
import { CREAM, PRESETS, presetLook, presetOf, withLook } from "./looks";

const preset = (id: string) => PRESETS.find((one) => one.id === id)!;

describe("Looks", () => {
  it("leave out paper and heavier lines that are switched off", () => {
    const look: GridLook = { dots: true, lines: "solid", heavyEvery: 3, frame: "thin", paper: CREAM };
    expect(withLook(look, { paper: undefined, heavyEvery: 0 })).toEqual({ dots: true, lines: "solid", frame: "thin" });
    expect(withLook(look, { frame: "corners" })).toEqual({ ...look, frame: "corners" });
    expect(look.frame).toBe("thin");
    expect(withLook(TRAYS, { paper: undefined })).toEqual(BARE);
  });

  it("are set by a preset, which keeps how often lines are heavier", () => {
    const look: GridLook = { dots: true, lines: "none", heavyEvery: 3, frame: "none" };
    expect(presetLook(look, preset("ruled"))).toEqual({ dots: false, lines: "solid", heavyEvery: 3, frame: "heavy" });
    expect(presetLook(look, preset("paper"))).toEqual({ dots: false, lines: "dotted", heavyEvery: 3, frame: "heavy", paper: CREAM });
    expect(presetLook({ dots: true, lines: "none", frame: "none" }, preset("dots"))).toEqual({ dots: true, lines: "none", frame: "none" });
  });

  it("tell which preset they are, by the look of the clue blocks too when there are any", () => {
    for (const one of PRESETS) {
      expect(presetOf(one.look, null)).toBe(one.id);
      // A first clue block keeps the look a preset.
      expect(clueLookBeside(one.look)).toEqual(one.clues);
      expect(presetOf({ ...one.look, heavyEvery: 4 }, { ...one.clues })).toBe(one.id);
    }
    expect(presetOf(preset("paper").look, { ...TRAYS, frame: "thin" })).toBeNull();
    expect(presetOf({ ...preset("ruled").look, frame: "thin" }, null)).toBeNull();
  });
});
