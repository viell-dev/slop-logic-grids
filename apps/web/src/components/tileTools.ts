import type { TileRuns } from "../engine";
import { isTileValue } from "../model/puzzle";
import { BACKGROUND, describeTile, valueLabel } from "./tileClues";

/** A play tool: a tile letter, background, or `null` for the eraser. */
export type TileTool = string | null;

export interface TileToolInfo {
  readonly value: TileTool;
  /** The accessible name and tooltip, such as `Tile A, solid ink 1`. */
  readonly label: string;
  /** The short visible text: the tile letter, `Background` or `Erase`. */
  readonly short: string;
  /** What the tool does, shown below the toolbar while it is chosen. */
  readonly hint: string;
  /** The key that chooses the tool while playing, or `null` when it has none. */
  readonly key: string | null;
  /** The test ID suffix: the letter, `background` or `erase`. */
  readonly testId: string;
}

/** The key that chooses the eraser while playing. */
export const ERASE_KEY = "E";
/** The key that chooses background while playing; the period also works. */
export const BACKGROUND_KEY = "0";

/**
 * The tools for playing a tile puzzle: every tile in palette order, then background, then the
 * eraser. The first nine tiles take the digits 1 to 9, background takes 0 and the eraser E.
 */
export function tileToolsFor(runs: TileRuns): TileToolInfo[] {
  return [
    ...runs.tiles.map((tile, index): TileToolInfo => ({
      value: tile.id,
      label: `Tile ${tile.id}, ${describeTile(tile)}`,
      short: tile.id,
      hint: `Tile ${tile.id}: tap or drag across cells to place it.`,
      key: index < 9 ? String(index + 1) : null,
      testId: tile.id,
    })),
    {
      value: BACKGROUND,
      label: "Background",
      short: "Background",
      hint: "Background: tap or drag across cells you know hold no tile.",
      key: BACKGROUND_KEY,
      testId: "background",
    },
    {
      value: null,
      label: "Erase",
      short: "Erase",
      hint: "Erase: tap or drag to leave cells undecided again.",
      key: ERASE_KEY,
      testId: "erase",
    },
  ];
}

/** The play tool a key chooses, or `undefined` when the key chooses none. */
export function tileToolForKey(runs: TileRuns, key: string): TileToolInfo | undefined {
  const normalized = key === "." ? BACKGROUND_KEY : key.toUpperCase();
  return tileToolsFor(runs).find((tool) => tool.key === normalized);
}

/** How a play tool reads in an announcement. */
export function tileToolName(value: TileTool): string {
  return value === null ? "Erase" : valueLabel(value);
}

/** A tool that names a tile no longer in the palette falls back to the first tile. */
export function validTileValue(runs: TileRuns, value: string): string {
  if (isTileValue(runs, value)) return value;
  return runs.tiles[0]?.id ?? BACKGROUND;
}

/** The fixed value one step before or after `value` in palette order, with background last. */
export function cycleTileValue(runs: TileRuns, value: string, step: 1 | -1): string {
  const values = [...runs.tiles.map((tile) => tile.id), BACKGROUND];
  const index = values.indexOf(value);
  return values[(index + step + values.length) % values.length]!;
}
