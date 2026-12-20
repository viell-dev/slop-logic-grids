import { describe, expect, it } from "vitest";
import { readRules, type Run } from "../document/rulesText";
import { setRules, setWords, wrapRuns, type MeasureRun } from "./flow";

/** Every character is one em wide, and a bold one two. */
const even: MeasureRun = ({ text, bold }) => [...text].length * (bold ? 2 : 1);
const plain = (text: string): Run[] => [{ text, bold: false, italic: false }];
const shown = (lines: readonly (readonly Run[])[]) => lines.map((runs) => runs.map(({ text, bold }) => (bold ? `[${text}]` : text)).join(""));
const wrapped = (text: string, room: number) => shown(wrapRuns(plain(text), room, even));

describe("wrapping words", () => {
  it.each<[string, string, number, string[]]>([
    ["breaks at spaces, which then do not count", "one two three", 7, ["one two", "three"]],
    ["fills a line to its end", "one two", 7, ["one two"]],
    ["keeps several spaces within a line", "a   b c", 5, ["a   b", "c"]],
    ["breaks a word that is longer than a line", "a abcdefgh ij", 4, ["a", "abcd", "efgh", "ij"]],
    ["goes on behind the rest of such a word", "abcdef gh", 5, ["abcde", "f gh"]],
    ["breaks scripts without spaces between their letters", "数字を入れる。", 4, ["数字を入", "れる。"]],
    ["keeps a bracket with what it opens", "数字「数」", 3, ["数字", "「数」"]],
    ["keeps what makes one character together", "👩‍👩‍👧é", 1, ["👩‍👩‍👧", "é"]],
    ["keeps a line without words", "", 4, [""]],
  ])("%s", (_, text, room, lines) => {
    const one: MeasureRun = ({ text: own }) => [...new Intl.Segmenter().segment(own)].length;
    expect(shown(wrapRuns(plain(text), room, one))).toEqual(lines);
  });

  it("keeps bold words in their line, and measures them as bold", () => {
    const runs: Run[] = [{ text: "Cage", bold: true, italic: false }, { text: ": adds up", bold: false, italic: false }];
    expect(shown(wrapRuns(runs, 14, even))).toEqual(["[Cage]: adds", "up"]);
    expect(shown(wrapRuns(runs, 13, even))).toEqual(["[Cage]:", "adds up"]);
  });

  it("makes no line wider than its room, as long as one character fits", () => {
    const text = "Every row holds 1 to 9, and extraordinarilylongwords 数字 stay inside - always.";
    for (let room = 1; room < 40; room++) for (const line of wrapped(text, room)) expect([...line].length).toBeLessThanOrEqual(room);
    for (let room = 1; room < 40; room++) expect(wrapped(text, room).join("").replace(/\s/g, "")).toBe(text.replace(/\s/g, ""));
  });

  it("wraps very long rules without delay", () => {
    const began = performance.now();
    wrapRuns(plain("word ".repeat(20_000)), 30, even);
    wrapRuns(plain("x".repeat(20_000)), 30, even);
    expect(performance.now() - began).toBeLessThan(4000);
  });
});

describe("a column of rules", () => {
  const set = (text: string, room = 7) => setRules(readRules(text), room, even);
  const at = (text: string, room?: number) => set(text, room).lines.map(({ x, y, runs }) => [Number(x.toFixed(3)), Number(y.toFixed(3)), runs.map((run) => run.text).join("")]);

  it("stacks paragraphs and lists, and puts every sign before its words", () => {
    expect(at("One\ntwo\n\n- a\n- b\n\nEnd")).toEqual([
      [0, 0.2, "One"], [0, 0.55, "two"], [0, 1.07, "•"], [0.35, 1.07, "a"], [0, 1.5, "•"], [0.35, 1.5, "b"], [0, 2.02, "End"],
    ]);
  });

  it("ends the numbers of a list in one line, and lets its words begin in one", () => {
    const lines = at("9. nine\n10. ten");
    expect(lines.map(([x, , text]) => [x, text])).toEqual([[0.25, "9."], [0.85, "nine"], [0, "10."], [0.85, "ten"]]);
  });

  it("wraps the words of an item behind its sign", () => {
    expect(at("- ab cd ef", 1.6).map(([x, , text]) => [x, text])).toEqual([[0, "•"], [0.35, "ab cd"], [0.35, "ef"]]);
  });

  it("is as wide as its longest line and as high as all of them", () => {
    expect(set("abcd\nab")).toMatchObject({ width: 1, height: 0.7 });
    expect(set("")).toEqual({ lines: [], width: 0, height: 0 });
    expect(set("-")).toMatchObject({ height: 0.35 });
  });

  it("gives words room also where lists lie deep in lists", () => {
    const { lines, width } = set(Array.from({ length: 30 }, (_, i) => `${"  ".repeat(i)}- ab cd`).join("\n"));
    expect(lines.every(({ x, runs, size }) => x + even(runs[0]!) * size <= width + 1e-9)).toBe(true);
    expect(lines.filter(({ runs }) => runs[0]!.text !== "•")).toHaveLength(30);
  });
});

it("sets words of one look in lines from a place on", () => {
  expect(setWords("ab cd", { size: 0.5, line: 0.6, bold: true }, 1, 2, 2, even)).toEqual({
    lines: [{ x: 1, y: 2, size: 0.5, runs: [{ text: "ab", bold: true, italic: false }] }, { x: 1, y: 2.6, size: 0.5, runs: [{ text: "cd", bold: true, italic: false }] }],
    width: 2, height: 0.6,
  });
});
