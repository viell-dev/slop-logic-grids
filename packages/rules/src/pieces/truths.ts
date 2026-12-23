import type { Piece } from "../form/piece";
import { TRUTH, describe, sameKind } from "../form/sort";
import type { Comparison } from "../walk/mode";
import { bind, has, name, tree, word } from "../walk/walker";
import { among, fieldOwners, isField, many, named, newName, number, optional, place, placeSort, sortOf, truth, value } from "./slots";

const COMPARISONS: Readonly<Record<Comparison, string>> = {
  "=": "is", "!=": "is not", "<": "is less than", "<=": "is at most", ">": "is more than", ">=": "is at least",
};

export const TRUTHS: readonly Piece[] = [
  ...(Object.keys(COMPARISONS) as Comparison[]).map((op): Piece => ({
    name: op,
    takes: [value, value],
    gives([a, b]) {
      const [left, right] = [sortOf(a)!, sortOf(b)!];
      if (left.is === "truth" && right.is === "truth" && op !== "=" && op !== "!=") return "A yes or no is neither more nor less than another. Compare them with = or !=.";
      return TRUTH;
    },
    say: `{0} ${COMPARISONS[op]} {1}`,
    mean(walker, node, env) {
      const { mode } = walker;
      const [left, right] = [tree(node, 0), tree(node, 1)];
      if (left.sort.is === "truth" && right.sort.is === "truth") {
        const same = mode.same(walker.truth(left, env), walker.truth(right, env));
        return { is: "truth", truth: op === "=" ? same : mode.not(same) };
      }
      return { is: "truth", truth: mode.compare(op, walker.number(left, env), walker.number(right, env)) };
    },
  })),
  ...(["and", "or"] as const).map((op): Piece => ({
    name: op,
    takes: [truth, many(truth)],
    gives: () => TRUTH,
    say: `{0} ${op} {1}`,
    mean(walker, node, env, way) {
      const { mode } = walker;
      const list = [];
      for (let k = 0; k < node.parts.length; k += 1) {
        const part = walker.truth(tree(node, k), env, way);
        // What settles it ends it at once, and nothing is asked of the parts behind.
        if (mode.known(part) === (op === "or")) return { is: "truth", truth: part };
        list.push(part);
      }
      return { is: "truth", truth: mode[op](list) };
    },
  })),
  {
    name: "not",
    takes: [truth],
    gives: () => TRUTH,
    say: "not: {0}",
    mean: (walker, node, env, way) => ({ is: "truth", truth: walker.mode.not(walker.truth(tree(node, 0), env, way === 0 ? 0 : (-way as 1 | -1))) }),
  },
  {
    name: "if",
    takes: [truth, truth],
    gives: () => TRUTH,
    say: "if {0} then {1}",
    mean(walker, node, env, way) {
      const { mode } = walker;
      const when = walker.truth(tree(node, 0), env, way === 0 ? 0 : (-way as 1 | -1));
      if (mode.known(when) === false) return { is: "truth", truth: mode.truth(true) };
      return { is: "truth", truth: mode.or([mode.not(when), walker.truth(tree(node, 1), env, way)]) };
    },
  },
  ...(["all", "some"] as const).map((which): Piece => ({
    name: which,
    takes: [newName(1), among, truth],
    gives: () => TRUTH,
    say: which === "all" ? "for every {0} in {1}: {2}" : "for at least one {0} in {1}: {2}",
    mean(walker, node, env, way) {
      const { mode } = walker;
      const list = walker.each(tree(node, 1), name(node, 0), env, ({ on }, inside) => {
        const holds = walker.truth(tree(node, 2), inside, way);
        return which === "all" ? mode.or([mode.not(on), holds]) : mode.and([on, holds]);
      });
      return { is: "truth", truth: which === "all" ? mode.and(list) : mode.or(list) };
    },
  })),
  {
    name: "distinct",
    takes: [newName(1), among, number],
    gives: () => TRUTH,
    say: "{2} differs for all {0} in {1}",
    mean(walker, node, env) {
      const list = walker.each(tree(node, 1), name(node, 0), env, ({ on }, inside) => ({ on, is: walker.number(tree(node, 2), inside) }));
      return { is: "truth", truth: walker.mode.distinct(list) };
    },
  },
  {
    name: "connected",
    takes: [newName(1), among, optional(truth)],
    gives([, among]) {
      const { kind } = placeSort(among);
      return kind === "cell" || kind === "side" || kind === "corner" ? TRUTH : `Only cells, sides and corners can hang together, not ${describe({ is: "places", kind })}.`;
    },
    say: "all {0} in {1}{2: where } hang together",
    mean(walker, node, env, way) {
      const { mode, puzzle: { grid } } = walker;
      const list = walker.each(tree(node, 1), name(node, 0), env, ({ place: at, on }, inside) => (
        { at, on: has(node, 2) ? mode.and([on, walker.truth(tree(node, 2), inside)]) : on }));
      const position = new Map(list.map(({ at }, k) => [at.index, k]));
      const links: [number, number][] = [];
      list.forEach(({ at }, k) => {
        if (at.kind !== "cell" && at.kind !== "side" && at.kind !== "corner") throw new Error(`A ${at.kind} cannot hang together with others.`);
        for (const other of grid.at[at.kind][at.kind][at.index]!) {
          const to = position.get(other);
          if (to !== undefined && to > k) links.push([k, to]);
        }
      });
      return { is: "truth", truth: mode.connected(list.map(({ on }) => on), links, way) };
    },
  },
  {
    name: "has",
    takes: [named("layer", "mark", "field"), place],
    gives([of, at], puzzle) {
      if (isField(of, at, puzzle)) return TRUTH;
      const layer = puzzle.layers.get(of as string);
      const on = (layer ?? puzzle.marks.get(of as string))?.on;
      if (!on) return `'${of as string}' is written on ${fieldOwners(of as string, puzzle)}, not on ${describe(placeSort(at))}.`;
      if (!sameKind(placeSort(at), on)) return `'${of as string}' lies on ${describe({ ...on, is: "places" })}, not on ${describe(placeSort(at))}.`;
      return layer?.values === null ? `'${of as string}' is a yes or no already. Use 'value'.` : TRUTH;
    },
    say: "{1} has a {0}",
    mean(walker, node, env) {
      const { puzzle, mode } = walker;
      const at = walker.place(tree(node, 1), env);
      if (at.fields && word(node, 0) in at.fields) return { is: "truth", truth: mode.truth(true) };
      const layer = puzzle.layers.get(word(node, 0));
      if (!layer) return { is: "truth", truth: mode.truth(puzzle.marks.get(word(node, 0))?.at.has(at.index) ?? false) };
      const held = mode.value(layer, at);
      if (!("number" in held)) throw new Error("Expected a layer of numbers.");
      return { is: "truth", truth: mode.isThere(held.number) };
    },
  },
  {
    name: "holds",
    takes: [named("rule"), optional(place)],
    // The reader has compared the place with those that the rule speaks about.
    gives: () => TRUTH,
    say: "'{0}' holds{1: for }",
    mean(walker, node, env) {
      const rule = walker.puzzle.rules.find((one) => one.name === word(node, 0))!;
      const inside = rule.each ? bind([], 0, { is: "place", place: walker.place(tree(node, 1), env) }) : [];
      return { is: "truth", truth: walker.truth(rule.must, inside as typeof env) };
    },
  },
];
