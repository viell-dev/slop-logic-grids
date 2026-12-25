/**
 * Random small puzzles, each with everything that an author would draw and say, and with its answers as somebody finds them
 * who only reads the drawing and tries everything.
 */
import type { AnswerKind, Design, Key, Mark, MarkKind } from "../../document/design";
import type { Kind } from "./board";
import { Dice } from "./dice";
import { division } from "./marks";
import { claimWalls, leavesCellsEmpty, LINES, WHOLE_RULES, areasIn } from "./rules";
import { Crowded, IN_CELLS, PAINTS, SHAPES, Sketch, type Entry, type Told } from "./sketch";
import { USES, type Use } from "./uses";

export interface Drawing {
  design: Design;
  told: Told[];
  /** The numbers that the player can enter, if the author says them instead of leaving that to End. */
  numbers?: { from: number; to: number };
  /** The author says that a cell can stay empty. */
  saysEmpty?: true;
  entry: Entry;
  /** The places that the player fills, and what End has there. */
  places: string[];
  answer: number[];
  isRight: boolean;
  /** Up to two answers. */
  solutions: number[][];
}

export const KINDS: readonly Kind[] = ["square", "triangle"];
/** Every sort of mark that a rule can read. Blocks are made of squares, so only there they show the shape of an area. */
export const SORTS: readonly { sort: string; only?: Kind }[] = Object.entries(USES).map(([sort, [use]]) => ({ sort, ...(use!.only && { only: use!.only }) }));

const WRITTEN = "#2f6fbf";
/** The paint of cells that the player leaves alone. */
const DARK = "#10131c";
const LETTERS = ["A", "B", "C"];
const TOOLS: Partial<Record<Entry, AnswerKind>> = { digits: "Write", letters: "Write", paint: "Shade", paints: "Shade", star: "Place", symbols: "Place" };
/** So many tries it takes at most until something fits together. */
const TRIES = 400;

/** A puzzle with some sort of mark on some kind of grid. The same number always gives the same one. */
export function randomDrawing(seed: number, sort: string, kind: Kind): Drawing {
  const dice = new Dice(seed);
  for (let tries = 0; tries < TRIES; tries++) {
    try {
      const drawing = attempt(dice, sort, kind);
      if (drawing) return drawing;
    } catch (error) {
      if (!(error instanceof Crowded)) throw error;
    }
  }
  throw new Error(`Nothing could be drawn with “${sort}” on ${kind}s from ${seed}`);
}

function attempt(dice: Dice, sort: string, kind: Kind): Drawing | null {
  const use = dice.pick(USES[sort]!.filter(({ only }) => !only || only === kind));
  const entry = dice.pick(use.entries);
  const sketch = new Sketch(dice, kind, entry, !!use.blocked || (IN_CELLS.includes(entry) && dice.chance(12)));
  // A number of two digits is as small as the sum of a few only if it begins with 0 or 1.
  if (sort === "line with a long start") sketch.can = [0, 1, 2, 3, ...(sketch.saysEmpty ? [sketch.empty] : [])];
  const fits = ({ entries, only, blocked, empty }: Use) =>
    entries.includes(sketch.entry) && (!only || only === kind) && (!blocked || sketch.blocked.size > 0) && (!!empty || !leavesCellsEmpty(sketch));
  if (!fits(use)) return null;
  const others = Object.values(USES).flat().filter(fits);
  const uses = [use, ...Array.from({ length: dice.pick([0, 0, 1, 1, 2]) }, () => dice.pick(others))];

  if (sketch.entry === "walls") claimWalls(sketch);
  const always = LINES.filter(({ entries }) => entries.includes(sketch.entry));
  const wholes = WHOLE_RULES.filter(({ entries, only, full }) => entries.includes(sketch.entry) && (!only || only === kind) && !(full && leavesCellsEmpty(sketch)));
  for (const rule of [...(always.length ? [dice.pick(always)] : []), ...(wholes.length && dice.chance(35) ? [dice.pick(wholes)] : [])]) {
    const said = rule.make(sketch);
    if (!said) continue;
    said.claim();
    sketch.told.push({ use: rule.use, ...(said.blanks && { blanks: said.blanks }) });
  }
  for (const one of uses) if (one.early && !one.draw(sketch, []) && one === use) return null;

  // If nothing obeys that much, End is only the best that the author could think of.
  const [answer = invented(sketch)] = sketch.solutions(1, true);
  if (!settle(sketch, answer)) return null;
  for (const one of uses) if (!one.early && !one.draw(sketch, dice.chance(12) ? withMistake(sketch, answer) : answer) && one === use) return null;

  const { end, printed } = drawAnswer(sketch, answer);
  if (!end.size || !isWhole(sketch, answer, printed)) return null;
  for (const place of printed) sketch.claim([place], ([value]) => value === answer[place]);
  const numbers = sketch.saysNumbers ? { from: Math.min(...sketch.can.filter((value) => value >= 0)), to: Math.max(...sketch.can) } : undefined;
  const design = {
    id: "00000000-0000-4000-8000-000000000000", title: "", rules: "", colours: [], grids: sketch.grids, start: sketch.start, end,
    ...(sketch.entry === "walls" && !hasAreas(end) && { play: { borders: "divide" as const } }),
    // Dark cells are plainly left out where everything else is filled. Otherwise the author has to say it.
    ...(sketch.blocked.size && answer.some((value, place) => value === sketch.empty && !sketch.blocked.has(place)) && {
      play: { answers: { [TOOLS[sketch.entry]!]: { locks: [{ look: { paint: DARK }, role: "skip" as const }] } } },
    }),
  } satisfies Design;
  return { design, told: sketch.told, ...(numbers && { numbers }), ...(sketch.saysEmpty && { saysEmpty: true }), entry: sketch.entry, places: sketch.places, answer, isRight: sketch.isRight(answer), solutions: sketch.solutions(2) };
}

