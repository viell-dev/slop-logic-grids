import { PIECES } from "../pieces/index.ts";
import type { Problem } from "./file.ts";
import type { Named, Node, Part, Slot } from "./piece.ts";
import type { Puzzle, Rule } from "./puzzle.ts";
import { NUMBER, TRUTH, describe, sameKind, type Sort } from "./sort.ts";

type Path = readonly (string | number)[];
type Things = Omit<Puzzle, "rules">;
/** The names in use, with their position. A name whose places could not be read has no sort. */
type Scope = ReadonlyMap<string, { readonly position: number; readonly sort: Sort | null }>;

interface Draft { name: string | undefined; text: string | undefined; claim: boolean; each: Node | undefined; as: string | undefined; must: unknown; failed: boolean }

const quote = (tree: unknown) => (typeof tree === "string" ? `'${tree}'` : JSON.stringify(tree) ?? "nothing");

/** Reads the rules and collects everything that does not fit, with the path to it. */
export function readRules(file: unknown, things: Things): { rules: Rule[]; problems: Problem[] } {
  const problems: Problem[] = [];
  if (!Array.isArray(file)) return { rules: [], problems: [{ text: "The rules of the puzzle have to be a list." }] };
  // A tree asks the puzzle for its rules only by name, and the names are known before any tree is read.
  const puzzle: Puzzle = { ...things, rules: [] };
  const drafts: Draft[] = [];
  const reader = new Reader(puzzle, drafts, problems);

  file.forEach((entry: unknown, index) => {
    const fail = (text: string, path?: Path) => { problems.push({ text, rule: index, ...(path && { path }) }); };
    const draft: Draft = { name: undefined, text: undefined, claim: false, each: undefined, as: undefined, must: undefined, failed: true };
    drafts.push(draft);
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) return fail("A rule needs something that must hold.");
    const { name, text, each, must, claim, ...rest } = entry as Record<string, unknown>;
    for (const key of Object.keys(rest)) fail(`A rule has no '${key}'.`, [key]);
    if (name !== undefined && typeof name !== "string") return fail("The name of a rule has to be text.", ["name"]);
    if (text !== undefined && typeof text !== "string") return fail("The text of a rule has to be text.", ["text"]);
    if (claim !== undefined && typeof claim !== "boolean") return fail("'claim' is yes or no.", ["claim"]);
    if (name !== undefined && drafts.some((other) => other.name === name)) return fail(`Two rules are called '${name}'. Give one of them another name.`, ["name"]);
    Object.assign(draft, { name, text, claim: claim === true, must });
    if (must === undefined) return fail("A rule needs something that must hold.", ["must"]);
    draft.failed = false;
    if (each === undefined) return undefined;
    draft.failed = true;
    if (!Array.isArray(each) || each.length !== 2 || (typeof each[0] !== "string" && each[0] !== null)) return fail("'each' needs a new name, and the places it stands for.", ["each"]);
    const among = reader.at(index).read(each[1], { is: "places" }, new Map(), ["each", 1]);
    if (each[0] === null) reader.gap("a new name", ["each", 0]);
    else draft.as = each[0] as string;
    if (among && each[0] !== null) Object.assign(draft, { each: among, failed: false });
    return undefined;
  });

  const rules = drafts.map((draft, index): Rule | null => {
    if (draft.must === undefined) return null;
    const scope: Scope = new Map(draft.as === undefined ? [] : [[draft.as, { position: 0, sort: draft.each ? one(draft.each.sort) : null }]]);
    const must = reader.at(index).read(draft.must, { is: "truth" }, scope, ["must"]);
    return must && !draft.failed ? { index, name: draft.name, text: draft.text, claim: draft.claim, each: draft.each, must } : null;
  });
  reader.findCircles();
  return { rules: rules.filter((rule) => rule !== null), problems };
}

const one = (sort: Sort): Sort => ("kind" in sort ? { ...sort, is: "place" } : sort);

class Reader {
  private rule = 0;
  /** Which rules a rule asks about. */
  private readonly asks = new Map<number, { to: string; path: Path }[]>();

  private readonly puzzle: Puzzle;
  private readonly drafts: readonly Draft[];
  private readonly problems: Problem[];

