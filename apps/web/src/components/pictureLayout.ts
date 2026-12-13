// Sizing the picture editor's board: square cells with clue trays along the top and left, each clue
// number taking one cell-sized slot, like a printed picture puzzle.

/** The largest cell, which small boards reach. */
export const MAX_PICTURE_CELL = 40;
/** The smallest cell for a mouse or pen; a larger board scrolls instead. */
export const MIN_FINE_CELL = 18;
/** The smallest cell for a finger; a larger board scrolls instead. */
export const MIN_COARSE_CELL = 24;

export interface PictureFit {
  readonly width: number;
  readonly height: number;
  /** Clue slots beside the rows, and above the columns. */
  readonly rowSlots: number;
  readonly columnSlots: number;
  /** The room for the board, trays included, in CSS pixels. */
  readonly availableWidth: number;
  readonly availableHeight: number;
  readonly minCell: number;
}

/**
 * The cell size that fits the whole board and its trays in the room available, between the minimum
 * and {@link MAX_PICTURE_CELL}. Below the minimum the board keeps the minimum and scrolls.
 */
export function fitCell(fit: PictureFit): number {
  const across = fit.availableWidth / (fit.width + fit.rowSlots);
  const down = fit.availableHeight / (fit.height + fit.columnSlots);
  const size = Math.floor(Math.min(across, down));
  if (!Number.isFinite(size)) return fit.minCell;
  return Math.max(fit.minCell, Math.min(MAX_PICTURE_CELL, size));
}

/**
 * How many clue slots a tray needs: room for the longest clue, at least `floor` so the common short
 * clues never move the board, and never fewer than it already has, so the board only moves when a
 * clue outgrows its tray.
 */
export function traySlots(clues: readonly (readonly number[])[], floor: number, current = 0): number {
  const longest = clues.reduce((most, runs) => Math.max(most, runs.length), 0);
  return Math.max(current, floor, longest, 1);
}

/** A tray's starting floor: two slots, or one on a line too short for two runs. */
export function trayFloor(length: number): number {
  return length >= 3 ? 2 : 1;
}

/** Leave the end of the clue beside the cells. The active line's readout always gives every run. */
export function trayValues(runs: readonly number[], slots: number): readonly (number | "…")[] {
  if (!runs.length) return [0];
  if (runs.length <= slots) return runs;
  return ["…", ...runs.slice(runs.length - slots + 1)];
}
