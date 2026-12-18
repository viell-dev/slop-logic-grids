/** What a drag changes as it goes: a draft of the design, or a list that it builds. Going back to a length undoes. */
export interface Rewindable {
  readonly length: number;
  rewind(length: number): void;
}

/** Asks for what the first step that draws decides for the whole drag, and gives what was decided. */
export type Decide = <T>(work: () => T) => T;

/**
 * The positions a drag has visited. Arriving at the one before the last takes the last step back, with everything it
 * changed. Arriving anywhere else is a new step. Positions are compared and not marks, because a path can pass the same
 * mark twice.
 */
export class Steps {
  private readonly visited: { position: string; length: number }[] = [];
  /** What the first step that draws decided, such as whether the drag erases, and how many steps there were then. */
  private decided: { value: unknown; steps: number } | null = null;

  constructor(private readonly draft: Rewindable) {}

  get last(): string | undefined { return this.visited.at(-1)?.position; }
  get before(): string | undefined { return this.visited.at(-2)?.position; }

  /** How many positions the drag has visited. */
  get count(): number { return this.visited.length; }

  arrive(position: string, draw: (from: string | undefined) => void): void {
    const from = this.last;
    if (position === from) return;
    if (position === this.visited.at(-2)?.position) {
      this.draft.rewind(this.visited.pop()!.length);
      // Taking back the step that decided takes back the decision, so the next first step decides anew.
      if (this.decided && this.visited.length < this.decided.steps) this.decided = null;
      return;
    }
    this.visited.push({ position, length: this.draft.length });
    draw(from);
  }

  /** A step that is always new, also back to where the drag has just been, as a straight piece takes its stops. */
  add(position: string, draw: (from: string | undefined) => void): void {
    const from = this.last;
    this.visited.push({ position, length: this.draft.length });
    draw(from);
  }

  /** Takes back every step after the first `count`, with everything they changed, and the decision if they made it. */
  backTo(count: number): void {
    const after = this.visited[count];
    if (!after) return;
    this.draft.rewind(after.length);
    this.visited.length = count;
    if (this.decided && this.visited.length < this.decided.steps) this.decided = null;
  }

  /** Where a drag starts decides all of it. The first step that asks decides, and later ones get the same answer. */
  readonly decide: Decide = <T>(work: () => T): T => {
    this.decided ??= { value: work(), steps: this.visited.length };
    return this.decided.value as T;
  };
}
