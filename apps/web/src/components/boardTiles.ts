import type { Puzzle, TileLine, TileRuns } from "../engine";
import { activeCellIds } from "../model/geometry";
import { isTileValue, tileOf, TILE_BACKGROUND as BACKGROUND } from "../model/puzzle";
import { stateText } from "../model/runLines";
import { tileClueText, type TileLineReport, type TileStroke } from "../model/tileLines";

// Drawing and editing helpers for boards whose cells take tiles. A tile value is a tile ID (one
// letter) or `.` for confirmed background. An undecided cell has no value at all, and a hole is not
// a cell that takes one; the board keeps the four apart. The appearance of a tile comes from its
// inks, which authors may make identical, so every drawing also carries a shape that does not depend
// on color: a diagonal divider for split tiles, a cross for background and the tile's letter.

export { BACKGROUND };

/** The color drawn for a reference that the palette does not define. */
const MISSING_COLOR = "#808080";

/** One filled part of a tile, as an SVG path in board coordinates. */
export interface TilePiece {
  readonly d: string;
  readonly color: string;
}

/** How one value draws in a square: its parts, and the marks that tell it apart without color. */
export interface TileShape {
  readonly value: string;
  readonly kind: "background" | "solid" | "rising" | "falling" | "missing";
  readonly pieces: readonly TilePiece[];
  /** The diagonal between the two halves of a split tile, or `null`. */
  readonly divider: string | null;
  /** The background cross, or `null` for positive tiles. */
  readonly cross: string | null;
  /** Black or white, whichever reads better against every piece, for marks drawn over the tile. */
  readonly mark: string;
  /** The other of black and white, for a mark's outline. */
  readonly markEdge: string;
}

const HEX = /^#[0-9a-f]{6}$/i;

