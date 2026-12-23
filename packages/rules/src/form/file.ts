/** A puzzle and its rules, as they are stored. Everything in it is data, and it can hold unfinished rules. */
export interface PuzzleFile {
  readonly version: 1;
  readonly title?: string;
  readonly grid: GridFile;
  /** What the solution consists of. The player enters it, except for hidden layers. */
  readonly layers: Readonly<Record<string, LayerFile>>;
  /** Things printed on places, with or without a number: dots, givens of another kind, clues in cells. */
  readonly marks?: Readonly<Record<string, MarkFile>>;
  /** Printed groups of places: cages, thermometers, boxes, clues outside a row. */
  readonly sets?: Readonly<Record<string, readonly ItemFile[]>>;
  /** What is printed of the solution already, by layer and place. */
  readonly known?: Readonly<Record<string, Readonly<Record<string, number | boolean>>>>;
  readonly rules: readonly RuleFile[];
}

export interface GridFile {
  readonly kind: string;
  /** Either a board of the usual form, or stretches of cells `[line, first, last]` as the designer writes them. */
  readonly wide?: number;
  readonly high?: number;
  readonly cells?: readonly (readonly [number, number, number])[];
  /** Cells that are missing from it. */
  readonly cut?: readonly string[];
}

export interface LayerFile {
  /**
   * Where it lies: on every `cell`, `side`, `corner`, `inner side` or `inner corner`, once for the whole `puzzle`, or
   * on each of some marks or sets, `{ "given": "tree" }`.
   */
  readonly on: string | { readonly given: string };
  /** The numbers a place can hold. Without any of the three a place holds yes or no. */
  readonly from?: number;
  readonly to?: number;
  readonly values?: readonly number[];
  /** Whether a place may stay without a number. An empty place is not a zero: no comparison with it holds. */
  readonly empty?: boolean;
  /** Something the rules need and nobody enters, such as which tent belongs to which tree. */
  readonly hidden?: boolean;
}

export interface MarkFile {
  readonly on: string;
  readonly at: readonly string[] | Readonly<Record<string, number>>;
}

/** Places in their order, and numbers that belong to them. */
export interface ItemFile {
  readonly cells?: readonly string[];
  readonly sides?: readonly string[];
  readonly corners?: readonly string[];
  readonly [field: string]: number | readonly string[] | undefined;
}

export interface RuleFile {
  /** Other rules refer to it by this. */
  readonly name?: string;
  /** What the player reads, in the author's own words. The engine never reads it. */
  readonly text?: string;
  /** For which places it is said: a new name, and the places. */
  readonly each?: readonly [string, Tree];
  readonly must: Tree;
  /** A claim does not have to hold. Other rules can ask where it does. */
  readonly claim?: boolean;
}

/** `[piece, ...parts]`, a number, yes or no, the name of a place, or an empty gap. */
export type Tree = number | boolean | string | null | readonly Tree[];

/** Where something is wrong. `path` leads from the rule to the piece: `["must", 2, 1]`. */
export interface Problem {
  readonly text: string;
  /** Position in the list of rules. */
  readonly rule?: number;
  readonly path?: readonly (string | number)[];
  readonly place?: string;
  /** Nothing is wrong, but something has not been filled in yet. */
  readonly gap?: true;
}
