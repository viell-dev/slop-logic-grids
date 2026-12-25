/** What the ready-made rules mean to a person, for whoever tries all answers. The words of each are in `use`. */
import type { Tree } from "../../document/design";
import { runsIn } from "./marks";
import type { Entry, Sketch } from "./sketch";

type Blanks = Record<string, Tree>;
const WRITTEN: Entry[] = ["digits", "letters"];
const NAMED: Entry[] = [...WRITTEN, "paints", "symbols"];
const FILLED: Entry[] = ["paint", "star"];

const sum = (numbers: readonly number[]) => numbers.reduce((a, b) => a + b, 0);
const isEven = (number: number) => number % 2 === 0;
const areDistinct = (held: readonly number[]) => new Set(held).size === held.length;

/** Whether nothing stands in a cell that could hold something. */
const isEmpty = ({ empty }: Sketch, value: number) => value === empty;
/** Whether the player can leave one empty. A cell that isn't painted, or has no star, is no empty one. */
export const canStayEmpty = (sketch: Sketch) => NAMED.includes(sketch.entry) && sketch.can.some((value) => isEmpty(sketch, value));
export const leavesCellsEmpty = (sketch: Sketch) => canStayEmpty(sketch) || (NAMED.includes(sketch.entry) && sketch.blocked.size > 0);

/** What a rule about some cells reads: what they hold, or for a line whether it passes through them. */
export function reading(sketch: Sketch, cells: readonly number[]): { places: number[]; held: (values: readonly number[]) => number[] } {
  if (sketch.entry !== "line") return { places: [...cells], held: (values) => [...values] };
  const at = cells.map((cell) => sketch.board.inner.flatMap((side, i) => (side.cells.includes(cell) ? [i] : [])));
  const places = [...new Set(at.flat())];
  return { places, held: (values) => at.map((sides) => (sides.some((side) => values[places.indexOf(side)]) ? 1 : 0)) };
}

/** The two smallest numbers. */
function lowest({ can }: Sketch): Blanks {
  const one = Math.min(...can.filter((value) => value >= 0));
  return { one, other: one + 1 };
}

// ---- Rules about some cells ----------------------------------------------------------------------------------------------

export interface GroupRule {
  use: string;
  entries: Entry[];
  /** Whether the cells need an order, and whether it has to be clear where that begins. */
  order?: "any" | "told";
  /** Whether it makes sense where cells are left empty. */
  empty?: boolean;
  blanks?: (sketch: Sketch) => Blanks;
  /** Without a number: what has to hold. */
  holds?: (held: number[], blanks: Blanks) => boolean;
  /** With a number, and the blank that it goes into. */
  number?: { blank: string; of: (held: number[], blanks: Blanks) => number };
}

export const GROUP_RULES: GroupRule[] = [
  { use: "no repeats", entries: NAMED, empty: true, holds: areDistinct },
  { use: "all the same", entries: NAMED, empty: true, holds: (held) => new Set(held).size <= 1 },
  { use: "without a gap", entries: ["digits"], holds: (held) => areDistinct(held) && Math.max(...held) - Math.min(...held) === held.length - 1 },
  { use: "as often as", entries: ["digits"], empty: true, blanks: lowest, holds: (held, { one, other }) => held.filter((value) => value === one).length === held.filter((value) => value === other).length },
  { use: "so many in each", entries: FILLED, blanks: ({ dice }) => ({ number: dice.from(1, 2) }), holds: (held, { number }) => sum(held) === number },
  { use: "in order", entries: ["digits"], order: "told", blanks: ({ dice }) => ({ rise: dice.pick(["rise", "never fall"]) }),
    holds: (held, { rise }) => held.every((one, i) => !i || (rise === "rise" ? held[i - 1]! < one : held[i - 1]! <= one)) },
  { use: "far apart", entries: ["digits"], order: "any", blanks: () => ({ far: 2 }), holds: (held) => held.every((one, i) => !i || Math.abs(held[i - 1]! - one) >= 2) },
  { use: "between the ends", entries: ["digits"], order: "any", holds: (held) => {
    const [low, high] = [held[0]!, held.at(-1)!].sort((a, b) => a - b) as [number, number];
    return held.slice(1, -1).every((one) => low < one && one < high);
  } },
  { use: "same both ways", entries: WRITTEN, order: "any", holds: (held) => held.join() === held.toReversed().join() },
  { use: "first is the sum", entries: ["digits"], order: "told", holds: ([first, ...others]) => first === sum(others) },

  { use: "add up", entries: ["digits"], empty: true, number: { blank: "sum", of: sum } },
  { use: "multiply", entries: ["digits"], number: { blank: "product", of: (held) => held.reduce((a, b) => a * b, 1) } },
  { use: "count in it", entries: FILLED, number: { blank: "number", of: sum } },
  { use: "count the visits", entries: ["line"], number: { blank: "number", of: sum } },
  { use: "visible from the start", entries: ["digits"], order: "told", number: { blank: "number", of: (held) => held.filter((one, i) => held.slice(0, i).every((before) => before < one)).length } },
  { use: "sum between", entries: ["digits"], order: "any", blanks: lowest, number: { blank: "sum", of: (held, blanks) => sum(held.filter((_, i) => {
    const [before, after] = [held.slice(0, i), held.slice(i + 1)];
    const [one, other] = [blanks.one as number, blanks.other as number];
    return (before.includes(one) && after.includes(other)) || (before.includes(other) && after.includes(one));
  })) } },
];

