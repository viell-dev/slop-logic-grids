import { CannotSay, everyAnswer, prove, readPuzzle, translate, view, check, type Puzzle } from "../src/index.ts";
import { chances, randomPuzzle } from "./randomPuzzle.ts";
import { solver } from "./solver.ts";

export type Outcome = "none" | "one" | "more" | "cannot say";

const ENOUGH = { ms: 20_000 };
const expect = (holds: boolean, text: string) => { if (!holds) throw new Error(text); };

function read(file: unknown): Puzzle {
  const { puzzle, problems } = readPuzzle(file);
  if (!puzzle) throw new Error(problems.map(({ rule, path, text }) => `Rule ${rule} at ${path?.join("/")}: ${text}`).join("\n"));
  return puzzle;
}

/** Compares the verdict on a random puzzle with what trying every answer gives, and then asks about single boards. */
export function compare(seed: number, most = 2_000): Outcome {
  const by = chances(seed + 1_000_000_007);
  const file = randomPuzzle(seed);
  const known: Record<string, Record<string, number | boolean>> = {};
  const print = (layer: string, place: string, value: number | boolean) => { (known[layer] ??= {})[place] = value; };
  const open = [...read(file).layers.values()].flatMap(({ name, places, values, empty }) => places.flatMap((place) => (
    place ? { layer: name, place: place.name, values: values ?? [false, true], ways: (values?.length ?? 2) + (empty ? 1 : 0) } : [])));
  // Something is printed at random until few enough answers are left to try them all.
  while (open.reduce((all, { ways }) => all * ways, 1) > most) {
    const [{ layer, place, values }] = open.splice(by.below(open.length), 1) as [typeof open[number]];
    print(layer, place, by.pick(values as readonly (number | boolean)[]));
  }
  const puzzle = read({ ...file, known });
  try {
    const every = everyAnswer(puzzle);
    const verdict = prove(puzzle, solver, ENOUGH);
    const right = every.size === 0 ? "none" : every.size === 1 ? "one" : "more";
    expect(verdict.answers === right, `There ${every.size === 1 ? "is 1 answer" : `are ${every.size} answers`}, but the verdict is '${verdict.answers}'.`);
    for (const answer of verdict.found) expect(every.has(view(puzzle, answer)), "An answer that was found is none.");
    if (every.size < 2) return right;

    // With one answer printed in part, others go away, until one is left at some point.
    const answer = by.pick([...every.values()]);
    for (const { name, places, hidden } of puzzle.layers.values()) {
      for (const place of places) {
        const value = place && answer.get(name)![place.index];
        if (place && !hidden && value !== null && value !== undefined && by.chance(0.6)) print(name, place.name, value);
      }
    }
    const printed = read({ ...file, known });
    const left = everyAnswer(printed).size;
    const second = prove(printed, solver, ENOUGH);
    expect(left > 0 && second.answers === (left === 1 ? "one" : "more"), `With ${JSON.stringify(known)} there are ${left} answers, but the verdict is '${second.answers}'.`);
    boards(puzzle, every, by);
    return second.answers as Outcome;
  } catch (error) {
    if (error instanceof CannotSay) return "cannot say";
    throw error;
  }
}

/** Asks the solver about boards that are filled in completely, right ones and wrong ones. */
function boards(puzzle: Puzzle, every: ReadonlyMap<string, unknown>, by: ReturnType<typeof chances>): void {
  const { conditions, read: decode } = translate(puzzle);
  for (let k = 0; k < 3; k += 1) {
    const fixed = conditions.show.map((lit) => (by.chance(0.5) ? lit : -lit));
    const { answers } = solver.solve({ ...conditions, rules: [...conditions.rules, ...fixed.map((lit): ["or", number[]] => ["or", [lit]])] }, ENOUGH);
    for (const found of answers) {
      const answer = decode(found);
      expect(check(puzzle, answer).length === 0 && every.has(view(puzzle, answer)), "The solver accepts a wrong board.");
    }
  }
}
