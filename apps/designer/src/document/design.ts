import type { Whereabouts } from "../geometry/arrows";
import type { Run } from "../geometry/cells";
import type { Gap } from "../geometry/gaps";
import type { KindName } from "../geometry/kinds";
import type { Place, Point } from "../geometry/names";

/** Six or eight hex digits, in lower case. `auto` is black or white, whichever shows on what lies beneath. */
export type Ink = "auto" | `#${string}`;
export type Paint = Ink | { pattern: "hatch" | "cross" | "dots"; ink: Ink } | { split: [Ink, Ink] };
export type Dash = "solid" | "dashed" | "dotted";
export type LineEnd = "none" | "bulb" | "ring" | "arrow" | "bar";

export interface FillLook { paint: Paint }
export interface BorderLook { ink: Ink; width: number; dash: Dash | "blank" }
export interface TextLook {
  ink: Ink;
  size: number;
  weight: 400 | 700;
  face: "sans" | "book" | "mono";
  backing?: "halo" | "disc" | "ring" | "box" | "place";
  backingPaint?: Paint;
  /** Whether it begins at the edge of its cell and goes on over the next ones, and doesn't shrink to fit in there. */
  runsOn?: true;
}
export interface SymbolLook {
  shape: string | { character: string } | { cells: [x: number, y: number][] };
  ink: Ink;
  size: number;
  open?: true;
  line?: "cut" | "join" | "keep";
}
export interface LineLook { ink: Ink; width: number; dash: Dash; ends: [LineEnd, LineEnd]; apart?: true }
export interface AreaLook {
  outline: "dashes" | "line" | "sides" | "none";
  ink: Ink;
  width: number;
  round?: true;
  wash?: Ink;
}

export type Look = FillLook | BorderLook | TextLook | SymbolLook | LineLook | AreaLook;

/** A look is a value. Restyling gives a mark another one and never changes the one it has. */
interface Common<Look> { look: Look; z?: number; by?: string; share?: "beside" | "over" }

export type FillMark = Common<FillLook> & { from?: number };
export type BorderMark = Common<BorderLook>;
export type TextMark = Common<TextLook> & { text: string; turn?: number; from?: number; at?: Place };
export type SymbolMark = Common<SymbolLook> & { turn?: number; at?: Place };
/** `over` is how many stops a bulb or a ring covers, where that is more than the one at the end of the line. */
export type LineMark = Common<LineLook> & { runs: Place[][]; over?: Over };
export type Over = 2 | 3;
export type AreaMark = Common<AreaLook> & { cells: Place[] };

export interface Marks {
  fill: FillMark;
  border: BorderMark;
  text: TextMark;
  symbol: SymbolMark;
  line: LineMark;
  area: AreaMark;
}
export type MarkKind = keyof Marks;
export const MARK_KINDS = ["fill", "border", "text", "symbol", "line", "area"] as const satisfies readonly MarkKind[];
export type Mark = Marks[MarkKind];

/** The kind of a mark and the place it sits on, or a running number: `fill|g1/f:3,0`, `line|#12`. */
export type Key = string;
export const keyOf = (kind: MarkKind, place: Place): Key => `${kind}|${place}`;
export const kindOf = (key: Key): MarkKind => key.slice(0, key.indexOf("|")) as MarkKind;

/** What stands behind the kind, without the number that tells several marks on one place apart. */
export function placeOf(key: Key): Place {
  const place = key.slice(key.indexOf("|") + 1);
  const tilde = place.indexOf("~");
  return tilde < 0 ? place : place.slice(0, tilde);
}

export interface GridLook {
  dots: boolean;
  lines: "none" | "dotted" | "solid";
  heavyEvery?: number;
  frame: "none" | "thin" | "heavy" | "corners";
  paper?: Ink;
}
export interface Grid {
  kind: KindName;
  name: string;
  /** Where its origin sits on the sheet, and the size of a cell in sheet units. */
  at: Point;
  unit: number;
  cells: Run[];
  gaps: Gap[];
  look: GridLook;
}
/** The look of a clue block, part by part as that of a grid. Which of its lines are heavier follows the grid. */
export type ClueLook = Pick<GridLook, "lines" | "frame" | "paper">;
export interface ClueBlock {
  kind: "clues";
  name: string;
  of: string;
  axis: string;
  end: "start" | "end";
  depth: number;
  slot: number;
  gap: number;
  /** Whether clues move out for one that finds no slot left, and close up when one goes. */
  shifts: boolean;
  look: ClueLook;
}
export type GridEntry = Grid | ClueBlock;

