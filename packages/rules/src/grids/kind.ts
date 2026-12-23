/**
 * What a kind of grid has to supply. It describes an endless pattern of cells and knows their shape. Which of its cells
 * a puzzle has is kept in the grid. Names are spelled as in the drawings of the designer: cells `f:…`, sides `e:…`,
 * corners `v:…`. Nothing outside the file of a kind reads what follows the colon.
 */
export interface Kind {
  readonly name: string;
  corners(cell: string): string[];
  sides(cell: string): string[];
  /** The corners of a side. */
  ends(side: string): string[];
  /** The cells on both sides of a side, whether or not the puzzle has them. */
  beside(side: string): string[];
  /** Every cell at a corner, whether or not the puzzle has it. */
  around(corner: string): string[];
  /** The ways in which cells form lines. */
  readonly axes: readonly Axis[];
  /** Whether a line that enters a cell through one side can leave it straight on, through the opposite one. */
  readonly straight: boolean;
  /** The cell at a position, for a list of cells as the designer writes it: `[line, first, last]`. */
  cell(line: number, at: number): string;
  /** A board of the usual form. */
  board(wide: number, high: number): [line: number, first: number, last: number][];
}

export interface Axis {
  /** What its lines are called in a rule: `row`. */
  readonly family: string;
  /** What its two directions are called, the one that runs on first. */
  readonly ahead: string;
  readonly back: string;
  /** Which line a cell lies on, and how far along. */
  lane(cell: string): number;
  along(cell: string): number;
}
