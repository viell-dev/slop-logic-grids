// What the rule proposal review shows beyond the app's own change summaries: which custom groups of
// the proposed grid are new, and how deep the clue margins of either board are, so both previews
// can share one cell size. Pure functions over puzzle data; nothing here reads the change list.
import { digitShadingOf, type DigitPuzzle } from "../engine";
import { groupSummary, groupViews, type GroupShape } from "./board-groups";
import { clueMarginSpan } from "./board-shading";

/** A custom group that the proposed grid has and the current grid does not. */
export interface AddedGroup {
  /** Zero-based position in the proposed grid's groups, as the board picks groups out. */
  readonly index: number;
  /** One-based, as the group key numbers groups. */
  readonly number: number;
  /** Where the group lies, e.g. "A1, C1, A3, C3" or "Diagonal A1 to D4". */
  readonly cells: string;
  readonly size: number;
}

/** A group's identity: its cells, ignoring order, since order never changes the answers. */
const groupKey = (cells: readonly number[]): string => [...new Set(cells)].sort((a, b) => a - b).join(",");

/**
 * The groups of `proposed` that are not in `base`, in the proposed order. Groups are matched by
 * their cells, so a group listed twice counts as new only for the copies `base` lacks.
 */
export function addedGroups(base: GroupShape, proposed: GroupShape): AddedGroup[] {
  const remaining = new Map<string, number>();
  for (const group of groupViews(base)) {
    const key = groupKey(group.cells);
    remaining.set(key, (remaining.get(key) ?? 0) + 1);
  }
  const added: AddedGroup[] = [];
  for (const group of groupViews(proposed)) {
    const key = groupKey(group.cells);
    const left = remaining.get(key) ?? 0;
    if (left > 0) {
      remaining.set(key, left - 1);
      continue;
    }
    added.push({ index: group.index, number: group.number, cells: groupSummary(proposed, group), size: group.cells.length });
  }
  return added;
}

/** The depth of a board's clue margins in cells, as the board draws them. */
export function marginSpan(puzzle: DigitPuzzle): number {
  return clueMarginSpan(digitShadingOf(puzzle));
}

/** The name an untitled grid goes by. */
export function gridName(puzzle: DigitPuzzle): string {
  const title = puzzle.title.trim();
  return title === "" ? "Untitled grid" : title;
}
