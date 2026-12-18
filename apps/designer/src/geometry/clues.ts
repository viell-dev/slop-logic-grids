import { across } from "./gaps";
import type { Direction, Lattice } from "./lattice";
import { readInteger, type Cell, type Corner, type Place, type Point, type Side } from "./names";
import { add, centreOf, depths, dot, outlineOf, scale, sidesOf, subtract } from "./shape";

export interface ClueShape {
  prefix: string;
  /** Which lines of the grid it describes, and at which end of them it stands. */
  axis: string;
  end: "start" | "end";
  depth: number;
  slot: number;
  gap: number;
}

export interface ClueLattice extends Lattice {
  /** The lines that have a stack, in order. */
  readonly lines: readonly number[];
  /** The lines whose stack would lie on another one, so that it is left out. */
  readonly leftOut: readonly number[];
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
  const centres = new Map<Cell, Point>();
  for (const cell of printed) {
    centres.set(cell, centreOf(base, cell));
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

  // What is drawn so far: the printed cells, and then each stack that fits.
  const taken = new Taken();
  for (const cell of printed) taken.add(outlineOf(shown, cell));
  return blocks.map((block) => {
    const dir: Direction = block.end === "start" ? -1 : 1;
    const outward = scale(base.heading(block.axis), dir);
    const all = stacksOf(base, centres, block.axis, dir, outward);
    const reach = (edge: number) => scale(outward, block.gap + edge * block.slot);

    const placed: Stack[] = [];
    const leftOut: number[] = [];
    for (const stack of all) {
      const [low, high] = [shown.point(stack.low, stack.cell), shown.point(stack.high, stack.cell)];
      const ground = [low, high, add(high, reach(block.depth)), add(low, reach(block.depth))];
      if (taken.meets(ground)) leftOut.push(stack.line);
      else {
        placed.push(stack);
        taken.add(ground);
      }
    }
    return lattice(block, dir, outward, placed, leftOut);
  });

  function lattice(
    block: ClueShape,
    dir: Direction,
    outward: Point,
    stacks: readonly Stack[],
    leftOut: readonly number[],
  ): ClueLattice {
    const { prefix, axis, depth, slot, gap } = block;
    const normal = across(base, axis);
    const reach = (edge: number) => scale(outward, gap + edge * slot);
    const slotNumbers = Array.from({ length: depth + 1 }, (_, i) => i);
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
        const ring = clockwise([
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
      lines: stacks.map((stack) => stack.line),
      leftOut,
      axes: [axis, ACROSS],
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
        // A side may go by the name of the stack after it, which need not have one where it lands.
        for (const own of slots.has(place) ? [place] : (ownNames.get(place) ?? [])) {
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

/** Turns a ring so that it runs clockwise and begins at its highest corner, the left one of two. */
function clockwise(ring: { corner: Corner; point: Point }[]): { corner: Corner; point: Point }[] {
  const points = ring.map((entry) => entry.point);
  if (depths(points, points[2]!)[0]! < 0) ring = [...ring].reverse();
  const higher = (a: Point, b: Point) => a[1] < b[1] - 1e-9 || (a[1] < b[1] + 1e-9 && a[0] < b[0]);
  const first = ring.reduce((best, entry, i) => (higher(entry.point, ring[best]!.point) ? i : best), 0);
  return [...ring.slice(first), ...ring.slice(0, first)];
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

