/**
 * How far marks go that are brought forward or sent back: past the next thing that covers some of the same sheet, so that
 * every press shows. What else lies there keeps its place.
 */
import { kindOf, placeOf, type Key, type Mark } from "../document/design";
import type { DesignDocument, Drawing } from "../document/document";
import { compareKeys } from "../document/writeFile";
import { toField, toSheet, type Fields } from "../geometry/fields";
import { readPlace, type Point } from "../geometry/names";
import { add, distance, pointOf, scale, sidesOf, subtract } from "../geometry/shape";
import { bodiesOf, boxAround, overlap, type Body } from "./bodies";
import { printedLine } from "./gridShapes";
import { heightOf, layerOf, layerUnder } from "./layers";
import { sceneOf } from "./scene";

/** Forward or back. */
export type Way = 1 | -1;

type Part = Body & { box: ReturnType<typeof boxAround> };
interface Thing { drawing: Drawing; key: Key; mark: Mark; parts: Part[] }
/** A layer, and a key to tell the marks in it apart. */
interface Level { height: number; key: Key }

const compare = (a: Level, b: Level): number => a.height - b.height || compareKeys(a.key, b.key);

/** Where a part of a mark lies with another order than the one it has. */
const levelOf = ({ drawing, key, mark }: Thing, { under }: Body, z: number): Level =>
  ({ height: heightOf((under ? layerUnder : layerOf)(drawing, key, { ...mark, z })), key });

const meets = (a: Part, b: Part): boolean =>
  a.box[0] < b.box[2] && b.box[0] < a.box[2] && a.box[1] < b.box[3] && b.box[1] < a.box[3] && overlap(a, b);

const boxed = (body: Body): Part => ({ ...body, box: boxAround(body) });

/** Parts of marks by where they are on the sheet, so that thousands of them find what they meet without asking them all. */
class Places<T extends { part: Part }> {
  private readonly squares = new Map<string, T[]>();

  add(...things: readonly T[]): void {
    for (const thing of things) {
      for (const square of this.under(thing.part)) {
        const there = this.squares.get(square);
        if (there) there.push(thing);
        else this.squares.set(square, [thing]);
      }
    }
  }

  /** What covers some of the same sheet as a part, of those that a test lets through. */
  meeting(part: Part, test: (thing: T) => boolean): T[] {
    return [...new Set(this.under(part).flatMap((square) => this.squares.get(square) ?? []))].filter((thing) => test(thing) && meets(part, thing.part));
  }

  /** The squares of the size of a cell that a part reaches into. */
  private under({ box: [left, top, right, bottom] }: Part): string[] {
    const squares: string[] = [];
    for (let x = Math.floor(left); x <= right; x++) for (let y = Math.floor(top); y <= bottom; y++) squares.push(`${x},${y}`);
    return squares;
  }
}

/** How far apart the points of a line are, on the sheet, whose cells are looked at for printed lines. */
const EVERY = 0.4;

/** The printed lines around what a mark covers. Those that a mark stands on or takes the place of are not there. */
function printedUnder(fields: Fields, { key, parts }: Thing): Part[] {
  const stands = readPlace(placeOf(key))?.kind;
  if (kindOf(key) === "border" || stands === "side" || stands === "corner") return [];
  const points = parts.flatMap(({ inside, circle, strokes }): Point[] => {
    if (!strokes) return inside ?? [circle!.at];
    return strokes.runs.flatMap((run) => run.slice(1).flatMap((b, i) => {
      const along = subtract(b, run[i]!);
      const count = Math.ceil(distance(run[i]!, b) / EVERY);
      return Array.from({ length: count + 1 }, (_, n) => add(run[i]!, scale(along, n / Math.max(count, 1))));
    }));
  });
  const runs = new Map<string, [Point, Point]>();
  for (const p of points) {
    for (const field of fields.printedAt(p)) {
      const { lattice } = field;
      for (const side of sidesOf(lattice, lattice.cellAt(toField(field, p))!)) {
        if (!runs.has(side) && printedLine(field, side)) runs.set(side, lattice.ends(side).map((corner) => toSheet(field, pointOf(lattice, corner))) as [Point, Point]);
      }
    }
  }
  return [...runs.values()].map((run) => boxed({ layer: "printed", strokes: { runs: [run], width: 0 } }));
}

