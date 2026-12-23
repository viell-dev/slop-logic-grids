import { check, readPuzzle, type Answer, type LayerFile, type PuzzleFile, type RuleFile, type Tree } from "../src/index.ts";
import { Plain } from "../src/check/plain.ts";
import type { Node, PieceNode } from "../src/form/piece.ts";
import { Walker } from "../src/walk/walker.ts";
import { KINDS, makeGrid, type Grid } from "../src/grids/grid.ts";

/** The same numbers for the same seed, so that a puzzle that fails can be made again. */
export function chances(seed: number) {
  let state = seed;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const below = (n: number) => Math.floor(next() * n);
  return { below, chance: (p: number) => next() < p, pick: <T>(list: readonly T[]): T => list[below(list.length)]! };
}
export type Chances = ReturnType<typeof chances>;

/** What a tree can speak about: names of places in use, by the kind of place or the set that they come from. */
interface Scope { readonly [name: string]: string }

const SPOTS = ["cell", "side", "corner"];

/** Writes rules that fit together but make no sense, out of every piece there is. */
class Writer {
  private named = 0;
  private readonly by: Chances;
  private readonly grid: Grid;
  private readonly layers: Readonly<Record<string, LayerFile>>;
  /** Names of rules that others can ask about, with the kind of place they are said for. */
  readonly rules = new Map<string, string | null>();

  constructor(by: Chances, grid: Grid, layers: Readonly<Record<string, LayerFile>>) {
    this.by = by;
    this.grid = grid;
    this.layers = layers;
  }

  name(): string { return `n${(this.named += 1)}`; }

  /** Some places, and what kind they are. */
  places(scope: Scope, deep: number): [Tree, string] {
    const { by } = this;
    const near = Object.keys(scope).filter((name) => SPOTS.includes(scope[name]!));
    const wide = Object.keys(scope).filter((name) => scope[name] === "line" || scope[name] === "group");
    const make = (): [Tree, string] => {
      if (wide.length && by.chance(0.6)) return [["at", by.pick(wide), "cell"], "cell"];
      if (near.length && by.chance(0.6)) {
        const from = by.pick(near);
        const to = by.pick(["cell", "cell", "side", "corner", "inner side", "inner corner"]);
        const how = scope[from] === "cell" && to === "cell" && by.chance(0.4) ? [by.pick(["by side or corner", "only by corner"])] : [];
        return [["at", from, to, ...how], to.split(" ").at(-1)!];
      }
      switch (by.below(6)) {
        case 0: return [["lines", by.pick(["any", ...this.grid.families])], "line"];
        case 1: return [["given", "group"], "group"];
        case 2: return [["given", "dot"], "side"];
        case 3: return [["every", by.pick(["side", "inner side"])], "side"];
        default: return [["every", "cell"], "cell"];
      }
    };
    const [tree, kind] = make();
    if (deep < 1 || !by.chance(0.3)) return [tree, kind];
    const name = this.name();
    return [["where", name, tree, this.truth({ ...scope, [name]: kind }, deep - 1)], kind];
  }

  private over(piece: string, scope: Scope, deep: number, of: (scope: Scope, deep: number) => Tree | undefined): Tree {
    const [among, kind] = this.places(scope, deep);
    const name = this.name();
    const last = of({ ...scope, [name]: kind }, deep - 1);
    return last === undefined ? [piece, name, among] : [piece, name, among, last];
  }

  /** What can be read on the places in scope. */
  private read(scope: Scope, want: "number" | "truth"): Tree[] {
    const out: Tree[] = [];
    for (const [name, kind] of Object.entries(scope)) {
      for (const [layer, { on, from, empty }] of Object.entries(this.layers)) {
        if (on !== kind && on !== `inner ${kind}`) continue;
        if ((from !== undefined) === (want === "number")) out.push(["value", layer, name]);
        if (want === "truth" && from !== undefined && empty) out.push(["has", layer, name]);
      }
      if (want === "number" && kind === "group") out.push(["value", "size", name]);
      if (want === "number" && kind === "cell") out.push(["value", "clue", name]);
      if (want === "truth" && kind === "side") out.push(["has", "dot", name]);
      if (want === "truth" && kind === "cell") out.push(["has", "clue", name]);
      if (want === "truth") for (const [rule, of] of this.rules) if (of === kind) out.push(["holds", rule, name]);
    }
    if (want === "truth") for (const [rule, of] of this.rules) if (of === null) out.push(["holds", rule]);
    return out;
  }

  number(scope: Scope, deep: number): Tree {
    const { by } = this;
    const read = this.read(scope, "number");
    if (read.length && by.chance(deep > 0 ? 0.45 : 0.85)) return by.pick(read);
    if (deep < 1) return by.below(4);
    switch (by.below(9)) {
      case 0: case 1: return this.over("count", scope, deep, (inside, left) => (by.chance(0.8) ? this.truth(inside, left) : undefined));
      case 2: case 3: return this.over("sum", scope, deep, (inside, left) => (by.chance(0.2) ? this.truth(inside, left) : this.number(inside, left)));
      case 4: return this.over(by.pick(["least", "most"]), scope, deep, (inside, left) => this.number(inside, left));
      case 5: return ["+", this.number(scope, deep - 1), this.number(scope, deep - 1)];
      case 6: return ["-", this.number(scope, deep - 1), this.number(scope, deep - 1)];
      case 7: return ["*", this.number(scope, deep - 1), this.number(scope, deep - 1)];
      default: return ["+", this.truth(scope, deep - 1), by.below(3)];
    }
  }

