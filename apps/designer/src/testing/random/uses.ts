/** What each sort of mark can be drawn for: a rule, the marks that go with it, and what they mean for the answers. */
import type { Kind } from "./board";
import {
  blockLook, cellMarks, clueRuns, clues, GROUPS, NUMBERED, NUMBERS_BETWEEN, NUMBERS_IN_CELLS, numbersBetween, longStarts, ON_SIDES, POINTING, RUNS, signedAreas, type Shown,
} from "./marks";
import {
  areasIn, claimFor, claimRuns, canStayEmpty, GROUP_RULES, IN_CELLS_RULES, NUMBER_BETWEEN_RULES, NUMBER_IN_CELLS_RULES, numberFor, PAIR_RULES, type GroupRule,
} from "./rules";
import { Crowded, type Entry, type Sketch, type Told } from "./sketch";

/**
 * One rule for one sort of mark. `draw` does all of it, and tells whether there was something to draw. `seen` is the answer
 * that the marks tell about. What is `early` is drawn before there is one.
 */
export interface Use { entries: Entry[]; only?: Kind; blocked?: true; early?: true; empty?: true; draw: (sketch: Sketch, seen: readonly number[]) => boolean }

function tell(sketch: Sketch, use: string, { about, subject }: Shown, more: Omit<Told, "use" | "about" | "subject"> = {}): true {
  sketch.told.push({ use, about, ...(subject !== undefined && { subject }), ...more });
  return true;
}
const at = (places: readonly number[], values: readonly number[]) => places.map((place) => values[place]!);

// ---- Marks on one place --------------------------------------------------------------------------------------------------

const inCells = (sort: string): Use[] => [
  ...IN_CELLS_RULES.map(({ use, entries, only, blanks, at: about }): Use => ({ entries, ...(only && { only }), draw: (sketch, seen) => {
    const said = blanks?.(sketch) ?? {};
    const right = sketch.board.cells.map((_, cell) => ({ cell, ...about(sketch, cell, said) })).filter(({ places, holds }) => holds(at(places, seen)));
    const some = sketch.some(right);
    const shown = some.length ? cellMarks[sort]!(sketch, some.map(({ cell }) => cell)) : null;
    if (!shown) return false;
    for (const { places, holds } of some) sketch.claim(places, holds);
    return tell(sketch, use, shown, { blanks: said });
  } })),
  { entries: ["walls"], draw: (sketch, seen) => {
    const marked = areasIn(sketch, seen).areas.map((cells) => sketch.dice.pick(cells));
    const shown = cellMarks[sort]!(sketch, marked);
    if (!shown) return false;
    sketch.wholes.push((walls) => areasIn(sketch, walls).areas.every((cells) => cells.filter((cell) => marked.includes(cell)).length === 1));
    return tell(sketch, "one in each", shown);
  } },
];

const numbersInCells = (sort: string): Use[] => NUMBER_IN_CELLS_RULES.map(({ use, entries, blanks, places, of }): Use => ({ entries, draw: (sketch, seen) => {
  const said = blanks?.(sketch) ?? {};
  const some = sketch.some(sketch.board.cells.map((_, cell) => cell), 5).map((cell) => {
    const around = places(sketch, cell, said);
    return { cell, around, number: of(at(around, seen), sketch, cell) };
  });
  const shown = NUMBERS_IN_CELLS[sort]!(sketch, new Map(some.map(({ cell, number }) => [cell, number])));
  if (!shown) return false;
  for (const { cell, around, number } of some) sketch.claim(around, (values) => of(values, sketch, cell) === number);
  return tell(sketch, use, shown, { blanks: said });
} }));

const numbersOnPlaces = (sort: keyof typeof NUMBERS_BETWEEN): Use[] => NUMBER_BETWEEN_RULES.map(({ use, entries }): Use => ({ entries, draw: (sketch, seen) => {
  const some = sketch.some(NUMBERS_BETWEEN[sort](sketch), 4).map(({ name, cells }) => ({ name, cells, number: at(cells, seen).reduce((a, b) => a + b, 0) }));
  for (const { cells, number } of some) sketch.claim(cells, (values) => values.reduce((a, b) => a + b, 0) === number);
  return tell(sketch, use, numbersBetween(sketch, new Map(some.map(({ name, number }) => [name, number]))));
} }));

// ---- Marks on sides ------------------------------------------------------------------------------------------------------

