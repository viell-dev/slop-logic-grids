import type { Draft } from "../document/document";
import type { Lattice } from "../geometry/lattice";
import type { Place, Point } from "../geometry/names";
import type { Decide } from "./steps";
import { isCorner, linkOf, roundabout, traceStops } from "./stops";
import { Stroke } from "./stroke";
import { Walk } from "./walk";

/**
 * Draws along sides from corner to corner, and with Shift also between the centre of a cell and its rim. A side is drawn
 * on arriving at a corner from its middle, so nothing is drawn until the pointer gets somewhere. With Shift the middle of
 * a side is a stop of its own: going between it and a corner draws that half of the side. Once it has been at a
 * corner, a trace that comes out of a cell away from where it went in goes round the cell, so one drag stays one line.
 * Before that it has drawn nothing, and a drag through the middles of cells draws nothing either.
 */
export function traceStroke(
  draft: Draft,
  lattice: Lattice,
  press: Point,
  shift: boolean,
  draw: (place: Place, decide: Decide) => void,
): Stroke {
  const near = lattice.cellAt(press) ?? undefined;
  const walk = (fine: boolean) => new Walk(lattice, traceStops(lattice, fine), near);
  // From the first corner on, a line has begun and stays one line.
  let begun = false;
  return new Stroke(draft, { plain: walk(false), fine: walk(true) }, press, shift, (steps, stop, fine) => {
    const drawn = (from: string, to: string) => {
      const link = linkOf(lattice, from, to, fine);
      if (link && "draws" in link) draw(link.draws, steps.decide);
    };
    const { last } = steps;
    const link = last === undefined ? null : linkOf(lattice, last, stop, fine);
    if (link && "passes" in link) steps.arrive(link.passes, (from) => drawn(from!, link.passes));
    // Back to the stop before is a step back, which takes the last one back.
    if (link === null && last !== undefined && begun && stop !== steps.before) {
      for (const round of roundabout(lattice, last, stop)) steps.arrive(round, (from) => from !== undefined && drawn(from, round));
    }
    steps.arrive(stop, (from) => from !== undefined && drawn(from, stop));
    begun ||= isCorner(stop) || (link !== null && "passes" in link);
  });
}
