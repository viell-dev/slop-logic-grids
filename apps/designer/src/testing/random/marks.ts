/**
 * All the ways to show something with marks, and what each of them means to a person who reads it. Nothing here asks the
 * designer how it reads them, as that is what is tested.
 */
import type { ClueBlock, Design, GridEntry, LineEnd, Mark, SymbolLook } from "../../document/design";
import { DesignDocument } from "../../document/document";
import type { ClueLattice } from "../../geometry/clues";
import type { Subject } from "../../meaning/sight";
import { PAINTS, type Entry, type Sketch } from "./sketch";

/** One of some marks of a sort, and what the author has to say about them if they could mean something else. */
export interface Shown { about: string; subject?: Subject }
/** Marks that stand for some cells each. */
export interface Groups extends Shown { groups: number[][] }

/** Whether a text in a cell would be a digit or a letter of the answer. */
const isWritten = (entry: Entry) => entry === "digits" || entry === "letters";

const slicesOf = (sketch: Sketch) => (sketch.board.kind === "square" ? 8 : 6);
const at = (sketch: Sketch, cell: number, letter: string, behind = "") => sketch.board.cells[cell]!.name.replace("/f:", `/${letter}:`) + behind;
const spot = (sketch: Sketch, cell: number) => at(sketch, cell, "f", `#${sketch.dice.from(0, slicesOf(sketch) - 1)}`);
const half = (sketch: Sketch, cell: number) => {
  const first = sketch.dice.from(0, slicesOf(sketch) - 1);
  return at(sketch, cell, "p", `,${first}-${(first + slicesOf(sketch) / 2 - 1) % slicesOf(sketch)}`);
};

// ---- Marks in cells ------------------------------------------------------------------------------------------------------

const SHAPES = ["dot", "square", "diamond", "heart", "plus"] as const;
/** Some cells, each with the same mark. */
export const cellMarks: Record<string, (sketch: Sketch, cells: readonly number[]) => Shown | null> = {
  "fill of a cell": (sketch, cells) => {
    const ink = sketch.ink();
    return { about: cells.map((cell) => sketch.put("fill", at(sketch, cell, "f"), { look: { paint: ink } }))[0]! };
  },
  "fill of half a cell": (sketch, cells) => {
    const ink = sketch.ink();
    return { about: cells.map((cell) => sketch.put("fill", half(sketch, cell), { look: { paint: ink } }))[0]! };
  },
  "symbol in a cell": (sketch, cells) => {
    const symbol = sketch.symbol(sketch.ink(), sketch.dice.pick(SHAPES));
    return { about: cells.map((cell) => sketch.put("symbol", at(sketch, cell, "f"), symbol))[0]! };
  },
  "symbol on a spot": (sketch, cells) => {
    if (!sketch.take("spots")) return null;
    const symbol = sketch.symbol(sketch.ink(), sketch.dice.pick(SHAPES));
    return { about: cells.map((cell) => sketch.put("symbol", spot(sketch, cell), symbol))[0]! };
  },
  "symbol in half a cell": (sketch, cells) => {
    const symbol = sketch.symbol(sketch.ink(), sketch.dice.pick(SHAPES));
    return { about: cells.map((cell) => sketch.put("symbol", half(sketch, cell), symbol))[0]! };
  },
  "cut in a cell": (sketch, cells) => {
    const ink = sketch.ink();
    return { about: cells.map((cell) => sketch.put("border", at(sketch, cell, "r", `,${sketch.dice.from(0, slicesOf(sketch) - 1)}`), { look: { ink, width: 0.06, dash: "solid" } }))[0]! };
  },
  "word on a spot": (sketch, cells) => {
    if (!sketch.take("spots")) return null;
    const word = sketch.text(sketch.ink(), "e", { size: 0.2 });
    return { about: cells.map((cell) => sketch.put("text", spot(sketch, cell), word))[0]!, subject: "self" };
  },
  "word in a cell": (sketch, cells) => {
    if (isWritten(sketch.entry) || !sketch.take("texts")) return null;
    const word = sketch.text(sketch.ink(), "?");
    return { about: cells.map((cell) => sketch.put("text", at(sketch, cell, "f"), word))[0]!, subject: "self" };
  },
};