const onSides = (sort: string): Use[] => [
  ...PAIR_RULES.map(({ use, blanks, everywhere, holds }): Use => ({ entries: ["digits"], draw: (sketch, seen) => {
    const said = blanks(sketch);
    const right = sketch.board.inner.filter(({ cells: [a, b] }) => holds(seen[a!]!, seen[b!]!, said));
    const isEverywhere = !!everywhere && sketch.dice.chance(50);
    const some = isEverywhere ? right : sketch.some(right);
    const shown = some.length ? ON_SIDES[sort]!(sketch, some.map(({ name }) => name)) : null;
    if (!shown) return false;
    for (const side of isEverywhere ? sketch.board.inner : some) sketch.claim(side.cells, ([a, b]) => holds(a!, b!, said) === some.includes(side));
    return tell(sketch, use, shown, { blanks: { ...said, ...(isEverywhere && { where: "exactly where" }) } });
  } })),
  { entries: ["line", "loop"], draw: (sketch, seen) => {
    const some = sketch.some(sketch.places.flatMap((_, side) => (seen[side] ? [] : [side])));
    const shown = some.length ? ON_SIDES[sort]!(sketch, some.map((side) => sketch.places[side]!)) : null;
    if (!shown) return false;
    for (const side of some) sketch.claim([side], ([value]) => !value);
    return tell(sketch, "never uses", shown);
  } },
  { entries: ["walls"], draw: (sketch, seen) => {
    const { board, dice } = sketch;
    const have = dice.pick(["have the same shape", "have different shapes"]);
    const how = dice.pick(["turned or flipped", "turned", "moved"] as const);
    const holds = (walls: readonly number[], [a, b]: number[]) => {
      const { of } = areasIn(sketch, walls);
      const [one, other] = [of(a!), of(b!)];
      if (one === other) return false;
      return board.forms(one, how).has(board.form(other)) === (have === "have the same shape");
    };
    const some = sketch.some(board.inner.filter(({ cells }) => holds(seen, cells)));
    const shown = some.length ? ON_SIDES[sort]!(sketch, some.map(({ name }) => name)) : null;
    if (!shown) return false;
    sketch.wholes.push((walls) => some.every(({ cells }) => holds(walls, cells)));
    return tell(sketch, "shapes on both sides", shown, { blanks: { have, how } });
  } },
];

const pointing = (sort: string): Use[] => [{ entries: ["digits"], draw: (sketch, seen) => {
  const smaller = sketch.dice.pick(["smaller", "larger"]);
  const some = sketch.some(sketch.board.inner.filter(({ cells: [a, b] }) => seen[a!] !== seen[b!])).map(({ name, cells }) => {
    const [low, high] = cells.toSorted((a, b) => seen[a]! - seen[b]!) as [number, number];
    return { name, from: smaller === "smaller" ? high : low, to: smaller === "smaller" ? low : high };
  });
  if (!some.length) return false;
  for (const { from, to } of some) sketch.claim([from, to], ([a, b]) => (smaller === "smaller" ? a! > b! : a! < b!));
  return tell(sketch, "points to", POINTING[sort]!(sketch, some.map(({ name, from, to }) => [name, sketch.board.angle(from, to)] as const)), { blanks: { smaller } });
} }];

// ---- Marks for several cells ---------------------------------------------------------------------------------------------

const allows = (rule: GroupRule, isOrdered: boolean, isAlike: boolean) => !rule.order || (isOrdered && (rule.order === "any" || !isAlike));

const groups = (sort: string): Use[] => GROUP_RULES.filter((rule) => rule.holds && allows(rule, sort.startsWith("line") && sort !== "line with branches", sort === "line"))
  .map((rule): Use => ({ entries: rule.entries, early: true, ...(rule.empty && { empty: true }), draw: (sketch) => {
    const shown = GROUPS[sort]!(sketch);
    if (!shown) return false;
    const blanks = rule.blanks?.(sketch) ?? {};
    for (const cells of shown.groups) claimFor(sketch, rule, blanks, cells, null);
    return tell(sketch, rule.use, shown, { blanks });
  } }));

/** A text with more digits is no number for a rule. */
const LARGEST = 999_999;
/** A kind of number. Once all marks are there, `tell` says what the written ones mean. */
function numbering(sketch: Sketch, rule: GroupRule, seen: readonly number[]) {
  const blanks = rule.blanks?.(sketch) ?? {};
  const written: { cells: number[]; number: number }[] = [];
  return {
    numberOf: (cells: number[]) => {
      const number = numberFor(sketch, rule, blanks, cells, seen);
      if (number > LARGEST) throw new Crowded();
      written.push({ cells, number });
      return number;
    },
    tell: (shown: Shown, more: Omit<Told, "use" | "about" | "subject"> = {}) => {
      for (const { cells, number } of written) claimFor(sketch, rule, blanks, cells, number);
      return tell(sketch, rule.use, shown, { blanks, offered: { [rule.number!.blank]: "number" }, ...more });
    },
  };
}

const BESIDE = ["clue at a line", "clue for the first cells"];
const SIGNS: Partial<Record<string, string>> = { "add up": "+", "multiply": "×" };
const numbered = (sort: string): Use[] => GROUP_RULES.filter((rule) => rule.number && allows(rule, BESIDE.includes(sort), false)).map((rule): Use => ({
  entries: rule.entries, ...(rule.empty && { empty: true }), ...(sort === "number before the cells" && { blocked: true }), draw: (sketch, seen) => {
    const kind = numbering(sketch, rule, seen);
    const shown = NUMBERED[sort]!(sketch, kind.numberOf, sketch.dice.chance(40) ? SIGNS[rule.use] ?? "" : "");
    return !!shown && kind.tell(shown);
  },
}));

