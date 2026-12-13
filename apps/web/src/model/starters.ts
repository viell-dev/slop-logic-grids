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
  readonly create: (width?: number, height?: number) => PuzzleDocument;
}

export const STARTERS: readonly Starter[] = [
  {
    id: "blank", name: "Blank grid", detail: "Colors and borders", layout: "board",
    create: (width = 4, height = 4) => blankPuzzle(width, height),
  },
  {
    id: "colors", name: "Colors", detail: "Fill cells with two colors", layout: "board",
    create: (width = 4, height = 4) => blankPuzzle(width, height, "colors"),
  },
  {
    id: "regions", name: "Regions", detail: "Draw borders", layout: "board",
    create: (width = 6, height = 6) => blankPuzzle(width, height, "borders"),
  },
  {
    id: "picture", name: "Picture puzzle", detail: "Draw a picture or enter runs", layout: "runs",
    create: (width = 4, height = 4) => withRunsEnabled(blankPuzzle(width, height, "colors"), true),
  },
  {
    id: "sudoku", name: "Classic Sudoku", detail: "9 × 9 · digits and boxes", layout: "digits",
    create: () => blankDigitPuzzle(9),
  },
  {
    id: "mini", name: "Mini Sudoku", detail: "4 × 4 · digits and boxes", layout: "digits",
    create: () => blankDigitPuzzle(4),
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
  const size = source.width;
  if ((size !== 4 && size !== 9) || size !== source.height) {
    return { reason: "Adding digits with boxes needs a 4 × 4 or 9 × 9 board." };
  }
  if (answerModeOf(source) !== "colors") {
    return { reason: "Adding digits needs a Colors answer. Digit grids can use run clues but cannot include region borders yet." };
  }
  if (source.holes.length || tileRunsOf(source) || source.colors.length || source.rules.alternate ||
      relationsOf(source).length || countsOf(source).length || chainsOf(source).length) {
    return { reason: "Only a full board with two-color run clues can be copied with digits. Cutouts, tiles, fixed colors and other color rules cannot be carried across yet." };
  }
  const lines = runsOf(source);
  const blank = (): null[] => Array.from({ length: size }, () => null);
  const rows = lines?.rows.map((line) => line?.slice() ?? null) ?? blank();
  const columns = lines?.columns.map((line) => line?.slice() ?? null) ?? blank();
  if ([...rows, ...columns].some((line) => line && (line.length > size || line.some((n) => n > size)))) {
    return { reason: `With digits, this board accepts up to ${size} runs per line, each at most ${size} cells long.` };
  }
  const base = blankDigitPuzzle(size, true, source.title);
  return {
    puzzle: {
      ...base,
      ...hintFields(source.authorHints),
      version: 13,
      rules: { boxes: base.rules.boxes, groups: [], shading: { digits: null, rows, columns } },
    },
  };
}