export function claimFor(sketch: Sketch, rule: GroupRule, blanks: Blanks, cells: readonly number[], number: number | null): void {
  const { places, held } = reading(sketch, cells);
  sketch.claim(places, (values) => {
    const own = held(values);
    const some = rule.empty ? own.filter((value) => !isEmpty(sketch, value)) : own;
    return number === null ? rule.holds!(some, blanks) : rule.number!.of(some, blanks) === number;
  });
}
export function numberFor(sketch: Sketch, rule: GroupRule, blanks: Blanks, cells: readonly number[], answer: readonly number[]): number {
  const { places, held } = reading(sketch, cells);
  return rule.number!.of(held(places.map((place) => answer[place]!)).filter((value) => !rule.empty || !isEmpty(sketch, value)), blanks);
}

/** Every clue of a line is a run, in order, and there are no others. */
export const claimRuns = (sketch: Sketch, cells: readonly number[], answer: readonly number[]): void => {
  const told = JSON.stringify(runsIn(sketch, cells, cells.map((cell) => answer[cell]!)));
  sketch.claim(cells, (values) => JSON.stringify(runsIn(sketch, cells, values)) === told);
};

// ---- Rules about the whole answer ----------------------------------------------------------------------------------------

export interface WholeRule { use: string; entries: Entry[]; only?: "square"; full?: true; make: (sketch: Sketch) => { blanks?: Blanks; claim: () => void } | null }

/** All lines, or those of one family. */
function someLines(sketch: Sketch): { group?: Tree; lines: number[][] } {
  const { board, dice } = sketch;
  if (dice.chance(50)) return { lines: board.lines.map(({ cells }) => cells) };
  const { family } = dice.pick(board.lines);
  return { group: ["lines", family], lines: board.lines.filter((line) => line.family === family).map(({ cells }) => cells) };
}
function aboutLines(use: string, entries: Entry[]): WholeRule {
  const rule = GROUP_RULES.find((one) => one.use === use)!;
  return { use, entries, ...(!rule.empty && { full: true as const }), make: (sketch) => {
    const { group, lines } = someLines(sketch);
    const blanks = rule.blanks?.(sketch) ?? {};
    return { blanks: { ...blanks, ...(group !== undefined && { group }) }, claim: () => lines.forEach((cells) => claimFor(sketch, rule, blanks, cells, null)) };
  } };
}
/** Whether some of these are linked to all others. */
function inOnePiece<T>(some: readonly T[], linked: (a: T, b: T) => boolean): boolean {
  const left = new Set(some.slice(1));
  const found = some.slice(0, 1);
  for (const a of found) for (const b of [...left]) if (linked(a, b)) {
    left.delete(b);
    found.push(b);
  }
  return !left.size;
}
const TOUCH = ["by side", "by side or corner"] as const;

