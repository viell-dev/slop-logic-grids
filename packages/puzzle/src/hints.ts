import { allDigitGroups } from "./topology.ts";
import type { HintRequest, HintStepResponse } from "./types.ts";

/**
 * Why a version 13 puzzle with shading gets no hint: the hint search reasons about digits only. The
 * engine answers such a request with an error carrying this message, and `decodeRequest` refuses it.
 */
export const HINTS_UNAVAILABLE_WITH_SHADING = "Hints are unavailable on grids with run clues.";

/**
 * Explains why a hint cannot apply to the board it was requested for, or returns `undefined` when
 * it can: its cell must be on the board and empty, holding neither a given nor an entry, and its
 * digit must fit the board without repeating a placed digit in any row, column, box or group the
 * cell belongs to. This catches a stale or corrupted reply; it does not check the reasoning.
 */
export function hintIssue(request: HintRequest, response: HintStepResponse): string | undefined {
  const { puzzle, entries } = request;
  const n = puzzle.width;
  const { cell, digit } = response;
  if (!Number.isInteger(cell) || cell < 0 || cell >= n * n) {
    return `The hinted cell ${cell} is outside the board (0 to ${n * n - 1})`;
  }
  if (!Number.isInteger(digit) || digit < 1 || digit > n) {
    return `The hinted digit ${digit} does not fit a ${n} by ${n} board (1 to ${n})`;
  }
  const placed = new Map<number, number>();
  for (const [at, value] of [...puzzle.givens, ...entries]) placed.set(at, value);
  if (placed.has(cell)) return `The hinted cell ${cell} already holds a digit`;
  for (const { cells } of allDigitGroups(puzzle)) {
    if (!cells.includes(cell)) continue;
    const other = cells.find((at) => placed.get(at) === digit);
    if (other !== undefined) {
      return `The hinted digit ${digit} at cell ${cell} repeats the digit at cell ${other}`;
    }
  }
  return undefined;
}
