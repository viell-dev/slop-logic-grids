/** Puzzles that are solved with one closed loop, for the scripts beside the proof puzzles. The loop runs along edges, each between two places, and an edge holds 1 where it does. */
import type { Rule } from "./solving";

export type Edge = readonly [from: string, to: string];

/** The loop passes through a place once or not at all: two of its edges or none. */
export function passesOnce(edges: readonly Edge[]): Rule<number>[] {
  const around = new Map<string, number[]>();
  edges.forEach((ends, i) => { for (const place of ends) around.set(place, [...(around.get(place) ?? []), i]); });
  return [...around.values()].map((cells) => ({
    cells,
    holds: (values) => {
      const on = values.filter((value) => value === 1).length;
      return on === 2 || on === 0 || (on === 1 && values.includes(undefined));
    },
  }));
}

/** Whether the edges that are used hang together, so that they are one loop and not several. */
export const isOneLoop = (edges: readonly Edge[]) => (values: readonly number[]): boolean => {
  const used = edges.filter((_, i) => values[i] === 1);
  const reached = new Set(used[0]);
  for (let before = 0; before < reached.size;) {
    before = reached.size;
    for (const [a, b] of used) if (reached.has(a) || reached.has(b)) reached.add(a).add(b);
  }
  return used.length > 0 && used.every(([a]) => reached.has(a));
};