/** Clues at two sides of the grid look the same, and mean different things. */
const cluesApart: Use = { entries: ["digits"], draw: (sketch, seen) => {
  const kinds = sketch.some(GROUP_RULES.filter(({ entries, number }) => number && entries.includes("digits")), 2, 2).map((rule) => numbering(sketch, rule, seen));
  const shown = clues(sketch, "line", kinds.map(({ numberOf }) => numberOf), "");
  return !!shown && shown.every((one, i) => kinds[i]!.tell(one, { isApart: true }));
} };

const areasApart: Use = { entries: ["digits"], draw: (sketch, seen) => {
  const kinds = GROUP_RULES.filter(({ use }) => use in SIGNS).map((rule) => ({ sign: SIGNS[rule.use]!, ...numbering(sketch, rule, seen) }));
  const shown = signedAreas(sketch, kinds.map(({ numberOf }) => numberOf), kinds.map(({ sign }) => sign));
  return !!shown && shown.every((one, i) => kinds[i]!.tell(one));
} };

const longStart: Use = { entries: ["digits"], early: true, draw: (sketch) => {
  const shown = longStarts(sketch);
  if (!shown) return false;
  // The cells of a board are counted as one reads, and so are the digits of the number.
  for (const cells of shown.groups) sketch.claim(cells, ([a, b, ...others]) => (cells[0]! < cells[1]! ? 10 * a! + b! : 10 * b! + a!) === others.reduce((sum, one) => sum + one, 0));
  return tell(sketch, "start is the sum", shown);
} };

// ---- Clues that count runs -----------------------------------------------------------------------------------------------

const lengths = (sort: typeof RUNS[number], isBare: boolean): Use => {
  const isPainted = sort === "painted clue";
  return { entries: isPainted ? ["paints"] : ["paint", "star"], empty: true, draw: (sketch, seen) => {
    const shown = clueRuns(sketch, sort, seen);
    if (!shown || (isBare && (!shown.bare.length || (isPainted && !canStayEmpty(sketch))))) return false;
    for (const cells of shown.told) claimRuns(sketch, cells, seen);
    tell(sketch, isPainted ? "coloured runs" : "runs", shown);
    if (!isBare) return true;
    for (const cells of shown.bare) sketch.claim(cells, (values) => values.every((value) => !value));
    return tell(sketch, isPainted ? "nothing in it" : "none in it", shown, { bare: true });
  } };
};

// ---- The shape of an area ------------------------------------------------------------------------------------------------

const shapeInCell: Use = { entries: ["walls"], only: "square", draw: (sketch, seen) => {
  const { board, dice } = sketch;
  const how = dice.pick(["turned or flipped", "turned", "moved"] as const);
  const area = dice.pick(areasIn(sketch, seen).areas);
  // The block that is drawn is the area in another form. As a mark it can be turned once more.
  let block = area.map((cell) => board.cells[cell]!.corners[0]!).map(([x, y]) => [x, y] as [number, number]);
  const quarter = () => { block = block.map(([x, y]) => [-y, x]); };
  if (how === "turned or flipped" && dice.chance(50)) block = block.map(([x, y]) => [y, x]);
  if (how !== "moved") for (let n = dice.from(0, 3); n > 0; n--) quarter();
  const turns = dice.from(0, 3);
  for (let n = turns; n < 4; n++) quarter();
  const [left, top] = [0, 1].map((i) => Math.min(...block.map((cell) => cell[i]!))) as [number, number];
  const shape = blockLook(block.map(([x, y]): [number, number] => [x - left, y - top]).sort((a, b) => a[1] - b[1] || a[0] - b[0]));
  const forms = board.forms(area, how);
  const alike = areasIn(sketch, seen).areas.filter((cells) => forms.has(board.form(cells)));
  const some = sketch.some(alike).map((cells) => dice.pick(cells));
  if (!some.length) return false;
  const symbol = sketch.symbol(sketch.ink(), shape, 90 * turns);
  const about = some.map((cell) => sketch.put("symbol", board.cells[cell]!.name, symbol))[0]!;
  sketch.wholes.push((walls) => some.every((cell) => forms.has(board.form(areasIn(sketch, walls).of(cell)))));
  return tell(sketch, "shape of the area", { about }, { blanks: { how } });
} };

const each = (sorts: object, uses: (sort: string) => Use[]) => Object.keys(sorts).map((sort) => [sort, uses(sort)] as const);
/** Every sort of mark that a rule can read, and all that it can be drawn for. */
export const USES: Record<string, Use[]> = Object.fromEntries([
  ...each(cellMarks, inCells), ...each(NUMBERS_IN_CELLS, numbersInCells), ...each(NUMBERS_BETWEEN, (sort) => numbersOnPlaces(sort as keyof typeof NUMBERS_BETWEEN)),
  ...each(ON_SIDES, onSides), ...each(POINTING, pointing), ...each(GROUPS, groups), ...each(NUMBERED, numbered), ["line with a long start", [longStart]],
  ["clues that differ by side", [cluesApart]], ["areas that differ by sign", [areasApart]],
  ...RUNS.map((sort) => [sort, [lengths(sort, false)]] as const), ["line without a clue", RUNS.map((sort) => lengths(sort, true))], ["shape in a cell", [shapeInCell]],
]);