/** Relative luminance of a `#rrggbb` color, as WCAG defines it. Unreadable colors count as mid gray. */
export function luminance(color: string): number {
  const hex = HEX.test(color) ? color : MISSING_COLOR;
  const channel = (offset: number): number => {
    const value = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function contrast(first: number, second: number): number {
  const [light, dark] = first > second ? [first, second] : [second, first];
  return (light + 0.05) / (dark + 0.05);
}

/** Black or white, whichever keeps the higher worst-case contrast against all the colors. */
export function markColor(colors: readonly string[]): string {
  const levels = colors.map(luminance);
  const worst = (level: number): number => Math.min(...levels.map((other) => contrast(level, other)));
  return worst(0) >= worst(1) ? "#000000" : "#ffffff";
}

export function inkColor(runs: TileRuns, id: number): string {
  const color = runs.inks.find((ink) => ink.id === id)?.color;
  return color !== undefined && HEX.test(color) ? color : MISSING_COLOR;
}

/** The parts of a value drawn in the square with its top-left corner at `x`, `y`. */
export function tileShape(runs: TileRuns, value: string, x: number, y: number, size: number): TileShape {
  const square = `M${x} ${y}h${size}v${size}h${-size}Z`;
  const finish = (
    kind: TileShape["kind"],
    pieces: TilePiece[],
    divider: string | null = null,
    cross: string | null = null,
  ): TileShape => {
    const mark = markColor(pieces.map((piece) => piece.color));
    return { value, kind, pieces, divider, cross, mark, markEdge: mark === "#000000" ? "#ffffff" : "#000000" };
  };
  if (value === BACKGROUND) {
    const inset = size * 0.3;
    const reach = size - inset * 2;
    const cross = `M${x + inset} ${y + inset}l${reach} ${reach}m0 ${-reach}l${-reach} ${reach}`;
    return finish("background", [{ d: square, color: HEX.test(runs.background) ? runs.background : MISSING_COLOR }], null, cross);
  }
  const tile = tileOf(runs, value);
  if (tile === undefined) return finish("missing", [{ d: square, color: MISSING_COLOR }]);
  if (tile.kind === "solid") return finish("solid", [{ d: square, color: inkColor(runs, tile.ink) }]);
  const top = inkColor(runs, tile.top);
  const bottom = inkColor(runs, tile.bottom);
  if (tile.kind === "rising") {
    // Rising `/`: the top ink takes the upper-left half.
    return finish(
      "rising",
      [
        { d: `M${x} ${y}h${size}L${x} ${y + size}Z`, color: top },
        { d: `M${x + size} ${y}v${size}h${-size}Z`, color: bottom },
      ],
      `M${x} ${y + size}L${x + size} ${y}`,
    );
  }
  // Falling `\`: the top ink takes the upper-right half.
  return finish(
    "falling",
    [
      { d: `M${x} ${y}h${size}v${size}Z`, color: top },
      { d: `M${x} ${y}L${x + size} ${y + size}H${x}Z`, color: bottom },
    ],
    `M${x} ${y}L${x + size} ${y + size}`,
  );
}

/** A value as players read it: `tile A`, `background`, or `undecided` for no value. */
export function tileValueText(value: string | null): string {
  if (value === null) return "undecided";
  return value === BACKGROUND ? "background" : `tile ${value}`;
}

function inkText(runs: TileRuns, id: number): string {
  return `ink ${id} ${inkColor(runs, id).toUpperCase()}`;
}

/** A tile's appearance in words, e.g. `split rising (/), ink 2 #187EA8 upper left, ink 3 #FFB54D lower right`. */
export function describeTile(runs: TileRuns, value: string): string {
  if (value === BACKGROUND) return `background ${runs.background.toUpperCase()}`;
  const tile = tileOf(runs, value);
  if (tile === undefined) return "not in the palette";
  if (tile.kind === "solid") return `solid, ${inkText(runs, tile.ink)}`;
  return tile.kind === "rising"
    ? `split rising (/), ${inkText(runs, tile.top)} upper left, ${inkText(runs, tile.bottom)} lower right`
    : `split falling (\\), ${inkText(runs, tile.top)} upper right, ${inkText(runs, tile.bottom)} lower left`;
}

/** One entry of a clue tray: a run length with its tile, or the dash or zero of a line without runs. */
export interface TileClueEntry {
  readonly text: string;
  readonly tile: string | null;
}

export function tileClueEntries(line: TileLine): TileClueEntry[] {
  if (line === null) return [{ text: "–", tile: null }];
  if (line.length === 0) return [{ text: "0", tile: null }];
  return line.map(([length, tile]) => ({ text: String(length), tile }));
}

/** A tile line's clue and state, e.g. `Row 1 clue 1A 1B, still open` or `Column B has no clue`. */
export function describeTileLine(line: TileLineReport, mode: "design" | "play" | "view"): string {
  if (line.clue === null) return `${line.name} has no clue`;
  const state = stateText(line, mode).replace("blanks", "undecided cells");
  return `${line.name} clue ${tileClueText(line.clue)}, ${state}`;
}

/** Every fixed value by cell. */
export function fixedTileMap(runs: TileRuns): Map<number, string> {
  return new Map(runs.fixed.map(([cell, value]) => [cell, value]));
}

/**
 * The value a stroke from a cell writes, and the only value it erases instead: a tool that would
 * write what an unfixed cell already holds clears it, and a drag from there clears only that value.
 */
export function tileStrokeFrom(
  tool: string | null,
  current: string | null,
  fixed: boolean,
): { value: string | null; only: string | null } {
  if (tool !== null && !fixed && current === tool) return { value: null, only: tool };
  return { value: tool, only: null };
}

/**
 * Narrows a stroke to the cells it changes, or `null` when it changes nothing. Holes, cells outside
 * the board, fixed cells and cells that already hold the value are left out.
 */
export function effectiveTileStroke(
  puzzle: Puzzle,
  runs: TileRuns,
  marks: ReadonlyMap<number, string> | undefined,
  stroke: TileStroke,
): TileStroke | null {
  if (stroke.value !== null && !isTileValue(runs, stroke.value)) return null;
  const active = new Set(activeCellIds(puzzle));
  const fixed = fixedTileMap(runs);
  const cells = [...new Set(stroke.cells)].filter(
    (id) => active.has(id) && !fixed.has(id) && (marks?.get(id) ?? null) !== stroke.value,
  );
  return cells.length === 0 ? null : { cells, value: stroke.value };
}