/** Numbers that are each about the cell that they stand in. */
export const NUMBERS_IN_CELLS: Record<string, (sketch: Sketch, numbers: ReadonlyMap<number, number>) => Shown | null> = {
  "number in a cell": (sketch, numbers) => {
    if (isWritten(sketch.entry) || !sketch.take("texts")) return null;
    const ink = sketch.ink();
    return { about: [...numbers].map(([cell, number]) => sketch.put("text", at(sketch, cell, "f"), sketch.text(ink, number)))[0]!, subject: "self" };
  },
  "number on a spot": (sketch, numbers) => {
    if (!sketch.take("spots")) return null;
    const ink = sketch.ink();
    return { about: [...numbers].map(([cell, number]) => sketch.put("text", spot(sketch, cell), sketch.text(ink, number, { size: 0.2 })))[0]!, subject: "self" };
  },
  "number in half a cell": (sketch, numbers) => {
    const ink = sketch.ink();
    return { about: [...numbers].map(([cell, number]) => sketch.put("text", half(sketch, cell), sketch.text(ink, number, { size: 0.3 })))[0]! };
  },
};

// ---- Marks on sides and corners ------------------------------------------------------------------------------------------

/** Some sides, each with the same mark. */
export const ON_SIDES: Record<string, (sketch: Sketch, sides: readonly string[]) => Shown | null> = {
  "symbol on a side": (sketch, sides) => {
    const symbol = sketch.symbol(sketch.ink(), sketch.dice.pick(SHAPES));
    return { about: sides.map((side) => sketch.put("symbol", side, symbol))[0]! };
  },
  "word on a side": (sketch, sides) => {
    const word = sketch.text(sketch.ink(), "X", { size: 0.25 });
    return { about: sides.map((side) => sketch.put("text", side, word))[0]! };
  },
  "border on a side": (sketch, sides) => {
    if (sketch.entry === "walls" || !sketch.take("borders")) return null;
    const ink = sketch.ink();
    return { about: sides.map((side) => sketch.put("border", side, { look: { ink, width: 0.1, dash: "solid" } }))[0]!, subject: "self" };
  },
  "border on half a side": (sketch, sides) => {
    if (sketch.entry === "walls" || !sketch.take("borders")) return null;
    const ink = sketch.ink();
    return { about: sides.map((side) => sketch.put("border", `${side.replace("/e:", "/h:")},${sketch.dice.from(0, 1)}`, { look: { ink, width: 0.1, dash: "solid" } }))[0]!, subject: "self" };
  },
};

export const NUMBERS_BETWEEN = {
  "number on a side": (sketch: Sketch) => sketch.board.sides,
  "number on a corner": (sketch: Sketch) => sketch.board.corners,
};
export function numbersBetween(sketch: Sketch, numbers: ReadonlyMap<string, number>): Shown {
  const ink = sketch.ink();
  return { about: [...numbers].map(([place, number]) => sketch.put("text", place, sketch.text(ink, number, { size: 0.25 })))[0]! };
}

/** The way that each of these points without being turned. */
const SIGNS: Record<string, number> = { "<": 270, ">": 90, "∧": 0, "∨": 180, "←": 270, "→": 90, "↑": 0, "↓": 180 };
/** Signs that each stand on a side and point from one of its cells to the other. */
export const POINTING: Record<string, (sketch: Sketch, ways: readonly (readonly [side: string, degrees: number])[]) => Shown> = {
  "sign on a side": (sketch, ways) => {
    const ink = sketch.ink();
    return { about: ways.map(([side, degrees]) => {
      const [sign, own] = sketch.dice.pick(Object.entries(SIGNS));
      const turn = (degrees - own + 360) % 360;
      return sketch.put("text", side, { ...sketch.text(ink, sign, { size: 0.3 }), ...(turn && { turn }) });
    })[0]! };
  },
  "arrow on a side": (sketch, ways) => {
    const [ink, [shape, own]] = [sketch.ink(), sketch.dice.pick([["arrow", 0], ["chevron", 0], [{ character: "→" }, 90], [{ character: "<" }, 270]] as const)];
    return { about: ways.map(([side, degrees]) => sketch.put("symbol", side, sketch.symbol(ink, shape, (degrees - own + 360) % 360)))[0]! };
  },
};