  constructor(puzzle: Puzzle, drafts: readonly Draft[], problems: Problem[]) {
    this.puzzle = puzzle;
    this.drafts = drafts;
    this.problems = problems;
  }

  at(rule: number): this { this.rule = rule; return this; }
  private fail(text: string, path: Path): null { this.problems.push({ text, rule: this.rule, path }); return null; }
  gap(what: string, path: Path): null { this.problems.push({ text: `Something is missing here: ${what}.`, rule: this.rule, path, gap: true }); return null; }

  /** Gives null when something in it did not fit. That has been reported then. */
  read(tree: unknown, want: Slot, scope: Scope, path: Path): Node | null {
    if (tree === null || tree === undefined) return this.gap(wanted(want), path);
    const node = this.readAny(tree, scope, path);
    if (!node) return null;
    const { sort } = node;
    const fits = want.is === "places" ? sort.is === "places" || sort.is === "place"
      : want.is === "number" ? sort.is === "number" || sort.is === "truth"
      : want.is === "value" ? sort.is === "number" || sort.is === "truth"
      : sort.is === want.is;
    return fits ? node : this.fail(`This is ${describe(sort)}, but ${wanted(want)} is needed here.`, path);
  }

  private readAny(tree: unknown, scope: Scope, path: Path): Node | null {
    if (typeof tree === "number") return Number.isInteger(tree) && Math.abs(tree) <= 1_000_000 ? { is: "number", sort: NUMBER, value: tree, open: false } : this.fail(`${tree} is not a whole number up to a million.`, path);
    if (typeof tree === "boolean") return { is: "truth", sort: TRUTH, value: tree ? 1 : 0, open: false };
    if (typeof tree === "string") {
      const known = scope.get(tree);
      if (known) return known.sort && { is: "name", sort: known.sort, value: known.position, open: false };
      return this.fail(`Nothing is called '${tree}' here.${scope.size ? ` Known names: ${[...scope.keys()].join(", ")}.` : ""}`, path);
    }
    if (!Array.isArray(tree)) return this.fail(`${quote(tree)} is not a piece of a rule.`, path);
    if (tree.length === 0 || tree[0] === null) return this.gap("a piece", path);
    return this.readPiece(tree as unknown[], scope, path);
  }

  private readPiece(tree: readonly unknown[], scope: Scope, path: Path): Node | null {
    const piece = typeof tree[0] === "string" ? PIECES.get(tree[0]) : undefined;
    if (!piece) return this.fail(`There is no piece called ${quote(tree[0])}.`, path);
    const { takes } = piece;
    const given = tree.slice(1);
    const last = takes.at(-1)!;
    if (given.length > takes.length && !last.many) return this.fail(`'${piece.name}' takes ${takes.length} parts, not ${given.length}.`, path);
    const slots = [...takes, ...Array.from({ length: Math.max(0, given.length - takes.length) }, () => last)];
    // The places come first, because a new name takes its kind from them.
    const parts: (Part | null)[] = slots.map(() => undefined);
    const inside = new Map(scope);
    slots.forEach((slot, k) => { if ("outside" in slot && slot.outside) parts[k] = this.read(given[k], slot, scope, [...path, k + 1]); });
    slots.forEach((slot, k) => { if (slot.is === "new") parts[k] = this.readNew(given[k], parts[slot.from], inside, [...path, k + 1]); });
    slots.forEach((slot, k) => {
      if (slot.is === "new" || ("outside" in slot && slot.outside)) return;
      if (given[k] === undefined && k >= given.length && (slot.optional || (slot.many && k > 0))) return;
      parts[k] = this.readPart(given[k], slot, inside, [...path, k + 1]);
    });
    if (parts.includes(null)) return null;
    // Of a piece that takes any number of parts, those that were not given are not there at all.
    const read = (last.many ? parts.slice(0, Math.max(1, given.length)) : parts) as readonly Part[];
    const sort = piece.gives(read, this.puzzle);
    if (typeof sort === "string") return this.fail(sort, path);
    if (piece.name === "holds" && !this.readAsked(read, path)) return null;
    const open = read.some((part) => typeof part === "object" && part.open) || (typeof read[0] === "string" && this.puzzle.layers.has(read[0])) || piece.name === "holds";
    return { is: "piece", piece, parts: read, sort, open };
  }

