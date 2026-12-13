import type { Puzzle } from "../engine";

/**
 * The first acceptance case: a three-by-two board, A1 blue, A1–A2 fixed open, alternating colors
 * and regions of three. Every answer colors the board the same way, but A1's region can be either
 * A1 B1 A2 or A1 A2 B2, so the author has a concrete ambiguity to inspect and resolve.
 */
export function workedExample(): Puzzle {
  return {
    version: 1,
    title: "Groups of three",
    width: 3,
    height: 2,
    holes: [],
    colors: [[0, "blue"]],
    edges: [[0, 3, "open"]],
    rules: { alternate: true, regionSize: 3 },
  };
}