// ---- Marks for several cells ---------------------------------------------------------------------------------------------

/** Cells in one piece that no other piece has. */
function pieces(sketch: Sketch, least: number, most: number): number[][] {
  const { board, dice } = sketch;
  const free = new Set(board.cells.map((_, cell) => cell));
  const pieces: number[][] = [];
  for (let n = dice.from(1, 3); n > 0 && free.size; n--) {
    const piece = [dice.pick([...free])];
    const size = dice.from(least, most);
    free.delete(piece[0]!);
    while (piece.length < size) {
      const next = [...free].filter((cell) => piece.some((other) => board.bySide(cell, other)));
      if (!next.length) break;
      const cell = dice.pick(next);
      free.delete(cell);
      piece.push(cell);
    }
    if (piece.length >= least) pieces.push(piece.sort((a, b) => a - b));
  }
  return pieces;
}

/** Several routes from cell to cell. A square lets a line pass its corners as well. */
function routes(sketch: Sketch, least: number, most: number): number[][] {
  const { board, dice } = sketch;
  const routes: number[][] = [];
  for (let n = dice.from(1, 2); n > 0; n--) {
    const route = [dice.from(0, board.cells.length - 1)];
    for (let length = dice.from(least, most); route.length < length;) {
      const next = board.touching(route.at(-1)!, board.kind === "square" && dice.chance(30) ? "by side or corner" : "by side").filter((cell) => !route.includes(cell));
      if (!next.length) break;
      route.push(dice.pick(next));
    }
    if (route.length >= least && !routes.some((other) => other.some((cell) => route.includes(cell)))) routes.push(route);
  }
  return routes;
}

/** Divides every grid into connected parts. */
export function division(sketch: Sketch): number[][] {
  const { board, dice } = sketch;
  const walls = new Set(board.inner.filter(() => dice.chance(45)).map(({ cells: [a, b] }) => `${a} ${b}`));
  return board.parts(board.cells.map((_, i) => i), (a, b) => !walls.has(`${Math.min(a, b)} ${Math.max(a, b)}`));
}

/** The ends of a line of which the first one tells where it begins. */
const TOLD: Record<string, [LineEnd, LineEnd]> = { bulb: ["bulb", "none"], ring: ["ring", "none"], arrow: ["none", "arrow"], "ring and arrow": ["ring", "arrow"] };

/** Draws some lines, now and then from the other end. */
function lines(sketch: Sketch, routes: readonly number[][], [first, last]: readonly [LineEnd, LineEnd]): string | undefined {
  const ink = sketch.ink();
  const back = sketch.dice.chance(50);
  return routes.map((route) => sketch.add("line", back ? sketch.line(ink, [route.toReversed()], [last, first]) : sketch.line(ink, [route], [first, last])))[0];
}

function borders(sketch: Sketch): number[][] | null {
  if (sketch.entry === "walls" || !sketch.take("borders", "regions")) return null;
  const parts = division(sketch);
  // On each grid, the borders have to divide some cells and leave others together.
  for (const grid of sketch.grids.keys()) {
    const own = parts.filter(([cell]) => sketch.board.cells[cell!]!.grid === grid);
    if (own.every(({ length }) => length === 1) || !sidesBetween(sketch, own).length) return null;
  }
  return parts;
}
/** The sides where two of these parts meet. */
const sidesBetween = ({ board }: Sketch, parts: readonly number[][]) => board.inner.filter(({ cells }) => {
  const [one, other] = cells.map((cell) => parts.find((part) => part.includes(cell)));
  return one && other && one !== other;
}).map(({ name }) => name);
function drawBorders(sketch: Sketch, parts: readonly number[][]): string {
  const ink = sketch.ink();
  return sidesBetween(sketch, parts).map((side) => sketch.put("border", side, { look: { ink, width: 0.1, dash: "solid" } }))[0]!;
}

