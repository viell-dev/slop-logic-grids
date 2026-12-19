import { edgeCells } from "./cells";
import { across } from "./gaps";
import type { Direction, Lattice } from "./lattice";
import { readInteger, readPlace, type Cell, type Corner, type Place, type Point, type Side } from "./names";
import { add, centreOf, dot, outlineOf, scale, sidesOf, subtract } from "./shape";

export interface ClueShape {
  prefix: string;
  /** Which lines of the grid it describes, and at which end of them it stands. */
  axis: string;
  end: "start" | "end";
  depth: number;
  slot: number;
  gap: number;
}

/** Which stacks of a clue block stand, or would stand, and where. */
export interface ClueStand {
  /** The lines that have a stack, in order. */
  readonly lines: readonly number[];
  /** The lines whose stack would lie on another one, so that it is left out. */
  readonly leftOut: readonly number[];
  /** The way out of the grid along the lines, one unit long. */
  readonly outward: Point;
  /** The side of the grid that each stack stands on, as it is drawn. */
  readonly rims: readonly (readonly [Point, Point])[];
}

export interface ClueLattice extends Lattice, ClueStand {
  /** The direction of its lines, along which the clues of a line are read. */
  readonly reads: string;
  /**
   * The name that counts now for a side or a corner, given one that a slot or the grid has for it. Null where no slot
   * gives such a name, as on a line without a stack.
   */
  counts(place: Place): Place | null;
  /** Every name that the slots give to the side or the corner that goes by a name. */
  others(place: Place): readonly Place[];
  /** How far out the slot is that a name of this block speaks of, counted from 0 at the grid. */
  slotOf(place: Place): number;
}

/** The second direction in a clue block: from a slot to the same slot of the next line. */
const ACROSS = "across";

/** Where one stack stands. `low` is toward the line before and `high` toward the line after. */
interface Stack { line: number; cell: Cell; low: Corner; high: Corner; rim: Side }
interface Slot { cell: Cell; corners: Corner[]; points: Point[]; rim: [Point, Point] | null }

const key = ([x, y]: Point) => `${Math.round(x * 1e6)},${Math.round(y * 1e6)}`;
const between = (a: string, b: string) => (a < b ? `${a} ${b}` : `${b} ${a}`);

/**
 * The clue blocks of one grid. Cells are `f:line;slot`, counted outward. One line on the sheet has one name, whichever
 * slot it is asked from: the grid's name counts, then the block listed first, then `A` and `L` before `H`. The names
 * follow from the positions without gaps, so they are worked out here once for every change of the grid. Whether a stack
 * fits is decided where it is drawn: one that would lie on a printed cell or on another stack is left out.
 */