/** Only explicit changes are saved. Everything else continues to follow the drawing. */
export const ANSWERS = ["Write", "Shade", "Place", "Trace", "Connect", "Divide"] as const;
export type AnswerKind = typeof ANSWERS[number];
export const PLACES = {
  Write: ["cell"], Shade: ["cell", "piece"], Place: ["cell", "piece", "side", "corner", "spot"],
  Trace: ["side", "cut"], Connect: ["cell"], Divide: ["side", "cut"],
} as const;
export type AnswerPlace = typeof PLACES[AnswerKind][number];
export const ROLES = ["given", "scenery", "skip", "open"] as const;
export type Role = typeof ROLES[number];
export interface Lock { look: Exclude<Look, AreaLook>; role: Role }
export interface Where { grids?: string[]; on?: AnswerPlace[]; locks?: Lock[] }
export interface WriteSettings extends Where { name?: string; choices?: string; long?: boolean; ignoreCase?: boolean }
export type DrawingKind = Exclude<AnswerKind, "Write" | "Divide">;
export type PaintChoice = FillLook & { facing?: number };
export type DrawingChoice = PaintChoice | Pick<SymbolMark, "look" | "turn"> | BorderLook | LineLook;
export interface DrawingSettings extends Where {
  name?: string;
  choices?: DrawingChoice[];
  anyLook?: boolean;
  ignoreDirection?: boolean;
  directed?: boolean;
  perLine?: boolean;
}
export type Answers = Partial<Record<DrawingKind, DrawingSettings>> & {
  Write?: WriteSettings;
  Divide?: Where & { name?: string; added?: boolean };
};
export interface Play {
  fills?: "shade" | "divide";
  borders?: "trace" | "divide";
  greyAfter?: number;
  answers?: Answers;
  /** Marks that stay in End but do not help set up or check the answer. */
  leftOut?: Key[];
}

export function withLeftOut(play: Play, keys: Key[]): Play | undefined {
  const { leftOut: _, ...rest } = play;
  if (keys.length) return { ...rest, leftOut: keys };
  return Object.keys(rest).length ? rest : undefined;
}

export function omitMarks(play: Play, keys: readonly Key[], omit: boolean): Play | undefined {
  const leftOut = new Set(play.leftOut);
  for (const key of keys) {
    if (omit) leftOut.add(key);
    else leftOut.delete(key);
  }
  return withLeftOut(play, [...leftOut]);
}

/** What a mark stands on. A line and an area lie on many places, so they have none of these. `heavy` are the heavier lines of a grid itself. */
export const GROUNDS = ["cell", "part", "side", "half", "corner", "spot", "spoke", "clue", "free", "heavy"] as const;
export type Ground = typeof GROUNDS[number];
/**
 * All marks of one kind and look on one sort of place. Rules speak about these, so a mark that is drawn later belongs to
 * them. `text` is what all of them say, or what the texts of all areas say. It has a `#` where each has its own number, and
 * is missing if there is nothing but a number. Clues have a `side` where those at each side of the grid are a sort of their own.
 */
export interface Sort { kind: MarkKind; look: Look; on?: Ground; side?: Whereabouts; text?: string; about?: About }
/**
 * What each mark of a sort is about, where the author has chosen it: `self` is the place that it stands on, `region` the
 * region around it, and a number is so many cells of the line that it stands beside.
 */
export type About = "self" | "region" | number;

/**
 * A part of a rule as the engine has it: a list that begins with the name of a piece, or a value. `@m1` stands for a sort
 * of marks, `@m1 bare` for the lines without a clue of that sort, and `@Write` for what the player enters with that tool.
 */
export type Tree = number | boolean | string | null | Tree[];
/** A ready-made rule of the engine, and what its blanks hold. */
export interface ReadyRule { use: string; with: Record<string, Tree> }
/** A rule that the author built: what has to hold, for each of some places, which have a name in there. It can be unfinished. */
export interface OwnRule { each?: [name: string, places: Tree]; must: Tree }
export type MeantRule = ReadyRule | OwnRule;

/** What the puzzle means to the engine. Nothing here changes what is drawn or how it is played. */
export interface Meaning {
  marks: Record<string, Sort>;
  rules: MeantRule[];
  /** The numbers that the player can enter, if the author has set them. Otherwise End tells. */
  numbers?: { from: number; to: number };
  /** Whether a cell may stay without a number. */
  empty?: true;
}
export const NO_MEANING: Meaning = { marks: {}, rules: [] };

/** A design as a value, for reading and writing files and for making new ones. */
export interface Design {
  play?: Play;
  meaning?: Meaning;
  id: string;
  title: string;
  rules: string;
  /** The design's own colours, in the order of their first use. */
  colours: Ink[];
  grids: Map<string, GridEntry>;
  start: Map<Key, Mark>;
  end: Map<Key, Mark>;
}