/** The number that belongs to some cells. */
type NumberOf = (cells: number[]) => number;

function areas(sketch: Sketch): { keys: string[]; groups: number[][] } | null {
  if (!sketch.take("spots", "regions")) return null;
  const groups = pieces(sketch, 2, 4);
  const ink = sketch.ink();
  return groups.length ? { keys: groups.map((cells) => sketch.add("area", sketch.area(ink, sketch.dice.shuffled(cells)))), groups } : null;
}

/** Some cells each, without any number. */
export const GROUPS: Record<string, (sketch: Sketch) => Groups | null> = {
  "area": (sketch) => {
    const drawn = areas(sketch);
    return drawn && { about: drawn.keys[0]!, groups: drawn.groups };
  },
  "line": (sketch) => {
    const groups = routes(sketch, 2, 4);
    const about = lines(sketch, groups, sketch.dice.pick([["none", "none"], ["bulb", "bulb"], ["bar", "bar"]] as const));
    return about === undefined ? null : { about, groups };
  },
  "line that tells its start": (sketch) => {
    const groups = routes(sketch, 2, 4);
    const about = lines(sketch, groups, sketch.dice.pick(Object.values(TOLD)));
    return about === undefined ? null : { about, groups };
  },
  "line with branches": (sketch) => {
    const { board, dice } = sketch;
    const [route] = routes(sketch, 2, 3);
    if (!route) return null;
    const from = dice.pick(route);
    const next = board.touching(from, "by side").filter((cell) => !route.includes(cell));
    if (!next.length) return null;
    const branch = [from, dice.pick(next)];
    return { about: sketch.add("line", sketch.line(sketch.ink(), [route, branch])), groups: [[...route, branch[1]!]] };
  },
  "heavy lines of the grid": (sketch) => {
    // Without digits or letters they mostly help to count, so nobody is asked about them.
    if (!isWritten(sketch.entry) || !sketch.take("boxes")) return null;
    const { board, dice } = sketch;
    const every = dice.from(2, 3);
    for (const [id, grid] of sketch.grids) if (grid.kind !== "clues") sketch.grids.set(id, { ...grid, look: { ...grid.look, heavyEvery: every } });
    const isHeavy = (a: number, b: number) => board.linesThrough(a, b).length < (board.kind === "square" ? 2 : 3) && board.lines.some((line) => {
      if (!line.cells.includes(a)) return false;
      const other = board.lines.find((one) => one.axis === line.axis && one.cells.includes(b))!;
      const first = Math.min(...board.lines.filter(({ axis, grid }) => axis === line.axis && grid === line.grid).map(({ lane }) => lane));
      return other.lane !== line.lane && (Math.max(line.lane, other.lane) - first) % every === 0;
    });
    const parts = board.parts(board.cells.map((_, i) => i), (a, b) => !isHeavy(a, b));
    // A grid that they leave in one part has no boxes.
    const groups = parts.filter(([cell], _, all) => all.filter(([other]) => board.cells[other!]!.grid === board.cells[cell!]!.grid).length > 1);
    return groups.length ? { about: "heavy", groups } : null;
  },
  "borders around regions": (sketch) => {
    const groups = borders(sketch);
    return groups && { about: drawBorders(sketch, groups), subject: "region", groups };
  },
};