export function clueBlocks(
  base: Lattice,
  shown: Lattice,
  printed: ReadonlySet<Cell>,
  blocks: readonly ClueShape[],
): ClueLattice[] {
  const cornerNames = new Map<string, Corner>();
  const sideNames = new Map<string, Side>();
  const claim = (names: Map<string, string>, at: string, name: string) => {
    if (!names.has(at)) names.set(at, name);
    return names.get(at)!;
  };
  if (!blocks.length) return [];
  const edge = edgeCells(base, printed);
  for (const cell of edge) {
    for (const side of sidesOf(base, cell)) {
      if (base.beside(side).every((other) => printed.has(other))) continue;
      const ends = base.ends(side).map((corner) => {
        const at = key(base.point(corner, cell));
        claim(cornerNames, at, corner);
        return at;
      });
      claim(sideNames, between(ends[0]!, ends[1]!), side);
    }
  }

  const place = placer(base, shown, edge);
  return blocks.map((block) => lattice(block, place(block)));

  function lattice(block: ClueShape, { stacks, stand }: { stacks: readonly Stack[]; stand: ClueStand }): ClueLattice {
    const { prefix, axis, depth, slot, gap } = block;
    const { outward } = stand;
    const dir = directionOf(block.end);
    const normal = across(base, axis);
    const reach = (edge: number) => scale(outward, gap + edge * slot);
    const slotNumbers = Array.from({ length: depth + 1 }, (_, i) => i);
    const ringOf = ringFrom(normal, outward);
    const f = (line: number, at: number) => `${prefix}f:${line};${at}`;
    const v = (line: number, at: number, high = "") => `${prefix}v:${line};${at}${high}`;
    const e = (line: number, at: number, side: string) => `${prefix}e:${line};${at},${side}`;

    // The name each slot would give, with the one that counts.
    const named = new Map<string, string>();
    const at = (stack: Stack, corner: "low" | "high", edge: number) =>
      key(add(base.point(stack[corner], stack.cell), reach(edge)));
    const nameCorner = (stack: Stack, corner: "low" | "high", edge: number, own: Corner) =>
      named.set(own, claim(cornerNames, at(stack, corner, edge), own));
    const nameSide = (from: string, to: string, own: Side) =>
      named.set(own, claim(sideNames, between(from, to), own));

    // Before slot 0 comes the rim of the grid, so that every slot finds its inner side in the same way.
    for (const stack of stacks) {
      claim(cornerNames, at(stack, "low", 0), stack.low);
      claim(cornerNames, at(stack, "high", 0), stack.high);
      claim(sideNames, between(at(stack, "low", 0), at(stack, "high", 0)), stack.rim);
      named.set(v(stack.line, -1), stack.low).set(v(stack.line, -1, ",H"), stack.high);
      named.set(e(stack.line, -1, "A"), stack.rim);
    }
    for (const stack of stacks) {
      for (const i of slotNumbers) {
        nameCorner(stack, "low", i + 1, v(stack.line, i));
        nameSide(at(stack, "low", i + 1), at(stack, "high", i + 1), e(stack.line, i, "A"));
        nameSide(at(stack, "low", i), at(stack, "low", i + 1), e(stack.line, i, "L"));
      }
    }
    for (const stack of stacks) {
      for (const i of slotNumbers) {
        nameCorner(stack, "high", i + 1, v(stack.line, i, ",H"));
        nameSide(at(stack, "high", i), at(stack, "high", i + 1), e(stack.line, i, "H"));
      }
    }

    const ownNames = new Map<string, string[]>();
    for (const [own, name] of named) ownNames.set(name, [...(ownNames.get(name) ?? []), own]);

    const slots = new Map<Cell, Slot>();
    const cornerCells = new Map<Corner, Cell[]>();
    const sideCells = new Map<Side, Cell[]>();
    const sideEnds = new Map<Side, [Corner, Corner]>();
    const sideBetween = new Map<string, Side>();
    const byLine = new Map(stacks.map((stack) => [stack.line, stack]));
    const push = <K>(map: Map<K, Cell[]>, entry: K, cell: Cell) => {
      const list = map.get(entry);
      if (!list) map.set(entry, [cell]);
      else if (!list.includes(cell)) list.push(cell);
    };
    for (const stack of stacks) {
      const [low, high] = [shown.point(stack.low, stack.cell), shown.point(stack.high, stack.cell)];
      for (const i of slotNumbers) {
        const cell = f(stack.line, i);
        const edge = (number: number) => [named.get(v(stack.line, number))!, named.get(v(stack.line, number, ",H"))!] as const;
        const [inner, outer] = [edge(i - 1), edge(i)];
        const ring = ringOf([
          { corner: inner[0], point: add(low, reach(i)) },
          { corner: inner[1], point: add(high, reach(i)) },
          { corner: outer[1], point: add(high, reach(i + 1)) },
          { corner: outer[0], point: add(low, reach(i + 1)) },
        ]);
        slots.set(cell, { cell, corners: ring.map((c) => c.corner), points: ring.map((c) => c.point), rim: i === 0 ? [low, high] : null });
        for (const { corner } of ring) push(cornerCells, corner, cell);
        const sides: [Side, Corner, Corner][] = [
          [named.get(e(stack.line, i - 1, "A"))!, inner[0], inner[1]],
          [named.get(e(stack.line, i, "A"))!, outer[0], outer[1]],
          [named.get(e(stack.line, i, "L"))!, inner[0], outer[0]],
          [named.get(e(stack.line, i, "H"))!, inner[1], outer[1]],
        ];
        for (const [side, a, b] of sides) {
          push(sideCells, side, cell);
          sideEnds.set(side, [a, b]);
          sideBetween.set(between(a, b), side);
        }
      }
    }

    const read = (name: string): [line: number, slot: number] => {
      const [line, rest] = name.slice(prefix.length + 2).split(";");
      return [parseInt(line!, 10), parseInt(rest!, 10)];
    };
    /** How far a point is along a stack, in slots, and how far it is past the side toward the line before. */
    const measure = (stack: Stack, p: Point) => {
      const low = shown.point(stack.low, stack.cell);
      const from = subtract(p, low);
      const wide = dot(subtract(shown.point(stack.high, stack.cell), low), normal);
      const past = dot(from, normal);
      const along = subtract(shown.point(stack.high, stack.cell), low);
      const out = dot(subtract(from, scale(along, past / wide)), outward);
      return { past, wide, slot: (out - gap) / slot };
    };
    const inReach = (index: number) => index >= 0 && index <= depth;
    const cellAt = (p: Point): Cell | null => {
      for (const stack of stacks) {
        const { past, wide, slot: index } = measure(stack, p);
        if (past >= 0 && past <= wide && inReach(Math.floor(index))) return f(stack.line, Math.floor(index));
      }
      return null;
    };

    return {
      ...stand,
      counts(place) {
        if (place.startsWith(prefix)) return named.get(place) ?? null;
        // The grid's own name gives way only where the grid has that line no longer, and a slot does.
        const isCorner = readPlace(place)?.kind === "corner";
        if ((isCorner ? base.cells(place) : base.beside(place)).some((cell) => printed.has(cell))) return place;
        const where = (corner: Corner) => key(base.point(corner, base.cells(corner)[0]!));
        if (isCorner) return cornerNames.get(where(place)) ?? place;
        const [a, b] = base.ends(place);
        return sideNames.get(between(where(a), where(b))) ?? place;
      },
      others: (place) => ownNames.get(place) ?? [],
      slotOf: (place) => read(place)[1],
      axes: [axis, ACROSS],
      reads: axis,
      corners: (cell) => slots.get(cell)?.corners ?? [],
      cells: (corner) => cornerCells.get(corner) ?? [],
      point(corner, from) {
        const { corners, points } = slots.get(from)!;
        return points[corners.indexOf(corner)]!;
      },
      cellAt,
      nearest(p) {
        const cell = cellAt(p);
        if (cell) return cell;
        for (const stack of stacks) {
          const { past, wide, slot: index } = measure(stack, p);
          // Between the grid and its first slot.
          if (past >= 0 && past <= wide && index < 0 && index >= -gap / slot) return f(stack.line, 0);
          // Between two stacks whose lines have a gap between them.
          const next = byLine.get(stack.line + 1);
          if (!next || past <= wide || !inReach(Math.floor(index))) continue;
          const beyond = measure(next, p);
          if (beyond.past >= 0) continue;
          const [near, at] = past - wide <= -beyond.past ? [stack, index] : [next, beyond.slot];
          if (inReach(Math.floor(at))) return f(near.line, Math.floor(at));
        }
        return null;
      },
      // The space between the grid and its first slot belongs to that slot, up to the rim of the grid.
      limits(cell) {
        const rim = slots.get(cell)?.rim;
        return rim ? [rim] : [];
      },
      side: (a, b) => sideBetween.get(between(a, b)) ?? null,
      ends: (side) => sideEnds.get(side)!,
      beside: (side) => sideCells.get(side) ?? [],
      step(cell, along, to) {
        const [line, index] = read(cell);
        const next = along === axis ? f(line, index + to * dir) : f(line + to, index);
        return slots.has(next) ? { cell: next, axis: along, dir: to } : null;
      },
      lane: (cell, along) => read(cell)[along === axis ? 0 : 1],
      heading: (along) => (along === axis ? base.heading(axis) : normal),
      shift(place, from, to) {
        const [[fromLine, fromSlot], [toLine, toSlot]] = [read(from), read(to)];
        // A side or a corner between two stacks is part of both. It goes along with the one that the step starts from, and
        // with the other where that one has none where it lands.
        const names = slots.has(place) ? [place] : (ownNames.get(place) ?? []).toSorted((a, b) => Number(read(b)[0] === fromLine) - Number(read(a)[0] === fromLine));
        for (const own of names) {
          const [line, index] = read(own);
          const rest = own.slice(prefix.length + 2).replace(/^-?\d+;-?\d+/, "");
          const moved = `${own.slice(0, prefix.length + 2)}${line + toLine - fromLine};${index + toSlot - fromSlot}${rest}`;
          if (slots.has(moved)) return moved;
          if (named.has(moved)) return named.get(moved)!;
        }
        return null;
      },
      position(cell) {
        const [line, index] = read(cell);
        return { line, at: index };
      },
      cell: f,
      valid(name: Place) {
        if (!name.startsWith(prefix)) return false;
        const match = /^([fev]):([^;]*);(\d+)(,[ALH])?$/.exec(name.slice(prefix.length));
        if (!match) return false;
        const [, letter, lineText, slotText, last] = match;
        const [line, index] = [readInteger(lineText!), readInteger(slotText!)];
        if (line === null || index === null || index < 0) return false;
        if (letter === "f" ? last : letter === "e" ? !last : last && last !== ",H") return false;
        // The clues of a line that is gone for now keep their names until it comes back.
        if (!byLine.has(line)) return true;
        return letter === "f" ? slots.has(name) : named.get(name) === name;
      },
    };
  }
}

