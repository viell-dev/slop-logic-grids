import { describe, expect, it } from "vitest";
import { autoInk, DARK_INK, LIGHT_INK } from "./contrast";

/** The WCAG 2 contrast ratio of two colours, worked out separately from the module under test. */
function ratio(a: string, b: string): number {
  const level = (hex: string): number => {
    const [r, g, b] = [1, 3, 5].map((start) => {
      const value = parseInt(hex.slice(start, start + 2), 16) / 255;
      return value <= 0.04045 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [high, low] = [level(a), level(b)].sort((x, y) => y - x) as [number, number];
  return (high + 0.05) / (low + 0.05);
}

describe("autoInk", () => {
  it("returns exactly black or white", () => {
    expect(DARK_INK).toBe("#000000");
    expect(LIGHT_INK).toBe("#ffffff");
    expect(autoInk("#ffffff")).toBe("#000000");
    expect(autoInk("#000000")).toBe("#ffffff");
  });

  it("puts black on pale fills and white on dark ones", () => {
    for (const pale of ["#fffefa", "#ffd166", "#6bd68f", "#ffbc51", "#97a0ae", "#00ff00", "#ffff00"]) {
      expect(autoInk(pale), pale).toBe("#000000");
    }
    for (const dark of ["#17191e", "#20242b", "#b6426a", "#0000ff", "#7a1f1f", "#2d4a8a", "#444444"]) {
      expect(autoInk(dark), dark).toBe("#ffffff");
    }
  });

  it("never picks the ink with the lower contrast ratio", () => {
    // Every grey, then a coarse sweep of the colour cube.
    const hex = (r: number, g: number, b: number): string =>
      `#${[r, g, b].map((value) => value.toString(16).padStart(2, "0")).join("")}`;
    const colours: string[] = [];
    for (let grey = 0; grey < 256; grey++) colours.push(hex(grey, grey, grey));
    for (let r = 0; r < 256; r += 17) {
      for (let g = 0; g < 256; g += 17) {
        for (let b = 0; b < 256; b += 17) colours.push(hex(r, g, b));
      }
    }
    for (const colour of colours) {
      const ink = autoInk(colour);
      const other = ink === "#000000" ? "#ffffff" : "#000000";
      expect(ratio(colour, ink), colour).toBeGreaterThanOrEqual(ratio(colour, other) - 1e-9);
      // Black and white together always leave one ratio above this, so auto ink is never illegible.
      expect(ratio(colour, ink), colour).toBeGreaterThan(4.5);
    }
  });

  it("changes ink once between black and white along the greys", () => {
    const inks = Array.from({ length: 256 }, (_, grey) => autoInk(`#${grey.toString(16).padStart(2, "0").repeat(3)}`));
    const firstDark = inks.indexOf("#000000");
    expect(firstDark).toBeGreaterThan(0);
    expect(inks.slice(0, firstDark).every((ink) => ink === "#ffffff")).toBe(true);
    expect(inks.slice(firstDark).every((ink) => ink === "#000000")).toBe(true);
  });

  it("reads any case and the short form", () => {
    expect(autoInk("#FFF")).toBe("#000000");
    expect(autoInk("#000")).toBe("#ffffff");
    expect(autoInk("#B6426A")).toBe(autoInk("#b6426a"));
  });

  it("falls back to black for anything that is not a hex colour", () => {
    for (const text of ["", "auto", "red", "#12", "rgb(0, 0, 0)"]) expect(autoInk(text), text).toBe("#000000");
  });
});