/**
 * The order that each of some marks gets when they go one way past the next thing that lies there. Those that nothing
 * lies over, or under on the way back, are left out, or go back to their own group from the other side of it. Marks that
 * go together and cover each other stay in their order.
 */
export function pastNext(document: DesignDocument, shown: readonly Drawing[], drawing: Drawing, keys: readonly Key[], way: Way): Map<Key, number> {
  const scene = sceneOf(document, shown);
  const things = shown.flatMap((one) => [...document.marks(one)].map(([key, mark]): Thing => ({
    // An area has a place among the fills also without a wash, where nothing of it shows.
    drawing: one, key, mark, parts: bodiesOf(scene, one, key, mark).filter(({ under }) => !under || !("cells" in mark) || mark.look.wash).map(boxed),
  })));
  const chosen = new Set(keys);
  const isGoing = (thing: Thing) => thing.drawing === drawing && chosen.has(thing.key);
  const others = things.filter((thing) => !isGoing(thing));
  const isBeyond = (a: Level, b: Level) => compare(a, b) * way > 0;
  const top = (thing: Thing) => thing.parts.map((part) => levelOf(thing, part, thing.mark.z ?? 0)).sort(compare).at(-1)!;
  const going = things.filter((thing) => isGoing(thing) && thing.parts.length).map((thing) => ({ thing, at: top(thing) })).sort((a, b) => compare(a.at, b.at) * way).map(({ thing }) => thing);
  const there = new Places<{ part: Part; level: Level }>();
  for (const other of others) there.add(...other.parts.map((part) => ({ part, level: levelOf(other, part, other.mark.z ?? 0) })));
  /** The parts of the marks that have gone on already, with where they were. */
  const gone = new Places<{ part: Part; level: Level; before: Level }>();
  const orders = new Map<Key, number>();
  for (const thing of going) {
    const was = thing.mark.z ?? 0;
    const printed = printedUnder(document.fields, thing).map((part) => ({ part, level: { height: heightOf("printed"), key: "" } }));
    const ahead = thing.parts.flatMap((own) => {
      const here = levelOf(thing, own, was);
      const isAhead = ({ level }: { level: Level }) => isBeyond(level, here);
      return [...there.meeting(own, isAhead), ...printed.filter((one) => isAhead(one) && meets(own, one.part))].map(({ level }) => ({ own, level }));
    });
    const [next] = ahead.toSorted((a, b) => compare(a.level, b.level) * way);
    let z = was;
    if (next) {
      const passed = ahead.filter(({ level }) => compare(level, next.level) === 0);
      do z += way; while (!passed.every(({ own, level }) => isBeyond(levelOf(thing, own, z), level)));
      // On the way back to its own group it goes as near to that as nothing else lies between.
      const waiting = ahead.filter((one) => !passed.includes(one));
      while (z * way < 0 && waiting.every(({ own, level }) => isBeyond(level, levelOf(thing, own, z + way)))) z += way;
    } else if (was * way < 0) z = 0;
    // What was behind it and goes along must not overtake it.
    for (const own of thing.parts) {
      const here = levelOf(thing, own, was);
      for (const { level } of gone.meeting(own, ({ before }) => isBeyond(here, before))) while (!isBeyond(levelOf(thing, own, z), level)) z += way;
    }
    if (z === was) continue;
    orders.set(thing.key, z);
    gone.add(...thing.parts.map((part) => ({ part, level: levelOf(thing, part, z), before: levelOf(thing, part, was) })));
  }
  return orders;
}