const directionOf = (end: ClueShape["end"]): Direction => (end === "start" ? -1 : 1);

/**
 * Places the stacks of one block after another beside the printed cells. A stack that would lie on one of them or on a
 * stack that is placed already is left out. `tries` only finds out, and leaves the ground free for the next block.
 * The cells on the edge are enough to know: a stack begins outside, and cannot reach another cell but over one of them.
 */
function placer(base: Lattice, shown: Lattice, edge: readonly Cell[]) {
  const taken = new Taken();
  for (const cell of edge) taken.add(outlineOf(shown, cell));
  const centres = new Map(edge.map((cell) => [cell, centreOf(base, cell)]));
  return ({ axis, end, depth, slot, gap }: Omit<ClueShape, "prefix">, tries = false): { stacks: Stack[]; stand: ClueStand } => {
    const dir = directionOf(end);
    const outward = scale(base.heading(axis), dir);
    const reach = (edge: number) => scale(outward, gap + edge * slot);
    const stacks: Stack[] = [];
    const leftOut: number[] = [];
    const rims: [Point, Point][] = [];
    for (const stack of stacksOf(base, centres, axis, dir, outward)) {
      const [low, high] = [shown.point(stack.low, stack.cell), shown.point(stack.high, stack.cell)];
      const ground = [low, high, add(high, reach(depth)), add(low, reach(depth))];
      if (taken.meets(ground)) {
        leftOut.push(stack.line);
        continue;
      }
      stacks.push(stack);
      rims.push([low, high]);
      if (!tries) taken.add(ground);
    }
    return { stacks, stand: { lines: stacks.map((stack) => stack.line), leftOut, outward, rims } };
  };
}

