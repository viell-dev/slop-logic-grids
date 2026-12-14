import { describe, expect, it } from "vitest";
import { hexToHsv, hsvToHex, parseHex } from "./colour";

describe("parseHex", () => {
  it("reads short and long forms, with or without the hash, as lowercase #rrggbb", () => {
    expect(parseHex("#C2412D")).toBe("#c2412d");
    expect(parseHex("c2412d")).toBe("#c2412d");
    expect(parseHex(" #fa0 ")).toBe("#ffaa00");
    expect(parseHex("FA0")).toBe("#ffaa00");
  });

  it("rejects anything else", () => {
    for (const text of ["", "#", "#ff", "#ffff", "#fffff", "#fffffff", "#ggg", "red", "# fff"]) {
      expect(parseHex(text)).toBeNull();
    }
  });
});

describe("hexToHsv and hsvToHex", () => {
  it("place the primaries and greys", () => {
    expect(hexToHsv("#ff0000")).toEqual({ h: 0, s: 1, v: 1 });
    expect(hexToHsv("#00ff00")).toEqual({ h: 120, s: 1, v: 1 });
    expect(hexToHsv("#0000ff")).toEqual({ h: 240, s: 1, v: 1 });
    expect(hexToHsv("#000000")).toEqual({ h: 0, s: 0, v: 0 });
    expect(hexToHsv("#ffffff")).toEqual({ h: 0, s: 0, v: 1 });
    expect(hsvToHex({ h: 300, s: 1, v: 1 })).toBe("#ff00ff");
    expect(hsvToHex({ h: 123, s: 0, v: 0.5 })).toBe("#808080");
  });

  it("round-trip sampled colours exactly", () => {
    for (let r = 0; r < 256; r += 15) {
      for (let g = 0; g < 256; g += 17) {
        for (let b = 0; b < 256; b += 13) {
          const hex = `#${[r, g, b].map((value) => value.toString(16).padStart(2, "0")).join("")}`;
          expect(hsvToHex(hexToHsv(hex))).toBe(hex);
        }
      }
    }
  });

  it("keeps the hue in range just below red", () => {
    const { h } = hexToHsv("#ff0001");
    expect(h).toBeGreaterThan(359);
    expect(h).toBeLessThan(360);
  });
});
