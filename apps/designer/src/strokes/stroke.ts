import type { Point } from "../geometry/names";
import { Steps, type Rewindable } from "./steps";
import type { Walk } from "./walk";

/** Which places a drag visits: the plain ones, and the finer ones from the moment Shift is held. */
export interface Walks { plain: Walk; fine: Walk }

/**
 * One drag of a drawing tool. Points are in cells of the grid it started on. Shift counts from the moment it is pressed
 * until the drag ends, so that letting go of it never strands a cut.
 */
export class Stroke {
  private readonly steps: Steps;
  private fine: boolean;

  constructor(
    draft: Rewindable,
    private readonly walks: Walks,
    private at: Point,
    shift: boolean,
    /** What arriving at a position does. `steps` takes it and whatever was passed on the way there. */
    private readonly visit: (steps: Steps, position: string, fine: boolean) => void,
  ) {
    this.steps = new Steps(draft);
    this.fine = shift;
  }

  /** The last two positions, and whether Shift counts. */
  get trail(): { from: string | undefined; at: string | undefined; fine: boolean } {
    return { from: this.steps.before, at: this.steps.last, fine: this.fine };
  }

  /** Visits the pressed place at once, for tools that draw on a click too. */
  press(): this {
    const position = (this.fine ? this.walks.fine : this.walks.plain).at(this.at);
    if (position !== null) this.visit(this.steps, position, this.fine);
    return this;
  }

  move(to: Point, shift = false): void {
    this.fine ||= shift;
    const walk = this.fine ? this.walks.fine : this.walks.plain;
    for (const position of walk.passed(this.at, to)) this.visit(this.steps, position, this.fine);
    this.at = to;
  }
}