/** An end of the lines of one axis. A clue block stands there, or could. */
export interface ClueSide { axis: string; end: ClueShape["end"] }

/**
 * The ends of lines that have no clue block yet, each with the stacks that a block of one slot would have there. Where
 * the lines of one direction end beside those of another, on triangles and at notches, some would find no room.
 */
export function clueRoom(
  base: Lattice,
  shown: Lattice,
  printed: ReadonlySet<Cell>,
  blocks: readonly Omit<ClueShape, "prefix">[],
  slot: { slot: number; gap: number },
): (ClueSide & ClueStand)[] {
  const place = placer(base, shown, edgeCells(base, printed));
  for (const block of blocks) place(block);
  return base.axes.flatMap((axis) => (["start", "end"] as const)
    .filter((end) => !blocks.some((block) => block.axis === axis && block.end === end))
    .map((end) => ({ axis, end, ...place({ axis, end, depth: 1, ...slot }, true).stand })));
}

/** One stack per line, beyond the outermost cell of that line. Holes inside the grid make no extra stacks. */
function stacksOf(
  base: Lattice,
  centres: ReadonlyMap<Cell, Point>,
  axis: string,
  dir: Direction,
  outward: Point,
): Stack[] {
  const outermost = new Map<number, { cell: Cell; reach: number }>();
  for (const [cell, centre] of centres) {
    const line = base.lane(cell, axis);
    const reach = dot(centre, outward);
    if (reach > (outermost.get(line)?.reach ?? -Infinity)) outermost.set(line, { cell, reach });
  }
  return [...outermost]
    .sort(([a], [b]) => a - b)
    .map(([line, { cell }]) => {
      const beyond = base.step(cell, axis, dir)!.cell;
      const rim = sidesOf(base, cell).find((side) => base.beside(side).includes(beyond))!;
      const ends = base.ends(rim);
      const isLow = (corner: Corner) => base.cells(corner).some((other) => base.lane(other, axis) < line);
      const [low, high] = isLow(ends[0]) ? ends : [ends[1], ends[0]];
      return { line, cell, low, high, rim };
    });
}

