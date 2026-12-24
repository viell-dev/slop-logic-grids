/**
 * Lines as runs of stops. A line is drawn stretch by stretch, between two stops that follow each other, and erasing takes
 * stretches away. What is left falls into pieces, and each piece that hangs together is a line of its own.
 */
import { compareKeys } from "./writeFile";
import { kindOf, type Key, type LineEnd, type LineLook, type LineMark } from "./design";
import type { Draft, Drawing } from "./document";
import { followMarks } from "./omissions";
import type { Place } from "../geometry/names";

/** One stretch of a line, the same whichever way it runs. */
export const stretchName = (a: Place, b: Place): string => (a < b ? `${a} ${b}` : `${b} ${a}`);

/** The stretches of a line, each once. */
export function stretchesOf(line: LineMark): Set<string> {
  return new Set(line.runs.flatMap((run) => run.slice(1).map((stop, i) => stretchName(run[i]!, stop))));
}

export const runsThrough = (line: LineMark, a: Place, b: Place): boolean => stretchesOf(line).has(stretchName(a, b));

export const isOnLine = (line: LineMark, stop: Place): boolean => line.runs.some((run) => run.includes(stop));

/** Whether a line has come back to where it began. A closed line has no ends. */
export const isClosed = (line: LineMark): boolean => line.runs[0]!.length > 2 && line.runs[0]![0] === line.runs[0]!.at(-1);

/** Whether the end of a line is one that covers its stop, and can cover more of them. */
export const covers = (end: LineEnd): end is "bulb" | "ring" => end === "bulb" || end === "ring";

/**
 * The line with one more stretch, from a stop on it to the next. It goes on at the end of a run that stops there, the last
 * one first, or before its first end, and otherwise a branch begins there. A closed line is never drawn on past where it
 * closed: what goes on from there is a branch. Where no line is there yet, one like `next` begins.
 */
export function withStretch(line: LineMark | undefined, next: LineMark, a: Place, b: Place): LineMark {
  if (!line) return { ...next, runs: [[a, b]] };
  const closed = isClosed(line);
  const runs = line.runs.map((run) => [...run]);
  const last = runs.findLastIndex((run, r) => run.at(-1) === a && !(r === 0 && closed));
  if (last >= 0) runs[last]!.push(b);
  else if (runs[0]![0] === a && !closed) runs[0]!.unshift(b);
  else runs.push([a, b]);
  return { ...line, runs };
}

/** The lines that some stretches make up. What hangs together is one line, with a branch wherever one run isn't enough. */
export function linesThrough(stretches: Iterable<readonly [Place, Place]>, look: LineLook): LineMark[] {
  const next = new Map<Place, Set<Place>>();
  const leave = (from: Place, to: Place) => next.set(from, (next.get(from) ?? new Set()).add(to));
  for (const [a, b] of stretches) {
    leave(a, b);
    leave(b, a);
  }
  const runFrom = (start: Place): Place[] => {
    const run = [start];
    for (let at = start; ;) {
      const [to] = next.get(at)!;
      if (to === undefined) return run;
      next.get(at)!.delete(to);
      next.get(to)!.delete(at);
      run.push((at = to));
    }
  };
  const isLeft = (stop: Place) => next.get(stop)!.size > 0;
  const lines: LineMark[] = [];
  // A line that has ends begins at one of them.
  const starts = [...next].filter(([, stops]) => stops.size % 2).map(([stop]) => stop);
  for (const start of [...starts, ...next.keys()]) {
    if (!isLeft(start)) continue;
    const runs = [runFrom(start)];
    for (const run of runs) for (const stop of run) while (isLeft(stop)) runs.push(runFrom(stop));
    lines.push({ look, runs });
  }
  return lines;
}

/** A part of a run that is left. `first` and `last` tell whether it still has the line's first end or its second end. */
interface Piece { stops: Place[]; first: boolean; last: boolean }

/**
 * What is left of a line without a stretch, wherever it runs that way: the line itself, or the lines it falls into, or
 * none. The piece with the first end comes first, or else the one with the second end. A side that was cut has no end,
 * so a piece without both of the line's ends has a look of its own. The far ends of branches never have one.
 */
export function withoutStretch(line: LineMark, a: Place, b: Place, keepEnds = false): LineMark[] {
  const cut = stretchName(a, b);
  if (!stretchesOf(line).has(cut)) return [line];
  const pieces: Piece[] = [];
  line.runs.forEach((run, r) => {
    let piece: Piece = { stops: [run[0]!], first: r === 0, last: false };
    for (const stop of run.slice(1)) {
      if (stretchName(piece.stops.at(-1)!, stop) !== cut) {
        piece.stops.push(stop);
        continue;
      }
      if (piece.stops.length > 1) pieces.push(piece);
      piece = { stops: [stop], first: false, last: false };
    }
    if (piece.stops.length > 1) pieces.push({ ...piece, last: r === 0 });
  });
  // In Play each surviving stretch must keep its answer choice and direction. Joining pieces can turn one round.
  if (keepEnds && line.look.ends.some((end) => end !== "none")) {
    return pieces.map(({ stops }) => ({ ...line, runs: [stops] }));
  }
  // A closed line cut once opens where it was cut.
  if (isClosed(line)) for (const piece of pieces) piece.first = piece.last = false;
  joinPieces(pieces);
  return together(pieces).map((group) => lineOf(line, group));
}