  private readNew(tree: unknown, among: Part | null, inside: Map<string, { position: number; sort: Sort | null }>, path: Path): number | null {
    if (tree === null || tree === undefined) return this.gap("a new name", path);
    if (typeof tree !== "string" || tree === "") return this.fail(`A new name is needed here, not ${quote(tree)}.`, path);
    if (inside.has(tree)) return this.fail(`'${tree}' already stands for something else here. Take another name.`, path);
    const position = inside.size;
    inside.set(tree, { position, sort: among !== null && typeof among === "object" ? one(among.sort) : null });
    return position;
  }

  private readPart(tree: unknown, slot: Slot, scope: Scope, path: Path): Part | null {
    if (slot.is !== "word" && slot.is !== "name") return this.read(tree, slot, scope, path);
    if (tree === null || tree === undefined) return this.gap(wanted(slot), path);
    if (slot.is === "word") {
      const words = slot.words(this.puzzle);
      return typeof tree === "string" && words.includes(tree) ? tree : this.fail(`${quote(tree)} is not a ${slot.what} here. There are: ${words.join(", ")}.`, path);
    }
    // A set without items does not tell yet which numbers belong to them. The piece looks at that later.
    const later = slot.of.includes("field") && [...this.puzzle.sets.values()].some((set) => !set.items.length);
    return typeof tree === "string" && (later || slot.of.some((what) => this.names(what).includes(tree))) ? tree : this.fail(`The puzzle has no ${slot.of.filter((what) => what !== "field").join(" or ")} called ${quote(tree)}.`, path);
  }

  private names(what: Named): readonly string[] {
    const { layers, marks, sets } = this.puzzle;
    switch (what) {
      case "layer": return [...layers.keys()];
      case "mark": return [...marks.keys()];
      case "set": return [...sets.keys()];
      case "field": return [...sets.values()].flatMap((set) => [...set.fields]);
      case "rule": return this.drafts.flatMap((draft) => draft.name ?? []);
    }
  }

  /** `holds` needs a place of the kind that the other rule speaks about. */
  private readAsked([name, at]: readonly Part[], path: Path): boolean {
    const asked = this.drafts.find((draft) => draft.name === name)!;
    if (!this.asks.has(this.rule)) this.asks.set(this.rule, []);
    this.asks.get(this.rule)!.push({ to: name as string, path });
    if (asked.failed) return false;
    if (!asked.each) return at === undefined || this.fail(`'${asked.name}' speaks about the whole puzzle, not about one place.`, path) !== null;
    const about = asked.each.sort;
    if (at === undefined) return this.fail(`'${asked.name}' speaks about ${describe(about)}. Say for which one.`, path) !== null;
    const sort = (at as Node).sort;
    return ("kind" in sort && "kind" in about && sameKind(sort, about)) || this.fail(`'${asked.name}' speaks about ${describe(about)}, not about ${describe(sort)}.`, path) !== null;
  }

  /** A rule that asks about itself, directly or through others, has no meaning. */
  findCircles(): void {
    const indexOf = (name: string) => this.drafts.findIndex((draft) => draft.name === name);
    const reaches = (from: number, goal: number, seen: Set<number>): boolean => (this.asks.get(from) ?? []).some(({ to }) => {
      const next = indexOf(to);
      if (next === goal) return true;
      if (seen.has(next)) return false;
      seen.add(next);
      return reaches(next, goal, seen);
    });
    for (const [index, [first]] of this.asks) {
      if (reaches(index, index, new Set())) this.at(index).fail("This rule asks whether it holds itself.", first!.path);
    }
  }
}

function wanted(slot: Slot): string {
  switch (slot.is) {
    case "place": return "a place";
    case "places": return "places";
    case "number": return "a number";
    case "truth": return "a yes or no";
    case "value": return "a number or a yes or no";
    case "new": return "a new name";
    case "word": return `a ${slot.what}`;
    case "name": return `a ${slot.of.filter((what) => what !== "field").join(" or ")}`;
  }
}