/** Areas that look the same, some with one sign behind their number and some with another. */
export function signedAreas(sketch: Sketch, numbersOf: readonly NumberOf[], signs: readonly string[]): Groups[] | null {
  const drawn = areas(sketch);
  if (!drawn || drawn.groups.length < numbersOf.length) return null;
  const ink = sketch.ink();
  const shown = numbersOf.map((): { keys: string[]; groups: number[][] } => ({ keys: [], groups: [] }));
  drawn.groups.forEach((cells, i) => {
    const n = i % numbersOf.length;
    sketch.put("text", spot(sketch, sketch.dice.pick(cells)), sketch.text(ink, numbersOf[n]!(cells) + signs[n]!, { size: 0.2 }));
    shown[n]!.keys.push(drawn.keys[i]!);
    shown[n]!.groups.push(cells);
  });
  return shown.map(({ keys, groups }) => ({ about: keys[0]!, groups }));
}

/** Some cells each, with a number, and the same sign behind all of them, as in `12×`. */
export const NUMBERED: Record<string, (sketch: Sketch, numberOf: NumberOf, sign: string) => Groups | null> = {
  "area with a number": (sketch, numberOf, sign) => {
    const drawn = areas(sketch);
    if (!drawn) return null;
    const ink = sketch.ink();
    // An area without a number says nothing.
    const some = sketch.some(drawn.groups);
    for (const cells of some) sketch.put("text", spot(sketch, sketch.dice.pick(cells)), sketch.text(ink, numberOf(cells) + sign, { size: 0.2 }));
    return { about: drawn.keys[drawn.groups.indexOf(some[0]!)]!, groups: some };
  },
  "number in a region": (sketch, numberOf, sign) => {
    const inSpots = isWritten(sketch.entry) || sketch.dice.chance(50);
    // Of several regions around a number, it means the smallest.
    if (!sketch.take(inSpots ? "spots" : "texts", "boxes")) return null;
    const groups = borders(sketch);
    if (!groups) return null;
    drawBorders(sketch, groups);
    return writeInside(sketch, groups, numberOf, sign, inSpots);
  },
  "number in an area": (sketch, numberOf, sign) => {
    if (isWritten(sketch.entry) || !sketch.take("texts", "boxes")) return null;
    const shown = GROUPS.area!(sketch);
    return shown && writeInside(sketch, shown.groups, numberOf, sign, false);
  },
  "clue at a line": (sketch, numberOf, sign) => clues(sketch, "line", [numberOf], sign)?.[0] ?? null,
  "clue for the first cells": (sketch, numberOf, sign) => clues(sketch, sketch.dice.from(1, 2), [numberOf], sign)?.[0] ?? null,
  "number before the cells": (sketch, numberOf, sign) => {
    const { board, dice, entry, blocked } = sketch;
    if (entry !== "digits" || !blocked.size) return null;
    const ink = sketch.ink();
    const groups: number[][] = [];
    const keys: string[] = [];
    for (const cell of blocked) {
      const ways = board.lines.filter(({ cells }) => cells.includes(cell)).flatMap(({ cells, axis }) => [true, false].map((forward) => {
        const seen = (forward ? cells : cells.toReversed());
        const after = seen.slice(seen.indexOf(cell) + 1);
        const end = after.findIndex((one, i) => blocked.has(one) || !board.bySide(one, i ? after[i - 1]! : cell));
        return { axis, forward, cells: end < 0 ? after : after.slice(0, end) };
      }));
      for (const { slices, axis, forward } of dice.shuffled(HALVES[board.cells[cell]!.name.endsWith("L") ? "L" : board.cells[cell]!.name.endsWith("R") ? "R" : "square"])) {
        const way = ways.find((one) => one.axis === axis && one.forward === forward)!;
        const place = at(sketch, cell, "p", `,${slices}`);
        if (!way.cells.length || keys.some((key) => key.endsWith(place))) continue;
        groups.push(way.cells);
        keys.push(sketch.put("text", place, sketch.text(ink, numberOf(way.cells) + sign, { size: 0.3 })));
      }
    }
    return keys.length ? { about: keys[0]!, groups } : null;
  },
};