/**
 * Pieces that meet end to end at a stop that nothing else passes are one piece again, as a loop that was cut once. An end
 * of the line is never such a stop, and a piece with an end of the line is never turned round.
 */
function joinPieces(pieces: Piece[]): void {
  const reversed = (piece: Piece): Piece | null => (piece.first || piece.last ? null : { ...piece, stops: piece.stops.toReversed() });
  const endingAt = (piece: Piece, stop: Place) => (piece.stops.at(-1) === stop ? (piece.last ? null : piece) : reversed(piece));
  const leavingFrom = (piece: Piece, stop: Place) => (piece.stops[0] === stop ? (piece.first ? null : piece) : reversed(piece));
  for (;;) {
    const passes = new Map<Place, number>();
    for (const { stops } of pieces) for (const stop of stops) passes.set(stop, (passes.get(stop) ?? 0) + 1);
    const ends = (piece: Piece) => [piece.stops[0]!, piece.stops.at(-1)!];
    const join = pieces.flatMap((one, i) => pieces.slice(i + 1).flatMap((two, k) => {
      const stop = ends(one).find((end) => passes.get(end) === 2 && ends(two).includes(end));
      if (stop === undefined) return [];
      const order = [[one, two], [two, one]].map(([x, y]) => [endingAt(x!, stop), leavingFrom(y!, stop)] as const).find(([x, y]) => x && y);
      return order ? [{ i, j: i + 1 + k, before: order[0]!, after: order[1]! }] : [];
    }))[0];
    if (!join) return;
    pieces.splice(join.j, 1);
    pieces[join.i] = { stops: [...join.before.stops, ...join.after.stops.slice(1)], first: join.before.first, last: join.after.last };
  }
}

/** The pieces that hang together, each group in the order of the pieces it holds. */
function together(pieces: readonly Piece[]): Piece[][] {
  const groups: Piece[][] = [];
  const stopsOf: Set<Place>[] = [];
  for (const piece of pieces) {
    const touching = stopsOf.flatMap((stops, i) => (piece.stops.some((stop) => stops.has(stop)) ? [i] : []));
    const [into, ...others] = touching;
    if (into === undefined) {
      groups.push([piece]);
      stopsOf.push(new Set(piece.stops));
      continue;
    }
    groups[into]!.push(piece);
    for (const stop of piece.stops) stopsOf[into]!.add(stop);
    // A piece can join two groups that were apart until then.
    for (const other of others.toReversed()) {
      groups[into]!.push(...groups[other]!);
      for (const stop of stopsOf[other]!) stopsOf[into]!.add(stop);
      groups.splice(other, 1);
      stopsOf.splice(other, 1);
    }
  }
  const order = new Map(pieces.map((piece, i) => [piece, i]));
  return groups.map((group) => group.sort((a, b) => order.get(a)! - order.get(b)!));
}

/** One group of pieces as a line: the piece with an end of the line first, and the others as branches from it. */
function lineOf(line: LineMark, group: Piece[]): LineMark {
  const root = group.find((piece) => piece.first) ?? group.find((piece) => piece.last) ?? group[0]!;
  const runs = [root.stops];
  const reached = new Set(root.stops);
  const waiting = group.filter((piece) => piece !== root);
  while (waiting.length) {
    const i = waiting.findIndex(({ stops }) => stops.some((stop) => reached.has(stop)));
    const [{ stops }] = waiting.splice(i, 1) as [Piece];
    const from = stops.findIndex((stop) => reached.has(stop));
    // A branch begins on a stop that the line has already reached.
    if (from === 0) runs.push(stops);
    else if (reached.has(stops.at(-1)!)) runs.push(stops.toReversed());
    else runs.push(stops.slice(from), stops.slice(0, from + 1).toReversed());
    for (const stop of stops) reached.add(stop);
  }
  const ends: [LineEnd, LineEnd] = [root.first ? line.look.ends[0] : "none", root.last ? line.look.ends[1] : "none"];
  const look = ends[0] === line.look.ends[0] && ends[1] === line.look.ends[1] ? line.look : { ...line.look, ends };
  const { over: _, ...plain } = line;
  return { ...(ends.some(covers) ? line : plain), look, runs };
}

/** The keys of every line in a drawing, in the order in which they are drawn. */
export const lineKeys = (marks: ReadonlyMap<Key, unknown>): Key[] => [...marks.keys()].filter((key) => kindOf(key) === "line").sort(compareKeys);

/**
 * Writes what is left of a line once a stretch has gone. The first piece keeps the line's number, and the others get new
 * ones, so undo and the order of drawing stay as they were for the rest. Gives the names of all the pieces.
 */
export function writeWithout(draft: Draft, drawing: Drawing, key: Key, a: Place, b: Place, number: () => number, keepEnds = false): Key[] {
  const line = draft.get(drawing, key) as LineMark | undefined;
  if (!line) return [];
  const [kept, ...others] = withoutStretch(line, a, b, keepEnds);
  if (kept === line) return [key];
  draft.set(drawing, key, kept);
  const pieces = [key];
  if (!others.length) return pieces;
  for (const other of others) {
    const piece = `line|#${number()}`;
    draft.set(drawing, piece, other);
    pieces.push(piece);
  }
  followMarks(draft, drawing, pieces.map((piece) => [key, piece]));
  return pieces;
}
