import {
  answerModeOf,
  chainsOf,
  countsOf,
  decodeDigitPuzzle,
  relationsOf,
  runsOf,
  tileRunsOf,
  type DigitPuzzle,
  type Puzzle,
  type PuzzleDocument,
} from "../engine";
import { blankDigitPuzzle } from "../digits/model";
import { blankPuzzle, withRunsEnabled } from "./puzzle";
import { hintFields } from "./writtenHints";
import evenPicture from "../../../../examples/even-picture.logic-grid.json";
import primeTime from "../../../../examples/prime-time.logic-grid.json";
import morningSquares from "../../../../examples/morning-squares.logic-grid.json";

export type Layout = "board" | "digits" | "runs";

export interface Starter {
  readonly id: string;
  readonly name: string;
  readonly detail: string;
  readonly layout: Layout;
  readonly create: () => PuzzleDocument;
}

export const STARTERS: readonly Starter[] = [
  {
    id: "blank", name: "Blank grid", detail: "4 × 4 · colors and regions", layout: "board",
    create: () => blankPuzzle(4, 4),
  },
  {
    id: "regions", name: "Regions", detail: "6 × 6 · draw borders", layout: "board",
    create: () => blankPuzzle(6, 6, "borders"),
  },
  {
    id: "sudoku", name: "Classic Sudoku", detail: "9 × 9 · digits and boxes", layout: "digits",
    create: () => blankDigitPuzzle(9),
  },
  {
    id: "mini", name: "Mini Sudoku", detail: "4 × 4 · digits and boxes", layout: "digits",
    create: () => blankDigitPuzzle(4),
  },
  {
    id: "picture", name: "Picture puzzle", detail: "4 × 4 · row and column runs", layout: "runs",
    create: () => withRunsEnabled(blankPuzzle(4, 4, "colors"), true),
  },
];

export const EXAMPLES: readonly Starter[] = [
  {
    id: "even", name: "Even picture", detail: "4 × 4 · shade even digits", layout: "runs",
    create: () => decodeDigitPuzzle(evenPicture),
  },
  {
    id: "prime", name: "Prime time", detail: "9 × 9 · shade prime digits", layout: "runs",
    create: () => decodeDigitPuzzle(primeTime),
  },
  {
    id: "morning", name: "Morning squares", detail: "9 × 9 · classic Sudoku", layout: "digits",
    create: () => decodeDigitPuzzle(morningSquares),
  },
];

export type DigitCopy = { puzzle: DigitPuzzle; reason?: never } | { reason: string; puzzle?: never };

/**
 * A plain two-color run puzzle has an exact interpretation as an independent shading layer.
 * Keep its ink/background roles, including explicit empty lines. Never silently omit a rule.
 */
export function addDigits(source: Puzzle): DigitCopy {
  if (source.width !== 4 || source.height !== 4) {
    return { reason: "Adding digits here needs a 4 × 4 board. For 9 × 9, start with Classic Sudoku and add runs." };
  }
  if (answerModeOf(source) !== "colors") {
    return { reason: "Adding digits needs a Colors answer. Digit grids can use run clues but cannot include region borders yet." };
  }
  if (source.holes.length || tileRunsOf(source) || source.colors.length || source.rules.alternate ||
      relationsOf(source).length || countsOf(source).length || chainsOf(source).length) {
    return { reason: "Only a full board with two-color run clues can be copied with digits. Cutouts, tiles, fixed colors and other color rules cannot be carried across yet." };
  }
  const lines = runsOf(source);
  const blank = (): null[] => Array.from({ length: 4 }, () => null);
  const rows = lines?.rows.map((line) => line?.slice() ?? null) ?? blank();
  const columns = lines?.columns.map((line) => line?.slice() ?? null) ?? blank();
  if ([...rows, ...columns].some((line) => line && (line.length > 4 || line.some((n) => n > 4)))) {
    return { reason: "A 4 × 4 digit grid accepts up to four runs per line, each at most four cells long." };
  }
  return {
    puzzle: {
      ...blankDigitPuzzle(4, true, source.title),
      ...hintFields(source.authorHints),
      version: 13,
      rules: { boxes: { width: 2, height: 2 }, groups: [], shading: { digits: null, rows, columns } },
    },
  };
}
