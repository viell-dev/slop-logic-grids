import type { Point } from "../geometry/names";

/** One drag of a drawing tool. Points are in cells of the grid it started on. */
export interface Stroke {
  move(to: Point): void;
  /** How many places it has visited and not taken back. */
  readonly count: number;
}
