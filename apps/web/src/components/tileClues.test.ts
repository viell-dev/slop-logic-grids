import { describe, expect, it } from "vitest";
import type { TileRuns } from "../engine";
import { defaultTileRuns } from "../model/puzzle";
import {
  describeTile,
  lookalikeTiles,
  nextInkId,
  nextTileId,
  parseTileLine,
  replaceTileInLines,
  sameTileLine,
  tileClueFits,
  tileClueSpan,
  tileLineText,
  tileUses,
  tileUseText,
} from "./tileClues";
import { cycleTileValue, tileToolForKey, tileToolsFor, validTileValue } from "./tileTools";

const IDS = new Set(["W", "A", "B"]);

function palette(): TileRuns {
  return { ...defaultTileRuns(3, 2), rows: [[[1, "W"], [1, "W"]], [[1, "A"], [1, "B"]]], columns: [[[1, "W"], [1, "A"]], [[1, "B"]], [[1, "W"]]] };
}

describe("parseTileLine", () => {
  it("reads empty as no clue and a lone 0 as background only", () => {
    expect(parseTileLine("  ", IDS)).toEqual({ ok: true, line: null });
    expect(parseTileLine("0", IDS)).toEqual({ ok: true, line: [] });
    expect(parseTileLine("00", IDS)).toEqual({ ok: true, line: [] });
  });

  it("reads lengths with letters, in either case, separated or together", () => {
    const expected = { ok: true, line: [[1, "A"], [2, "B"], [1, "W"]] };
    expect(parseTileLine("1A 2B 1W", IDS)).toEqual(expected);
    expect(parseTileLine("1a,2b;1w", IDS)).toEqual(expected);
    expect(parseTileLine("1A2BW", IDS)).toEqual(expected);
  });

  it("refuses unknown tiles, background runs, missing letters and limits", () => {
    expect(parseTileLine("1Q", IDS)).toEqual({ ok: false, message: "There is no tile Q in the palette." });
    expect(parseTileLine("1.", IDS)).toMatchObject({ ok: false, message: expect.stringContaining("Background is not a run") });
    expect(parseTileLine("2", IDS)).toMatchObject({ ok: false, message: expect.stringContaining("after 2") });
    expect(parseTileLine("1A2", IDS)).toMatchObject({ ok: false, message: expect.stringContaining("after 2") });
    expect(parseTileLine("0A", IDS)).toMatchObject({ ok: false, message: expect.stringContaining("0 on its own") });
    expect(parseTileLine("26A", IDS)).toMatchObject({ ok: false, message: expect.stringContaining("at most 25") });
    expect(parseTileLine("AB".repeat(13), IDS)).toMatchObject({ ok: false, message: expect.stringContaining("at most 25 runs") });
    expect(parseTileLine("1#", IDS)).toMatchObject({ ok: false, message: expect.stringContaining("length and a tile letter") });
  });

  it("reads two-digit lengths and up to 25 runs, as a 25-cell line can hold", () => {
    expect(parseTileLine("12A 13b", IDS)).toEqual({ ok: true, line: [[12, "A"], [13, "B"]] });
    expect(parseTileLine("25W", IDS)).toEqual({ ok: true, line: [[25, "W"]] });
    expect(parseTileLine("10A9B", IDS)).toEqual({ ok: true, line: [[10, "A"], [9, "B"]] });
    expect(parseTileLine("9A", IDS)).toEqual({ ok: true, line: [[9, "A"]] });
    const alternating = "AB".repeat(12) + "A";
    const parsed = parseTileLine(alternating, IDS);
    expect(parsed.ok && parsed.line?.length).toBe(25);
  });

  it("round-trips through the edited text", () => {
    for (const line of [null, [], [[1, "A"], [1, "A"]], [[8, "W"]], [[25, "W"]], [[12, "A"], [10, "B"]]] as const) {
      const parsed = parseTileLine(tileLineText(line === null ? null : line.map(([n, t]) => [n, t])), IDS);
      expect(parsed.ok && sameTileLine(parsed.line, line === null ? null : line.map(([n, t]) => [n, t]))).toBe(true);
    }
  });

  it("uses the available letters in hints and never turns stray punctuation into a background clue", () => {
    const palette = new Set(["Z"]);
    expect(parseTileLine("2", palette)).toMatchObject({ ok: false, message: expect.stringContaining("2Z") });
    expect(parseTileLine(", ;", palette)).toMatchObject({ ok: false });
    expect(parseTileLine("ı", new Set(["I"]))).toMatchObject({ ok: false });
  });
});