/** Lines whose bulb or ring covers two cells beside each other in a row or a column, for the two digits of a number. */
export function longStarts(sketch: Sketch): Groups | null {
  const { board, dice } = sketch;
  const groups = routes(sketch, 3, 5).filter(([a, b]) => board.bySide(a!, b!) && board.cells[a!]!.middle.some((one, i) => Math.abs(one - board.cells[b!]!.middle[i]!) < 1e-6));
  const [ink, start, back] = [sketch.ink(), dice.pick(["bulb", "ring"] as const), dice.chance(50)];
  const keys = groups.map((route) => sketch.add("line", back ? sketch.line(ink, [route.toReversed()], ["none", start], { over: 2 }) : sketch.line(ink, [route], [start, "none"], { over: 2 })));
  return keys.length ? { about: keys[0]!, groups } : null;
}

/** The parts of a cell that lie at one side, or at two of which only one leads on to the right or down. */
const HALVES: Record<"square" | "L" | "R", { slices: string; axis: string; forward: boolean }[]> = {
  square: [{ slices: "0-3", axis: "x", forward: true }, { slices: "4-7", axis: "y", forward: true }],
  // Across its flat side, a triangle has two strips, and only one of them goes to the right.
  L: [{ slices: "0-1", axis: "s", forward: true }],
  R: [{ slices: "2-3", axis: "q", forward: true }],
};

function writeInside(sketch: Sketch, groups: readonly number[][], numberOf: NumberOf, sign: string, inSpots: boolean): Groups {
  const ink = sketch.ink();
  const some = sketch.dice.chance(60) ? groups : sketch.some(groups);
  const [about] = some.map((cells) => {
    const cell = sketch.dice.chance(60) ? cells[0]! : sketch.dice.pick(cells);
    return sketch.put("text", inSpots ? spot(sketch, cell) : at(sketch, cell, "f"), sketch.text(ink, numberOf(cells) + sign, { size: 0.25 }));
  });
  return { about: about!, subject: "region", groups: [...some] };
}

// ---- Clues beside the grid -----------------------------------------------------------------------------------------------

/** One line of cells as seen from its clues. `fits` tells whether there is room for them on the sheet. */
interface Beside { id: string; axis: string; line: number; cells: number[]; forward: boolean; fits: boolean }

/** Puts a clue block beside the first grid. */
function beside(sketch: Sketch, depth: number): Beside[] {
  const { board, dice, grids } = sketch;
  const { axis } = dice.pick(board.lines.filter(({ grid }) => grid === "g1"));
  const end = dice.pick(["start", "end"] as const);
  const id = `g1.${axis}.${end}`;
  if (grids.has(id)) return [];
  const block: ClueBlock = { kind: "clues", name: "Clues", of: "g1", axis, end, depth, slot: 1, gap: 0.12, shifts: dice.chance(50), look: { lines: "none", frame: "none" } };
  grids.set(id, block as GridEntry);
  // Where a stack of clues would lie on something else, none is drawn, so nobody can write there.
  const { lines } = new DesignDocument({ grids, start: new Map(), end: new Map(), colours: [] } as unknown as Design).fields.get(id)!.lattice as unknown as ClueLattice;
  return board.lines.filter((line) => line.grid === "g1" && line.axis === axis).map(({ lane, cells }) =>
    ({ id, axis, line: lane, cells: end === "start" ? cells : cells.toReversed(), forward: end === "start", fits: lines.includes(lane) }));
}

/**
 * One clue for each line, or for the first few cells of it as seen from the clue. With two kinds of number, those at one side
 * of the grid are of the first kind and those at another side of the second.
 */
