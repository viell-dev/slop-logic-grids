/**
 * Sets words in lines of a page: wraps them to a column, and stacks the paragraphs and lists of the rules. Lengths are in
 * sheet units, with x from the left edge of the column and y from its top down to the line that letters stand on.
 */
import type { Block, Run } from "../document/rulesText";
import { FACES, widthIn } from "./textShapes";

/** How wide some words are, in ems. */
export type MeasureRun = (run: Run) => number;
export const measureRun: MeasureRun = ({ text, bold, italic }) => widthIn(text, `${italic ? "italic " : ""}${bold ? 700 : 400} 100px ${FACES.sans}`);

/** Words on one line, with the place of their first letter. */
export interface Written { x: number; y: number; size: number; runs: Run[] }
/** Some lines, and what they take up. */
export interface Column { lines: Written[]; width: number; height: number }

/** The letters of the rules: a quarter of a unit high, with their lines this far apart. */
const SIZE = 0.25;
const LINE = 0.35;
/** How far the first line stands below the top of the column, so that its capitals are level with what is beside it. */
const FIRST = 0.2;
/** The room between paragraphs, between the items of a list, and between the sign of an item and its words. */
const APART = 0.17;
const ITEM = 0.08;
const AFTER_SIGN = 0.1;
/** However deep a list lies in others, its words have this much room. */
const LEAST = 1.5;

const CJK = "\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}";
/**
 * Where a line may break: after spaces, and in scripts without spaces before every character that is a letter of its own,
 * unless a bracket opens right before it.
 */
const BREAK = new RegExp(`(?<=\\s)(?=\\S)|(?<=[^\\s\\p{Ps}\\p{Pi}])(?=[${CJK}])|(?<=[${CJK}])(?=[\\p{L}\\p{N}\\p{Ps}\\p{Pi}])`, "gu");

const cut = (runs: readonly Run[], from: number, to: number): Run[] => {
  let at = 0;
  return runs.flatMap((run) => {
    const text = run.text.slice(Math.max(0, from - at), Math.max(0, to - at));
    at += run.text.length;
    return text ? [{ ...run, text }] : [];
  });
};

/** The lines of some words where they have this much room, in ems. A word that is too long for a line breaks where it must. */
export function wrapRuns(runs: readonly Run[], room: number, measured: MeasureRun = measureRun): Run[][] {
  const all = runs.map(({ text }) => text).join("");
  const width = (from: number, to: number) => cut(runs, from, to).reduce((sum, run) => sum + measured(run), 0);
  const trimmed = (from: number, to: number) => from + all.slice(from, to).trimEnd().length;
  const lines: Run[][] = [];
  let [start, long] = [0, 0];
  const end = (at: number) => {
    lines.push(cut(runs, start, trimmed(start, at)));
    [start, long] = [at, 0];
  };
  const stops = [0, ...[...all.matchAll(BREAK)].map(({ index }) => index), all.length];
  for (let i = 1; i < stops.length; i++) {
    const [from, to] = [stops[i - 1]!, stops[i]!];
    const bare = trimmed(from, to);
    if (from > start && long + width(from, bare) > room) end(from);
    if (from === start && width(from, bare) > room) {
      for (const { segment, index } of new Intl.Segmenter().segment(all.slice(from, bare))) {
        const at = from + index;
        if (at > start && width(start, at + segment.length) > room) end(at);
      }
      long = width(start, to);
    } else long += width(from, to);
  }
  end(all.length);
  return lines;
}

/** Words of one look in lines of a column, the first line standing at `y`. */
export function setWords(text: string, look: { size: number; line: number; bold?: boolean }, x: number, y: number, room: number, measured: MeasureRun = measureRun): Column {
  const lines = wrapRuns([{ text, bold: look.bold ?? false, italic: false }], room / look.size, measured);
  return {
    lines: lines.map((runs, i) => ({ x, y: y + i * look.line, size: look.size, runs })),
    width: Math.max(...lines.map((runs) => lengthOf(runs, measured))) * look.size,
    height: (lines.length - 1) * look.line,
  };
}

const lengthOf = (runs: readonly Run[], measured: MeasureRun): number => runs.reduce((sum, run) => sum + measured(run), 0);

/** The rules in a column of at most some width. It is as wide as its longest line. */
export function setRules(blocks: readonly Block[], room: number, measured: MeasureRun = measureRun): Column {
  const lines: Written[] = [];
  let [top, width] = [0, 0];
  const write = (runs: Run[], x: number) => {
    lines.push({ x, y: top + FIRST, size: SIZE, runs });
    width = Math.max(width, x + lengthOf(runs, measured) * SIZE);
  };
  const stack = (list: readonly Block[], x: number, apart: number) => list.forEach((block, i) => {
    if (i) top += apart;
    if (block.kind === "paragraph") {
      for (const line of block.lines) {
        for (const runs of wrapRuns(line, Math.max(room - x, LEAST) / SIZE, measured)) {
          write(runs, x);
          top += LINE;
        }
      }
      return;
    }
    const signs = block.items.map(({ sign }): Run => ({ text: sign || "•", bold: false, italic: false }));
    const widest = Math.max(...signs.map((sign) => measured(sign) * SIZE));
    block.items.forEach((item, n) => {
      if (n) top += block.loose ? APART : ITEM;
      const sign = signs[n]!;
      // Numbers end in one line, so that the words behind them begin in one.
      write([sign], x + widest - measured(sign) * SIZE);
      const before = top;
      stack(item.blocks, x + widest + AFTER_SIGN, block.loose ? APART : ITEM);
      if (top === before) top += LINE;
    });
  });
  stack(blocks, 0, APART);
  return { lines, width, height: top };
}