/** So many sides of a line meet at each of some places, which are the cells or the corners. */
function meets(sketch: Sketch, around: readonly number[][], allowed: readonly number[]): void {
  for (const sides of around) {
    sketch.claims.push({ cells: sides, holds: (values) => {
      const now = values.filter((value) => value === 1).length;
      return values.includes(undefined) ? now <= Math.max(...allowed) : allowed.includes(now);
    } });
  }
}
const cellsOf = (sketch: Sketch) => sketch.board.cells.map((_, cell) => sketch.board.inner.flatMap((side, i) => (side.cells.includes(cell) ? [i] : [])));
const cornersOf = (sketch: Sketch) => sketch.board.corners.map(({ ends: [corner], name }) =>
  sketch.board.sides.flatMap((side, i) => (side.name.split("/")[0] === name.split("/")[0] && side.ends.some((end) => end.join() === corner!.join()) ? [i] : [])));
/** The line isn't missing, and it is in one piece where its sides meet at some places. */
const isOneLine = (values: readonly number[], around: readonly number[][]): boolean => {
  const used = values.flatMap((value, side) => (value ? [side] : []));
  return used.length > 0 && inOnePiece(used, (a, b) => around.some((sides) => sides.includes(a) && sides.includes(b)));
};

/** The rules of which one is always there. */
export const LINES: WholeRule[] = [
  { use: "one loop", entries: ["line"], make: (sketch) => ({ claim: () => {
    const around = cellsOf(sketch);
    meets(sketch, around, [0, 2]);
    sketch.wholes.push((values) => isOneLine(values, around));
  } }) },
  { use: "one path", entries: ["line"], make: (sketch) => ({ claim: () => {
    const around = cellsOf(sketch);
    meets(sketch, around, [0, 1, 2]);
    sketch.wholes.push((values) => isOneLine(values, around) && around.filter((sides) => sum(sides.map((side) => values[side]!)) === 1).length === 2);
  } }) },
  { use: "one loop around cells", entries: ["loop"], make: (sketch) => ({ claim: () => {
    const around = cornersOf(sketch);
    meets(sketch, around, [0, 2]);
    sketch.wholes.push((values) => isOneLine(values, around));
  } }) },
];

/** The areas between the walls, and the one that each cell lies in. */
export function areasIn(sketch: Sketch, walls: readonly number[]): { areas: number[][]; of: (cell: number) => number[] } {
  const { board } = sketch;
  const open = new Set(board.inner.flatMap(({ cells: [a, b] }, i) => (walls[i] ? [] : [`${Math.min(a!, b!)} ${Math.max(a!, b!)}`])));
  const areas = board.parts(board.cells.map((_, i) => i), (a, b) => open.has(`${Math.min(a, b)} ${Math.max(a, b)}`));
  return { areas, of: (cell) => areas.find((cells) => cells.includes(cell))! };
}
/** No wall ends inside of an area. */
export function claimWalls(sketch: Sketch): void {
  sketch.wholes.push((walls) => {
    const { of } = areasIn(sketch, walls);
    return sketch.board.inner.every(({ cells: [a, b] }, i) => !walls[i] || of(a!) !== of(b!));
  });
}
const aboutAreas = (sketch: Sketch, holds: (areas: number[][], of: (cell: number) => number[]) => boolean) => (): void => {
  sketch.wholes.push((walls) => {
    const { areas, of } = areasIn(sketch, walls);
    return holds(areas, of);
  });
};

