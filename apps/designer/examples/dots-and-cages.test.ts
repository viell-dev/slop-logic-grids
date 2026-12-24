import { expect, it } from "vitest";
import type { Check, Proof } from "@logic-grids/engine";
import type { AreaMark, MeantRule, SymbolMark, TextMark } from "../src/document/design";
import { drawnIn, printedIn } from "../src/meaning/drawn";
import { enteredIn, type Entered } from "../src/meaning/entered";
import { Puzzle } from "../src/meaning/puzzle";
import { propose } from "../src/play/proposal";
import { Board, proofOf } from "../src/testing/boards";
import { engine, withEngine } from "../src/testing/engine";
import { example } from "../src/testing/pictures";
import { different, linesOf, pair, total } from "../src/testing/solving";

const design = example("dots-and-cages");

it("has one solution, which End shows, and needs every dot and cage", () => {
  const board = new Board(design);
  const totals = new Map(board.marks<TextMark>("text").map(([key, { text }]) => [board.at(key.slice("text|".length, key.indexOf("#"))), Number(text)]));
  const cages = board.marks<AreaMark>("area").map(([, { cells }]) => cells.map((cell) => board.at(cell)));
  const dots = board.sides<SymbolMark>("symbol").map(({ cells: [a, b] }) => pair<number>(a, b, (one, other) => one === 2 * other || other === 2 * one));
  const clues = [...dots, ...cages.map((cells) => total(cells, totals.get(cells.find((cell) => totals.has(cell))!)!))];
  expect(clues).toHaveLength(5);
  expect(proofOf(25, [1, 2, 3, 4, 5], linesOf(5, 5).map(different), clues)).toEqual({ solutions: [board.solution()], spare: 0 });
});

it.runIf(withEngine)("has rules with which the engine finds the same, and something else when they are changed", () => {
  const proposal = propose(design);
  const entered = enteredIn(design, proposal) as Entered;
  const puzzle = new Puzzle(design, entered, drawnIn(design, printedIn(proposal)).map((one) => ({ ...one, word: one.sort.kind })));
  const prove = (rules: readonly MeantRule[]) => engine.prove(puzzle.file(rules), { ms: 20_000 }) as Proof;
  const { rules } = design.meaning;
  expect(engine.check(puzzle.file(rules), puzzle.answer(entered.end), { ms: 20_000 })).toEqual({ verdict: "right" } satisfies Check);
  const { verdict, answers } = prove(rules);
  expect(verdict).toBe("one");
  expect(new Map([...puzzle.numbers(answers[0]!)].sort())).toEqual(new Map([...entered.end].sort()));
  for (const rule of rules) expect(prove(rules.filter((other) => other !== rule)).verdict).toBe("more");
  expect(prove(rules.map((rule) => ("times" in rule.with ? { ...rule, with: { ...rule.with, times: 3 } } : rule))).verdict).toBe("none");
});
