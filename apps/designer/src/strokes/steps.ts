/** What a drag changes as it goes: a draft of the design, or a list that it builds. Going back to a length undoes. */
export interface Rewindable {
  readonly length: number;
  rewind(length: number): void;
}

/**
 * The positions a drag has visited. Arriving at the one before the last takes the last step back, with everything it
 * changed. Arriving anywhere else is a new step. Positions are compared and not marks, because a path can pass the same
 * mark twice.
 */
export class Steps {
  private readonly visited: { position: string; length: number }[] = [];

  constructor(private readonly draft: Rewindable) {}

  get last(): string | undefined { return this.visited.at(-1)?.position; }
  get before(): string | undefined { return this.visited.at(-2)?.position; }

  arrive(position: string, draw: (from: string | undefined) => void): void {
    const from = this.last;
    if (position === from) return;
    if (position === this.visited.at(-2)?.position) {
      this.draft.rewind(this.visited.pop()!.length);
      return;
    }
    this.visited.push({ position, length: this.draft.length });
    draw(from);
  }
}