/** Convex outlines on the sheet, sorted into squares one unit wide, so that a new one is compared only with those near it. */
class Taken {
  private readonly squares = new Map<string, (readonly Point[])[]>();

  add(outline: readonly Point[]): void {
    for (const square of squaresOf(outline)) {
      const list = this.squares.get(square);
      if (list) list.push(outline);
      else this.squares.set(square, [outline]);
    }
  }

  /** Whether an outline shares area with one that is taken. */
  meets(outline: readonly Point[]): boolean {
    return squaresOf(outline).some((square) => this.squares.get(square)?.some((other) => overlap(outline, other)));
  }
}

function squaresOf(outline: readonly Point[]): string[] {
  const [xs, ys] = [outline.map(([x]) => x), outline.map(([, y]) => y)];
  const squares: string[] = [];
  for (let x = Math.floor(Math.min(...xs)); x <= Math.floor(Math.max(...xs)); x++) {
    for (let y = Math.floor(Math.min(...ys)); y <= Math.floor(Math.max(...ys)); y++) squares.push(`${x},${y}`);
  }
  return squares;
}

/**
 * Puts the corners of a slot in order: clockwise, from the one toward the line before that lies higher, or further left
 * where both lie level. It is the same corner in every slot of a block. Cuts and spots are counted from it, and they
 * stay where they are when a stack comes to stand on a side with another slant.
 * Given are the corners from the inner one toward the line before, over the inner one toward the line after.
 */
function ringFrom(normal: Point, outward: Point): <T>(ring: readonly [T, T, T, T]) => T[] {
  const clockwise = normal[0] * outward[1] - normal[1] * outward[0] > 0;
  const outerFirst = outward[1] < -1e-9 || (outward[1] < 1e-9 && outward[0] < 0);
  return ([innerLow, innerHigh, outerHigh, outerLow]) => {
    const ring = clockwise ? [innerLow, innerHigh, outerHigh, outerLow] : [innerLow, outerLow, outerHigh, innerHigh];
    const first = outerFirst ? ring.indexOf(outerLow) : 0;
    return [...ring.slice(first), ...ring.slice(0, first)];
  };
}

/** Whether two convex outlines share area. Touching along a line is not sharing. */
function overlap(a: readonly Point[], b: readonly Point[]): boolean {
  return [a, b].every((outline) =>
    outline.every((from, i) => {
      const along = subtract(outline[(i + 1) % outline.length]!, from);
      const normal: Point = [-along[1], along[0]];
      const spans = [a, b].map((points) => points.map((p) => dot(p, normal)));
      const [first, second] = spans as [number[], number[]];
      return Math.min(...first) < Math.max(...second) - 1e-9 && Math.min(...second) < Math.max(...first) - 1e-9;
    }),
  );
}