describe("tile clue fit", () => {
  it("needs a gap only between runs of the same tile", () => {
    expect(tileClueSpan([[1, "A"], [1, "B"]])).toBe(2);
    expect(tileClueSpan([[1, "A"], [1, "A"]])).toBe(3);
    expect(tileClueSpan([[1, "W"], [1, "W"]])).toBe(3);
  });

  it("places runs around holes in order", () => {
    // Acceptance case 4: with the middle of three cells cut out, 1A 1A fits and 2A cannot.
    expect(tileClueFits([[1, "A"], [1, "A"]], [1, 1])).toBe(true);
    expect(tileClueFits([[2, "A"]], [1, 1])).toBe(false);
    expect(tileClueFits([[1, "A"], [1, "B"]], [2])).toBe(true);
    expect(tileClueFits([[1, "A"], [1, "A"]], [2])).toBe(false);
    // Different tiles that touch in one stretch still fit after a hole resets the stretch.
    expect(tileClueFits([[1, "A"], [2, "B"], [1, "B"]], [3, 1])).toBe(true);
    expect(tileClueFits([[5, "W"]], [3, 4])).toBe(false);
  });
});

describe("palette protection", () => {
  it("counts the clues and fixed cells that use each tile", () => {
    const runs = { ...palette(), fixed: [[0, "W"], [4, "."]] as [number, string][] };
    const uses = tileUses(runs);
    expect(uses.get("W")).toEqual({ clues: 3, fixed: 1 });
    expect(uses.get("A")).toEqual({ clues: 2, fixed: 0 });
    expect(tileUseText(uses.get("W"))).toBe("Used in 3 clues and 1 fixed cell");
    expect(tileUseText(undefined)).toBeNull();
    expect(uses.has(".")).toBe(false);
  });

  it("finds free IDs and tiles that look alike", () => {
    const runs = palette();
    expect(nextTileId(runs.tiles)).toBe("C");
    expect(nextInkId(runs.inks)).toBe(4);
    expect(nextInkId(Array.from({ length: 8 }, (_, index) => ({ id: index + 1 })))).toBeNull();
    expect(lookalikeTiles(runs)).toEqual([]);
    const same = { ...runs, inks: runs.inks.map((ink) => ({ ...ink, color: "#FFFFFF" })) };
    // Every tile is then plain white, though each keeps its own letter.
    expect(lookalikeTiles(same)).toEqual([["W", "A", "B"]]);
  });

  it("describes tiles so identical colors still read differently", () => {
    const [w, a, b] = palette().tiles;
    expect(describeTile(w!)).toBe("solid ink 1");
    expect(describeTile(a!)).toBe("split /, ink 2 upper left and ink 3 lower right");
    expect(describeTile(b!)).toBe("split \\, ink 2 upper right and ink 3 lower left");
  });

  it("replaces a tile across clues without merging neighbors", () => {
    expect(replaceTileInLines([[[1, "A"], [1, "B"]], null, []], "B", "A")).toEqual([[[1, "A"], [1, "A"]], null, []]);
  });
});

describe("tile play tools", () => {
  it("lists tiles, background and the eraser with their keys and test IDs", () => {
    const tools = tileToolsFor(palette());
    expect(tools.map((tool) => [tool.value, tool.key, tool.testId])).toEqual([
      ["W", "1", "W"],
      ["A", "2", "A"],
      ["B", "3", "B"],
      [".", "0", "background"],
      [null, "E", "erase"],
    ]);
    expect(tileToolForKey(palette(), ".")?.value).toBe(".");
    expect(tileToolForKey(palette(), "e")?.value).toBeNull();
    expect(tileToolForKey(palette(), "4")).toBeUndefined();
  });

  it("falls back to the first tile and cycles with background last", () => {
    const runs = palette();
    expect(validTileValue(runs, "Q")).toBe("W");
    expect(validTileValue(runs, ".")).toBe(".");
    expect(cycleTileValue(runs, "B", 1)).toBe(".");
    expect(cycleTileValue(runs, ".", 1)).toBe("W");
    expect(cycleTileValue(runs, "W", -1)).toBe(".");
  });
});
