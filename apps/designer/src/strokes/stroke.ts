import type { Point } from "../geometry/names";
import { Steps, type Rewindable } from "./steps";

/** What a stroke asks of a walk: the position of a point, and the positions on the way from one point to another. */
export interface Walking {
  at(p: Point): string | null;
  passed(from: Point, to: Point): string[];
}

/** For a drag that visits no places, as one on a grip. */
export const NOWHERE: Walking = { at: () => null, passed: () => [] };

/** Which places a drag visits: the plain ones, and the finer ones from the moment Shift is held. */
export interface Walks { plain: Walking; fine: Walking }

/**
 * One drag of a drawing tool. Points are in cells of the grid it started on. Shift counts from the moment it is pressed
 * until the drag ends, so that letting go of it never strands a cut.
 */
export class Stroke {
  protected readonly steps: Steps;
  private fine: boolean;

  constructor(
    draft: Rewindable,
    private readonly walks: Walks,
    protected at: Point,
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

  /** Whether the drag has gone on from the first position, and not come back to it. */
  get moved(): boolean {
    return this.steps.count > 1;
  }

  /**
   * The keyboard goes on to a place that it knows by name. Its point would not do: on the outer edge of a clue block, or
   * where a gap shows a corner twice, it can lie nearer to another place.
   */
  go(position: string, shift = false): void {
    this.fine ||= shift;
    this.visit(this.steps, position, this.fine);
  }

  /**
   * The pointer moves on. Alt matters only to a stroke that draws straight pieces, as Line's does: whether it is held
   * now, or left out where it has not changed.
   */
  move(to: Point, shift = false, _alt?: boolean): void {
    this.fine ||= shift;
    const walk = this.fine ? this.walks.fine : this.walks.plain;
    for (const position of walk.passed(this.at, to)) this.visit(this.steps, position, this.fine);
    this.at = to;
  }
}