  truth(scope: Scope, deep: number): Tree {
    const { by } = this;
    const read = this.read(scope, "truth");
    if (read.length && by.chance(deep > 0 ? 0.25 : 0.8)) return by.pick(read);
    if (deep < 1) return [by.pick(["=", "!=", "<=", ">"]), this.number(scope, 0), this.number(scope, 0)];
    switch (by.below(11)) {
      case 0: return ["not", this.truth(scope, deep - 1)];
      case 1: return ["if", this.truth(scope, deep - 1), this.truth(scope, deep - 1)];
      case 2: return [by.pick(["and", "or"]), this.truth(scope, deep - 1), this.truth(scope, deep - 1)];
      case 3: case 4: return this.over(by.pick(["all", "some"]), scope, deep, (inside, left) => this.truth(inside, left));
      case 5: return this.over("distinct", scope, deep, (inside, left) => this.number(inside, left));
      case 6: return [by.pick(["=", "!="]), this.truth(scope, deep - 1), this.truth(scope, deep - 1)];
      default: return [by.pick(["=", "=", "!=", "<", "<=", ">", ">="]), this.number(scope, deep - 1), this.number(scope, deep - 1)];
    }
  }

  rule(deep: number, claim: boolean): RuleFile {
    const { by } = this;
    if (!claim && by.chance(0.15)) {
      const name = this.name();
      const [among, kind] = by.chance(0.7) ? [["every", "cell"], "cell"] : [["every", "corner"], "corner"];
      return { must: ["connected", name, among!, ...(by.chance(0.9) ? [this.truth({ [name]: kind as string }, 1)] : [])] };
    }
    const each = by.chance(0.65) ? this.places({}, by.chance(0.3) ? 1 : 0) : null;
    const name = this.name();
    const must = this.truth(each ? { [name]: each[1] } : {}, deep);
    const own = claim || by.chance(0.2) ? { name: this.name() } : {};
    if (own.name) this.rules.set(own.name, each?.[1] ?? null);
    return { ...own, ...(claim ? { claim } : {}), ...(each ? { each: [name, each[0]] as const } : {}), must };
  }
}

/** A tiny board with a few layers, and what is printed on it. */
function randomBoard(by: Chances) {
  const [kind, wide, high] = by.pick([["square", 2, 2], ["square", 3, 1], ["square", 3, 2], ["triangle", 2, 2], ["triangle", 3, 1]] as const);
  const grid = makeGrid(KINDS[kind]!, KINDS[kind]!.board(wide, high));
  const layers: Record<string, LayerFile> = {};
  if (by.chance(0.75)) {
    const from = by.below(3) - 1;
    layers.digit = { on: "cell", from, to: from + 1 + by.below(2), ...(by.chance(0.4) ? { empty: true } : {}) };
  }
  if (by.chance(0.5) || !layers.digit) layers.shade = { on: "cell" };
  if (by.chance(0.35)) layers.wall = { on: by.pick(["side", "inner side"]) };
  if (by.chance(0.3)) layers.secret = by.chance(0.6) ? { on: "cell", hidden: true } : { on: "inner side", from: 1, to: 2, hidden: true };
  const cells = grid.names.cell;
  const some = <T>(list: readonly T[], p: number) => list.filter(() => by.chance(p));
  const board = {
    version: 1 as const, grid: { kind, wide, high }, layers,
    marks: { dot: { on: "side", at: some(grid.names.side, 0.3) }, clue: { on: "cell", at: Object.fromEntries(some(cells, 0.4).map((cell) => [cell, by.below(4)])) } },
    sets: { group: Array.from({ length: by.below(3) }, () => ({ cells: some(cells, 0.6), size: by.below(4) })) },
  };
  return { board, writer: new Writer(by, grid, layers) };
}

/** A tiny puzzle with any rules at all. Many contradict each other, or say nothing. */
export function randomPuzzle(seed: number): PuzzleFile {
  const by = chances(seed);
  const { board, writer } = randomBoard(by);
  const rules: RuleFile[] = [];
  const claims = by.chance(0.3) ? 1 : 0;
  for (let k = claims + 1 + by.below(3); k > 0; k -= 1) rules.push(writer.rule(1 + by.below(3), rules.length < claims));
  return { ...board, rules };
}

/** A tiny puzzle whose rules all hold for one random answer, so that it has at least that one. */
export function plantedPuzzle(seed: number): PuzzleFile {
  const by = chances(seed);
  const { board, writer } = randomBoard(by);
  const readable = (rules: RuleFile[]) => {
    const { puzzle, problems } = readPuzzle({ ...board, rules });
    return puzzle ?? (() => { throw new Error(problems.map(({ text }) => text).join(" ")); })();
  };
  const planted: Answer = new Map([...readable([]).layers.values()].map(({ name, places, values, empty }) => [name, places.map((place) => (
    place ? by.pick<number | boolean | null>([...(values ?? [false, true]), ...(empty ? [null] : [])]) : null))]));
  const rules: RuleFile[] = [];
  for (let tries = 0; tries < 12 && rules.length < 3; tries += 1) {
    if (by.chance(0.5)) {
      const tree = writer.number({}, 1 + by.below(3));
      const puzzle = readable([...rules, { must: ["=", tree, 0] }]);
      const value = new Walker(puzzle, new Plain(planted)).number((puzzle.rules.at(-1)!.must as PieceNode).parts[0] as Node, []);
      if (value !== null) rules.push({ must: by.chance(0.7) ? ["=", tree, value] : [by.pick(["<=", ">="]), tree, value] });
    } else {
      const rule = writer.rule(1 + by.below(3), false);
      const broken = check(readable([...rules, rule]), planted).length > 0;
      if (!broken) rules.push(rule);
      else writer.rules.delete(rule.name ?? "");
      // Whether something hangs together cannot be denied yet.
      if (broken && !rule.each && !JSON.stringify(rule.must).includes("connected")) rules.push({ must: ["not", rule.must] });
    }
  }
  return { ...board, rules };
}