export function clues(sketch: Sketch, subject: "line" | number, numbersOf: readonly NumberOf[], sign: string): Groups[] | null {
  if (!sketch.take("clues")) return null;
  const { dice } = sketch;
  const [ink, depth] = [sketch.ink(), dice.from(1, 2)];
  const draw = (numberOf: NumberOf): { cells: number[]; key: string }[] => beside(sketch, depth).filter(({ fits }) => fits && dice.chance(80)).map(({ id, line, cells }) => {
    const seen = subject === "line" ? cells : cells.slice(0, subject);
    return { cells: seen, key: sketch.put("text", `${id}/f:${line};${dice.from(0, depth - 1)}`, sketch.text(ink, numberOf(seen) + sign)) };
  });
  const drawn = numbersOf.map(draw);
  if (drawn.length === 1 && dice.chance(40)) drawn[0]!.push(...draw(numbersOf[0]!));
  return drawn.every(({ length }) => length) ? drawn.map((some) => ({ about: some[0]!.key, subject, groups: some.map(({ cells }) => cells) })) : null;
}

/** The lengths and paints of all runs of a line as clues, from the outside in as one reads them. Gives the lines with a clue, and those without any at either end. */
export const RUNS = ["several clues at a line", "clue with several numbers", "painted clue"] as const;
export function clueRuns(sketch: Sketch, how: typeof RUNS[number], seen: readonly number[]): Shown & { told: number[][]; bare: number[][] } | null {
  if (!sketch.take("clues")) return null;
  const { dice } = sketch;
  const isPainted = how === "painted clue";
  const sides = [...beside(sketch, 5), ...(dice.chance(40) ? beside(sketch, 5) : [])];
  const ink = sketch.ink();
  const mark = (length: number, paint: number): Mark => sketch.text(isPainted ? "auto" : ink, isPainted && length === 1 && dice.chance(50) ? "" : length,
    isPainted && paint ? { backing: "place", backingPaint: PAINTS[paint - 1]! } : {});
  const keys: string[] = [];
  const told: Beside[] = [];
  let most = 0;
  for (const side of sides) {
    const { id, line, cells, forward, fits } = side;
    const found = runsIn(sketch, cells, cells.map((cell) => seen[cell]!));
    if (!fits || (!found.length && dice.chance(60))) continue;
    told.push(side);
    most = Math.max(most, found.length);
    if (!found.length) keys.push(sketch.put("text", `${id}/f:${line};0`, mark(0, 0)));
    // A text with several numbers is read to the right or down, wherever it stands.
    else if (how === "clue with several numbers") keys.push(sketch.put("text", `${id}/f:${line};0`, sketch.text(ink, (forward ? found : found.toReversed()).map(({ length }) => length).join(dice.pick([" ", "·"])))));
    // The first run is the one nearest to the block, and its clue stands furthest out.
    else found.forEach(({ length, held }, i) => keys.push(sketch.put("text", `${id}/f:${line};${found.length - 1 - i}`, mark(length, held))));
  }
  // With one number for each line, a clue could count anything. A 0 has the paint of the others, if there are any.
  return (isPainted ? sides.every(({ id }) => keys.some((key) => key.includes(id) && "backing" in sketch.start.get(key)!.look)) : most > 1) ? {
    about: keys[0]!, told: told.map(({ cells }) => cells),
    // Where one line has a clue, the others of its direction are without.
    bare: sides.filter(({ axis, line }) => told.some((one) => one.axis === axis) && !told.some((one) => one.axis === axis && one.line === line)).map(({ cells }) => cells),
  } : null;
}

/** The stretches of equal cells that aren't empty. A hole in the grid ends one as well. */
export function runsIn({ board }: Sketch, cells: readonly number[], held: readonly number[]): { held: number; length: number }[] {
  const runs: { held: number; length: number }[] = [];
  held.forEach((one, i) => {
    if (one && one === held[i - 1] && board.bySide(cells[i]!, cells[i - 1]!)) runs.at(-1)!.length++;
    else if (one) runs.push({ held: one, length: 1 });
  });
  return runs;
}

/** A symbol made of square cells, by the column and the row of each. */
export const blockLook = (cells: [number, number][]): SymbolLook["shape"] => ({ cells });