export const WHOLE_RULES: WholeRule[] = [
  aboutLines("no repeats", NAMED),
  aboutLines("as often as", ["digits"]),
  aboutLines("so many in each", FILLED),
  { use: "no repeats nearby", entries: NAMED, make: (sketch) => {
    const touch = sketch.dice.pick(TOUCH);
    return { blanks: { touch }, claim: () => eachPair(sketch, touch, (a, b) => a !== b || isEmpty(sketch, a)) };
  } },
  { use: "never three alike", entries: NAMED, only: "square", make: (sketch) => ({ claim: () => {
    for (const { cells } of sketch.board.lines) cells.forEach((cell, i) => {
      const three = cells.slice(i, i + 3);
      if (three.length < 3 || !sketch.board.bySide(cell, three[1]!) || !sketch.board.bySide(three[1]!, three[2]!)) return;
      sketch.claim(three, ([a, b, c]) => a !== b || b !== c || isEmpty(sketch, a!));
    });
  } }) },
  { use: "never touch", entries: FILLED, make: (sketch) => {
    const touch = sketch.dice.pick(TOUCH);
    return { blanks: { touch }, claim: () => eachPair(sketch, touch, (a, b) => !a || !b) };
  } },
  { use: "in one piece", entries: FILLED, make: (sketch) => {
    const which = sketch.dice.pick(["with", "without"]);
    return { blanks: { which }, claim: () => sketch.wholes.push((values) =>
      inOnePiece(values.flatMap((value, cell) => (value === (which === "with" ? 1 : 0) ? [cell] : [])), (a, b) => sketch.board.bySide(a, b))) };
  } },
  { use: "never all around a corner", entries: FILLED, make: (sketch) => {
    const have = sketch.dice.pick(["have", "lack"]);
    const inner = sketch.board.corners.filter(({ cells }) => cells.length === sketch.board.around);
    return inner.length ? { blanks: { have }, claim: () => inner.forEach(({ cells }) => sketch.claim(cells, (values) => values.includes(have === "have" ? 0 : 1))) } : null;
  } },
  { use: "passes", entries: ["line"], make: (sketch) => ({ claim: () => cellsOf(sketch).forEach((sides) => sketch.claim(sides, (values) => values.includes(1))) }) },
  { use: "every size", entries: ["walls"], make: (sketch) => {
    const size = sketch.dice.pick([2, 3, 4].filter((one) => sketch.board.cells.length % one === 0).concat(2));
    return { blanks: { size }, claim: aboutAreas(sketch, (areas) => areas.every(({ length }) => length === size)) };
  } },
  { use: "rectangles", entries: ["walls"], only: "square", make: (sketch) => ({ claim: aboutAreas(sketch, (areas) => areas.every((cells) => {
    const [xs, ys] = [0, 1].map((i) => new Set(cells.map((cell) => sketch.board.cells[cell]!.middle[i]))) as [Set<number>, Set<number>];
    return xs.size * ys.size === cells.length;
  })) }) },
  { use: "neighbours differ in size", entries: ["walls"], make: (sketch) => ({ claim: aboutAreas(sketch, (_, of) =>
    sketch.board.inner.every(({ cells: [a, b] }) => of(a!) === of(b!) || of(a!).length !== of(b!).length)) }) },
];

function eachPair(sketch: Sketch, touch: typeof TOUCH[number], holds: (a: number, b: number) => boolean): void {
  sketch.board.cells.forEach((_, cell) => sketch.board.touching(cell, touch).forEach((other) => {
    if (cell < other) sketch.claim([cell, other], ([a, b]) => holds(a!, b!));
  }));
}

// ---- Rules about marks on one place --------------------------------------------------------------------------------------

/** What has to hold at each of some places. */
export interface PlaceRule {
  use: string;
  entries: Entry[];
  only?: "square";
  blanks?: (sketch: Sketch) => Blanks;
  /** What the rule needs to know at a place, and whether it holds there. */
  at: (sketch: Sketch, place: number, blanks: Blanks) => { places: number[]; holds: (values: number[]) => boolean };
}

/** The two sides that the line takes at a cell. */
const passing = (sketch: Sketch, cell: number, line: readonly number[]) => sketch.board.inner.filter((side, i) => side.cells.includes(cell) && line[i]);
const turnsAt = (sketch: Sketch, cell: number, line: readonly number[]): boolean => {
  const others = passing(sketch, cell, line).map(({ cells }) => cells.find((one) => one !== cell)!);
  return others.length === 2 && !sketch.board.lines.some(({ cells }) => others.every((other) => cells.includes(other)) && cells.includes(cell));
};
const all = (sketch: Sketch) => sketch.places.map((_, place) => place);

