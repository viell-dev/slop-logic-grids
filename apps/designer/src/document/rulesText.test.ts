import { describe, expect, it } from "vitest";
import { readRules, type Block, type Run } from "./rulesText";

/** The formatted text in short: bold between [ and ], italics between ( and ), lines at /, and items after their sign. */
const run = ({ text, bold, italic }: Run) => `${bold ? "[" : ""}${italic ? "(" : ""}${text}${italic ? ")" : ""}${bold ? "]" : ""}`;
const short = (blocks: readonly Block[]): string[] => blocks.flatMap((block) =>
  block.kind === "paragraph" ? [block.lines.map((line) => line.map(run).join("")).join(" / ")]
    : block.items.map(({ sign, blocks: inside }) => `${sign || "•"}${block.loose ? "  " : " "}${short(inside).join(" | ")}`));

describe("the rules", () => {
  it.each<[string, string, string[]]>([
    ["bold and italics, also inside of each other", "**Cage:** adds *up* to ***its*** total, **and _so_ on**", ["[Cage:] adds (up) to [(its)] total, [and ][(so)][ on]"]],
    ["paragraphs, in which one line break stays one", "One\nTwo\n\nThree", ["One / Two", "Three"]],
    ["a bulleted list, also right after a line", "Rules:\n- one\n- **two**\n  and more", ["Rules:", "• one", "• [two] / and more"]],
    ["a numbered list, which counts from its first number", "3. three\n4. four\n9. five", ["3. three", "4. four", "5. five"]],
    ["a number with a bracket", "1) one", ["1) one"]],
    ["a list in a list", "- one\n  - inside\n- two", ["• one | • inside", "• two"]],
    ["items with room between them, and two paragraphs in one", "- one\n\n- two\n\n  more", ["•  one", "•  two | more"]],
    ["a sign after a backslash", "\\*not\\* \\- 5\\. five", ["*not* - 5. five"]],
    ["nothing", " \n\n", []],
  ])("show %s", (_, text, expected) => {
    expect(short(readRules(text))).toEqual(expected);
  });

  it.each([
    "> points at the smaller number", "# is a wall", "## too", "`code`", "~~gone~~", "[a](https://example.org)", "![a](b.png)", "<b>x</b>", "<!-- x -->",
    "&amp; and &copy;", "https://example.org", "| a | b |", "---", "***", "___", "2 * 3 * 4", "a_b_c", "snake_case_name", "[x]: y",
  ])("leave %s as it was typed, and bold still works beside it", (typed) => {
    expect(short(readRules(`${typed}\n**so**`))).toEqual([`${typed} / [so]`]);
  });

  it("keep code and headings as they are over several lines", () => {
    expect(short(readRules("Title\n===\n```\nx\n```"))).toEqual(["Title / === / ``` / x / ```"]);
  });

  it("read a very long or deeply nested text without delay", () => {
    const began = performance.now();
    for (const text of ["*".repeat(50_000), "**a ".repeat(20_000), "- ".repeat(5_000), "[".repeat(50_000), "\\".repeat(50_000)]) readRules(text);
    expect(performance.now() - began).toBeLessThan(3000);
  });
});
