import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import {
  createRuleProposal,
  decodeDigitPuzzle,
  formatDigitPuzzle,
  parseRuleJson,
  reviewRuleProposal,
} from "../src/index.ts";
import { answerOf, solveByCells, solveByExactCover } from "./enumerate-digits.ts";
import { solvesShading } from "./enumerate-shading.ts";
import { repoRoot } from "./fixtures.ts";

it("detects repeated keys in one object, even across escapes, without reading punctuation inside text", () => {
  const plan = {
    assumptions: ['The text "}[" and "op": 3 belong to this note.', "\\", "🙂"],
    changes: [{ op: "one" }, { op: "two" }],
  };
  expect(parseRuleJson(JSON.stringify(plan))).toEqual(plan);
  expect(() => parseRuleJson('[{"op": "one", "\\u006fp" : "two"}]')).toThrow(/repeated key "op"/i);
  expect(() => parseRuleJson('{"a": 0, "nested": {"a": 1}, "a": 2}')).toThrow(/repeated key/i);
  expect(() => parseRuleJson("[".repeat(65) + "]".repeat(65))).toThrow(/nesting/);
  expect(() => parseRuleJson("private text")).toThrow(/^The file is not valid JSON\.$/);
});

const example = (name: string) => readFileSync(join(repoRoot, "examples", "rule-proposals", name), "utf8");

it("preserves independent shading even if the plan includes otherwise valid changes", () => {
  const rows = [null, null, null, null];
  const base = {
    ...decodeDigitPuzzle(parseRuleJson(example("shading.logic-grid.json"))),
    version: 13,
    rules: { boxes: null, groups: [], shading: { rows, columns: [...rows], digits: null } },
  };
  const plan = parseRuleJson(example("shading.plan.json"));
  expect(() => createRuleProposal(base, plan)).toThrow(/independent/);
  expect(base.rules.shading).toEqual({ rows, columns: [...rows], digits: null });
});

it.each([
  { name: "offsets", count: 5, answer: "1234432121433412" },
  { name: "shading", count: 12, answer: "1243431221343421" },
])("the $name example narrows $count answers to one", ({ name, count, answer }) => {
  const text = example(`${name}.logic-grid.json`);
  const base = decodeDigitPuzzle(parseRuleJson(text));
  expect(formatDigitPuzzle(base)).toBe(text);
  const proposal = createRuleProposal(base, parseRuleJson(example(`${name}.plan.json`)));
  const { puzzle } = reviewRuleProposal(base, parseRuleJson(JSON.stringify(proposal)));
  const saved = decodeDigitPuzzle(parseRuleJson(formatDigitPuzzle(puzzle)));
  expect(saved).toEqual(puzzle);
  // Enumerate the original boards first. Evaluate each against all the expanded rules together.
  const all = solveByCells(base);
  expect(all).toHaveLength(count);
  expect(new Set(solveByExactCover(base))).toEqual(new Set(all));
  expect(all.filter((grid) => solvesShading(saved, answerOf(grid)))).toEqual([answer]);
});