export const IN_CELLS_RULES: PlaceRule[] = [
  { use: "even or odd", entries: ["digits"], blanks: ({ dice }) => ({ even: dice.pick(["even", "odd"]) }), at: (_, cell, { even }) => ({ places: [cell], holds: ([digit]) => isEven(digit!) === (even === "even") }) },
  { use: "passes", entries: ["line"], blanks: ({ dice }) => ({ passes: dice.pick(["passes through every", "never passes through a"]) }),
    at: (sketch, cell, { passes }) => ({ places: cellsOf(sketch)[cell]!, holds: (sides) => sides.includes(1) === (passes === "passes through every") }) },
  { use: "ends at", entries: ["line"], at: (sketch, cell) => ({ places: cellsOf(sketch)[cell]!, holds: (sides) => sum(sides) === 1 }) },
  { use: "turns or not", entries: ["line"], only: "square", blanks: ({ dice }) => ({ turns: dice.pick(["turns at", "goes straight through"]) }),
    at: (sketch, cell, { turns }) => ({ places: all(sketch), holds: (line) => passing(sketch, cell, line).length === 2 && turnsAt(sketch, cell, line) === (turns === "turns at") }) },
  { use: "turns beside", entries: ["line"], only: "square", blanks: ({ dice }) => ({ turns: dice.pick(["turns in at least one of", "goes straight through both of"]) }),
    at: (sketch, cell, { turns }) => ({ places: all(sketch), holds: (line) => {
      const beside = passing(sketch, cell, line).map(({ cells }) => cells.find((one) => one !== cell)!);
      const isStraight = (one: number) => passing(sketch, one, line).length === 2 && !turnsAt(sketch, one, line);
      return beside.length === 2 && (turns === "turns in at least one of" ? beside.some((one) => turnsAt(sketch, one, line)) : beside.every(isStraight));
    } }) },
];

/** Numbers that are about the cell, the side or the corner that they stand on. */
export interface NumberRule { use: string; entries: Entry[]; blanks?: (sketch: Sketch) => Blanks; places: (sketch: Sketch, place: number, blanks: Blanks) => number[]; of: (values: number[], sketch: Sketch, place: number) => number }

export const NUMBER_IN_CELLS_RULES: NumberRule[] = [
  { use: "count around", entries: FILLED, blanks: ({ dice }) => ({ touch: dice.pick(TOUCH) }), places: ({ board }, cell, { touch }) => board.touching(cell, touch as typeof TOUCH[number]), of: sum },
  { use: "cells in sight", entries: FILLED, places: all, of: (filled, { board }, cell) => 1 + sum(board.lines.filter(({ cells }) => cells.includes(cell)).flatMap(({ cells }) => {
    const at = cells.indexOf(cell);
    return [cells.slice(at), cells.slice(0, at + 1).reverse()].map((ray) => {
      const end = ray.findIndex((one, i) => i > 0 && (filled[one] === 1 || !board.bySide(one, ray[i - 1]!)));
      return (end < 0 ? ray.length : end) - 1;
    });
  })) },
  { use: "count the sides", entries: ["loop"], places: ({ board }, cell) => board.sides.flatMap((side, i) => (side.cells.includes(cell) ? [i] : [])), of: sum },
  { use: "size of the area", entries: ["walls"], places: all, of: (walls, sketch, cell) => areasIn(sketch, walls).of(cell).length },
];
/** A number between cells tells their sum, or how many of them hold something. */
export const NUMBER_BETWEEN_RULES = [{ use: "add up around", entries: ["digits"] as Entry[] }, { use: "count beside", entries: FILLED }];

// ---- Rules about the two cells at a side ---------------------------------------------------------------------------------

export interface PairRule { use: string; blanks: (sketch: Sketch) => Blanks; everywhere?: true; holds: (a: number, b: number, blanks: Blanks) => boolean }
export const PAIR_RULES: PairRule[] = [
  { use: "differ by", blanks: ({ dice }) => ({ difference: dice.from(1, 2) }), everywhere: true, holds: (a, b, { difference }) => Math.abs(a - b) === difference },
  { use: "at least apart", blanks: () => ({ far: 2 }), holds: (a, b) => Math.abs(a - b) >= 2 },
  { use: "so many times", blanks: () => ({ times: 2 }), everywhere: true, holds: (a, b) => a === 2 * b || b === 2 * a },
  { use: "two add up", blanks: ({ dice }) => ({ sum: dice.from(3, 5) }), everywhere: true, holds: (a, b, { sum }) => a + b === sum },
];
