import type { Piece } from "../form/piece.ts";
import type { Place, Puzzle } from "../form/puzzle.ts";
import type { PlaceKind } from "../form/sort.ts";
import { SPOTS, type Spot } from "../grids/grid.ts";
import { bind, name, tree, word as wordAt } from "../walk/walker.ts";
import { among, named, newName, optional, place, placeSort, truth, word } from "./slots.ts";

/** `inner` leaves out the sides and corners on the rim. */
const KINDS = [...SPOTS, "inner side", "inner corner"];
const isSpot = (kind: PlaceKind): kind is Spot => (SPOTS as readonly string[]).includes(kind);
const readKind = (words: string) => {
  const inner = words.startsWith("inner ");
  return { inner, spot: (inner ? words.slice("inner ".length) : words) as Spot };
};
const only = (puzzle: Puzzle, words: string, list: readonly Place[]) => {
  const { inner, spot } = readKind(words);
  return inner ? list.filter((one) => puzzle.grid.inner[spot][one.index]) : list;
};

/** Whether such a place has places of that kind lying at it. */
function has(kind: PlaceKind, of: string | undefined, spot: Spot, puzzle: Puzzle): boolean {
  if (kind === "line") return spot === "cell";
  return kind === "item" ? puzzle.sets.get(of!)!.items.every((item) => item.holds?.[spot]) : isSpot(kind);
}

export const PLACES: readonly Piece[] = [
  {
    name: "every",
    takes: [word("kind of place", [...KINDS, "direction"])],
    gives: ([kind]) => ({ is: "places", kind: readKind(kind as string).spot }),
    say: "every {0}",
    mean({ puzzle, mode }, node) {
      const kind = wordAt(node, 0);
      const list = only(puzzle, kind, puzzle.places[readKind(kind).spot]);
      return { is: "places", places: list.map((one) => ({ place: one, on: mode.truth(true) })) };
    },
  },
  {
    name: "lines",
    takes: [word("kind of line", ({ grid }) => [...grid.families, "any"])],
    gives: () => ({ is: "places", kind: "line" }),
    say: "every line ({0})",
    mean({ puzzle, mode }, node) {
      const family = wordAt(node, 0);
      const list = puzzle.places.line.filter((line) => family === "any" || puzzle.grid.lines[line.index]!.family === family);
      return { is: "places", places: list.map((one) => ({ place: one, on: mode.truth(true) })) };
    },
  },
  {
    name: "given",
    takes: [named("mark", "set")],
    gives: ([of], puzzle) => ({ ...(puzzle.marks.get(of as string)?.on ?? { kind: "item", of: of as string }), is: "places" }),
    say: "every {0}",
    mean({ puzzle, mode }, node) {
      const list = puzzle.marks.get(wordAt(node, 0))?.places ?? puzzle.sets.get(wordAt(node, 0))!.items;
      return { is: "places", places: list.map((one) => ({ place: one, on: mode.truth(true) })) };
    },
  },
  {
    name: "at",
    takes: [place, word("kind of place", KINDS), optional(word("way to touch", ["by side or corner", "only by corner"]))],
    gives([from, kind, how], puzzle) {
      const sort = placeSort(from);
      const { spot } = readKind(kind as string);
      if (!has(sort.kind, sort.of, spot, puzzle)) return `A ${sort.of ?? sort.kind} has no ${spot}s.`;
      if (how !== undefined && !(sort.kind === "cell" && spot === "cell")) return `'${how as string}' only goes with the cells at a cell.`;
      return { is: "places", kind: spot };
    },
    say: "the {1}s at {0}{2:, }",
    mean(walker, node, env) {
      const { puzzle: { grid, places }, puzzle, mode } = walker;
      const from = walker.place(tree(node, 0), env);
      const { spot } = readKind(wordAt(node, 1));
      const numbers = () => {
        const beside = grid.at[from.kind as Spot][spot][from.index]!;
        if (node.parts[2] === undefined) return beside;
        const near = grid.near[from.index]!;
        return node.parts[2] === "only by corner" ? near.filter((cell) => !beside.includes(cell)) : near;
      };
      const list = from.holds?.[spot] ?? numbers().map((i) => places[spot][i]!);
      return { is: "places", places: only(puzzle, wordAt(node, 1), list).map((one) => ({ place: one, on: mode.truth(true) })) };
    },
  },
  {
    name: "where",
    takes: [newName(1), among, truth],
    gives: ([, from]) => ({ ...placeSort(from), is: "places" }),
    say: "those {0} of {1} where {2}",
    mean(walker, node, env) {
      const places = walker.places(tree(node, 1), env).map((member) => {
        const inside = bind(env, name(node, 0), { is: "place", place: member.place });
        return { place: member.place, on: walker.mode.and([member.on, walker.truth(tree(node, 2), inside)]) };
      });
      return { is: "places", places };
    },
  },
];
