import type { Piece } from "../form/piece";
import type { Place } from "../form/puzzle";
import { NUMBER, TRUTH, describe, sameKind } from "../form/sort";
import { has, name, tree, word } from "../walk/walker";
import { among, fieldOwners, isField, many, named, newName, number, optional, place, placeSort, truth } from "./slots";

/** Goes through places and gives a number for each. */
const over = [newName(1), among, number];

export const NUMBERS: readonly Piece[] = [
  {
    name: "value",
    takes: [named("layer", "mark", "field"), optional(place)],
    gives([of, at], puzzle) {
      if (isField(of, at, puzzle)) return NUMBER;
      const layer = puzzle.layers.get(of as string);
      const mark = puzzle.marks.get(of as string);
      const on = (layer ?? mark)?.on;
      if (!on) return `'${of as string}' is written on ${fieldOwners(of as string, puzzle)}, not on ${at === undefined ? "the puzzle" : describe(placeSort(at))}.`;
      if (at === undefined) {
        if (on.kind !== "puzzle") return `'${of as string}' lies on ${describe({ ...on, is: "places" })}. Say on which one.`;
      } else if (!sameKind(placeSort(at), on)) return `'${of as string}' lies on ${describe({ ...on, is: "places" })}, not on ${describe(placeSort(at))}.`;
      if (mark && !mark.numbered) return `'${of as string}' is a mark without a number. Use 'has' to ask whether it is there.`;
      return layer?.values === null ? TRUTH : NUMBER;
    },
    say: "the {0}{1: of }",
    mean(walker, node, env) {
      const { puzzle, mode } = walker;
      const at: Place = has(node, 1) ? walker.place(tree(node, 1), env) : puzzle.places.puzzle;
      if (at.fields && word(node, 0) in at.fields) return { is: "number", number: mode.number(at.fields[word(node, 0)]!) };
      const layer = puzzle.layers.get(word(node, 0));
      if (!layer) return { is: "number", number: mode.number(puzzle.marks.get(word(node, 0))?.at.get(at.index) ?? null) };
      const value = mode.value(layer, at);
      return "truth" in value ? { is: "truth", truth: value.truth } : { is: "number", number: value.number };
    },
  },
  {
    name: "count",
    takes: [newName(1), among, optional(truth)],
    gives: () => NUMBER,
    say: "the number of {0} in {1}{2: where }",
    mean(walker, node, env) {
      const { mode } = walker;
      const list = walker.each(tree(node, 1), name(node, 0), env, ({ on }, inside) => ({
        on: mode.truth(true), times: 1, is: mode.asNumber(has(node, 2) ? mode.and([on, walker.truth(tree(node, 2), inside)]) : on),
      }));
      return { is: "number", number: mode.total(list) };
    },
  },
  {
    name: "sum",
    takes: over,
    gives: () => NUMBER,
    say: "the sum of {2} over {0} in {1}",
    mean(walker, node, env) {
      const list = walker.each(tree(node, 1), name(node, 0), env, ({ on }, inside) => ({ on, times: 1, is: walker.number(tree(node, 2), inside) }));
      return { is: "number", number: walker.mode.total(list) };
    },
  },
  ...(["least", "most"] as const).map((which): Piece => ({
    name: which,
    takes: over,
    gives: () => NUMBER,
    say: `the ${which === "least" ? "smallest" : "largest"} {2} over {0} in {1}`,
    mean(walker, node, env) {
      const list = walker.each(tree(node, 1), name(node, 0), env, ({ on }, inside) => ({ on, is: walker.number(tree(node, 2), inside) }));
      return { is: "number", number: walker.mode.extreme(which, list) };
    },
  })),
  {
    name: "+",
    takes: [number, many(number)],
    gives: () => NUMBER,
    say: "{0} plus {1}",
    mean(walker, node, env) {
      const list = node.parts.map((_, k) => ({ on: walker.mode.truth(true), times: 1, is: walker.number(tree(node, k), env) }));
      return { is: "number", number: walker.mode.total(list) };
    },
  },
  {
    name: "-",
    takes: [number, number],
    gives: () => NUMBER,
    say: "{0} minus {1}",
    mean(walker, node, env) {
      const on = walker.mode.truth(true);
      const [from, away] = [walker.number(tree(node, 0), env), walker.number(tree(node, 1), env)];
      return { is: "number", number: walker.mode.total([{ on, times: 1, is: from }, { on, times: -1, is: away }]) };
    },
  },
  {
    name: "*",
    takes: [number, number],
    gives: () => NUMBER,
    say: "{0} times {1}",
    mean: (walker, node, env) => (
      { is: "number", number: walker.mode.times(walker.number(tree(node, 0), env), walker.number(tree(node, 1), env)) }),
  },
];
