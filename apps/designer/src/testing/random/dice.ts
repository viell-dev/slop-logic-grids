/** Chance that a number begins, so that the same number always gives the same. */
export class Dice {
  constructor(private state: number) {}

  /** From 0 up to 1, by the method known as mulberry32. */
  private next(): number {
    this.state = (this.state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  }
  /** A whole number, with both ends possible. */
  from(low: number, high: number): number { return low + Math.floor(this.next() * (high - low + 1)); }
  chance(percent: number): boolean { return this.next() * 100 < percent; }
  pick<T>(from: readonly T[]): T {
    if (!from.length) throw new Error("There is nothing to pick from");
    return from[this.from(0, from.length - 1)]!;
  }
  shuffled<T>(some: readonly T[]): T[] {
    const all = [...some];
    for (let i = all.length - 1; i > 0; i--) {
      const j = this.from(0, i);
      [all[i], all[j]] = [all[j]!, all[i]!];
    }
    return all;
  }
}
