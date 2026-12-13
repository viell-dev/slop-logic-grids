/** A cell's color in an answer or a fixed color clue. */
export type Color = "blue" | "yellow";

/** Whether the shared side of two neighboring cells is open or carries a border. */
export type EdgeState = "open" | "border";

/** A cell ID with its color: `[cell, color]`. */
export type CellColor = [cell: number, color: Color];

/**
 * A shared side identified by its two cells, lower ID first: `[a, b, state]`. The pair is the
 * edge's only identity, so a puzzle or answer can mention each edge once.
 */
export type EdgeValue = [a: number, b: number, state: EdgeState];

export interface Rules {
  /** Cells sharing a side must have opposite colors, whatever the edge between them. */
  alternate: boolean;
  /** Every connected region must contain exactly this many cells; `null` disables the rule. */
  regionSize: number | null;
}

/** Version 1 of the portable puzzle file. See the package README for its semantics. */
export interface Puzzle {
  version: 1;
  title: string;
  width: number;
  height: number;
  /** Cell IDs removed from the board. */
  holes: number[];
  /** Fixed color clues. */
  colors: CellColor[];
  /** Fixed edge clues. */
  edges: EdgeValue[];
  rules: Rules;
}

/**
 * A complete assignment of the puzzle's answer variables, givens included: every active cell's
 * color and every internal edge's state, each list sorted by ascending IDs.
 */
export interface Answer {
  colors: CellColor[];
  edges: EdgeValue[];
}

export interface SolveRequest {
  op: "solve";
  puzzle: Puzzle;
  /** Search node budget. When it runs out before the search finishes, the result is inconclusive. */
  limit?: number;
}

export interface CheckRequest {
  op: "check";
  puzzle: Puzzle;
  answer: Answer;
}

export type Request = SolveRequest | CheckRequest;

export type SolveStatus = "none" | "unique" | "multiple" | "inconclusive";

export interface SolveResponse {
  status: SolveStatus;
  /** Up to two distinct answers; see the README for the count each status carries. */
  solutions: Answer[];
}

export interface ValidResponse {
  status: "valid";
}

export interface InvalidResponse {
  status: "invalid";
  message: string;
}

/** The request could not be processed because it was malformed. */
export interface ErrorResponse {
  status: "error";
  message: string;
}

export type CheckResponse = ValidResponse | InvalidResponse;

export type Response = SolveResponse | CheckResponse | ErrorResponse;
