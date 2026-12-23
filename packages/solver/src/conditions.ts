/** Boolean indices start at one. Negation reverses the sign. */
export type Literal = number;
/** Index into ints, starting at zero. */
export type Integer = number;
export type Comparison = "=" | "<=" | ">=";
export type Link = [a: number, b: number, literal: Literal];
export type Machine = {
  next: [onFalse: number, onTrue: number][];
  start: number;
  accept: number[];
};

/** A zero guard means always. Otherwise the condition applies when its literal holds. */
export type Condition =
  /** At least one literal holds. */
  | ["or", Literal[]]
  /** Compare the number of true occurrences with k. */
  | ["count", Literal[], Comparison, k: number, when: Literal]
  /** Compare the weighted sum of truth values and integers with k. */
  | ["sum", [number, Literal][], [number, Integer][], Comparison, k: number, when: Literal]
  /** The literal holds exactly when the integer equals the value. */
  | ["is", Literal, Integer, value: number]
  /** The integers have distinct values. */
  | ["different", Integer[]]
  /** Reading the literals reaches an accepting state. A transition to -1 fails. */
  | ["machine", Literal[], Machine]
  /** The selected positions are connected by the given edges, or empty. */
  | ["connected", Literal[], [number, number][]]
  /** The selected links form one nonempty cycle. */
  | ["loop", points: number, Link[]]
  /** Walls separate components exactly. Each supplied integer equals its component size. */
  | ["areas", points: number, walls: Link[], sizes: (Integer | null)[]]
  /** Within matching areas, each supplied total equals the sum of the component's amounts. */
  | ["totals", points: number, walls: Link[], amounts: Integer[], totals: (Integer | null)[]];

export type Conditions = {
  bools: number;
  ints: [low: number, high: number][];
  show: number[];
  rules: Condition[];
};