/** Something that the player could enter, whatever the rules say. */
function invented(sketch: Sketch): number[] {
  if (sketch.entry !== "walls") return sketch.places.map((_, place) => (sketch.blocked.has(place) ? sketch.empty : sketch.dice.pick(sketch.can)));
  const areas = division(sketch);
  return sketch.board.inner.map(({ cells: [a, b] }) => (areas.some((cells) => cells.includes(a!) && cells.includes(b!)) ? 0 : 1));
}

/** Leaves only those digits, letters, paints and symbols that the answer has, as the player gets no others. Tells whether there are enough. */
function settle(sketch: Sketch, answer: readonly number[]): boolean {
  const { entry, saysNumbers, saysEmpty, empty, blocked } = sketch;
  const used = new Set(answer.filter((value, place) => value >= 0 && !blocked.has(place)));
  if (entry === "digits") {
    if (!saysNumbers) sketch.can = [...Array.from({ length: Math.max(...used) + 1 }, (_, i) => i).slice(used.has(0) ? 0 : 1), ...(saysEmpty ? [empty] : [])];
    return Math.max(...used) > 0;
  }
  if (IN_CELLS.includes(entry) && entry !== "paint" && entry !== "star") {
    if (saysEmpty) used.add(empty);
    sketch.can = [...used].sort();
    return sketch.can.filter((value) => value).length > 1;
  }
  return used.has(1) && (entry !== "walls" || areasIn(sketch, answer).areas.length > 1);
}

/** The answer with another value in one place. */
function withMistake(sketch: Sketch, answer: readonly number[]): number[] {
  const { dice, can, blocked } = sketch;
  const place = dice.pick(answer.flatMap((_, i) => (blocked.has(i) ? [] : [i])));
  const others = can.filter((value) => value !== answer[place]);
  return others.length && sketch.entry !== "walls" ? answer.with(place, dice.pick(others)) : [...answer];
}

const hasAreas = (end: ReadonlyMap<Key, Mark>) => [...end.keys()].some((key) => key.startsWith("area"));

/** Whether End shows on every grid, and with everything that the player can enter, what there is to do. */
function isWhole({ grids, board, entry, places, can }: Sketch, answer: readonly number[], printed: ReadonlySet<number>): boolean {
  const drawn = answer.flatMap((value, place) => (value > 0 || (value === 0 && entry === "digits") ? [place] : [])).filter((place) => !printed.has(place));
  const ids = [...grids].flatMap(([id, grid]) => (grid.kind === "clues" ? [] : [id]));
  const isLook = entry === "paints" || entry === "symbols";
  return ids.every((id) => drawn.some((place) => places[place]!.startsWith(`${id}/`))) && board.cells.length > 0
    && (!isLook || can.every((value) => !value || drawn.some((place) => answer[place] === value)));
}

/** Draws the answer into End, and prints some of it already. */
function drawAnswer(sketch: Sketch, answer: readonly number[]): { end: Map<Key, Mark>; printed: Set<number> } {
  const { dice, entry, places, board } = sketch;
  const end = new Map<Key, Mark>();
  const percent = dice.pick([0, 0, 15, 30, 50, 70]);
  const printed = new Set(places.flatMap((_, place) => (answer[place]! >= (entry === "digits" ? 0 : 1) && dice.chance(percent) ? [place] : [])));
  const put = (kind: MarkKind, place: number, mark: Mark, name = places[place]!) =>
    (printed.has(place) ? sketch.put(kind, name, mark) : end.set(`${kind}|${name}`, mark));
  const givenInk = dice.pick([WRITTEN, "auto"] as const);
  let count = 0;
  const nextLine = () => `#${1000 + ++count}`;
  answer.forEach((value, place) => {
    if (sketch.blocked.has(place)) sketch.put("fill", places[place]!, { look: { paint: DARK } });
    else if (value === sketch.empty) return;
    else if (entry === "digits" || entry === "letters") {
      put("text", place, sketch.text(printed.has(place) ? givenInk : WRITTEN, entry === "digits" ? value : LETTERS[value - 1]!, { size: 0.6 }));
    } else if (entry === "paint" || entry === "paints") put("fill", place, { look: { paint: PAINTS[value - 1]! } });
    else if (entry === "star" || entry === "symbols") put("symbol", place, { look: { shape: SHAPES[value - 1]!, ink: WRITTEN, size: 0.6 } });
    else if (entry === "line") put("line", place, sketch.line(WRITTEN, [dice.shuffled(board.inner[place]!.cells)]), nextLine());
    else put("border", place, { look: { ink: WRITTEN, width: 0.14, dash: "solid" } });
  });
  // An author can also paint the areas instead of drawing their walls.
  if (entry === "walls" && dice.chance(50)) {
    end.clear();
    for (const cells of areasIn(sketch, answer).areas) end.set(`area|${nextLine()}`, sketch.area(dice.pick(PAINTS), cells));
  }
  return { end, printed };
}
