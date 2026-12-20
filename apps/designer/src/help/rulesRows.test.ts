import { expect, it } from "vitest";
import { readRules, type Block } from "../document/rulesText";
import { RULES_HELP } from "./rulesRows";

/** What each row shows: `<b>` and `<i>` around words, `|` at the end of a line, and the items of a list in brackets. */
const SHOWS: Record<string, string[]> = {
  "Two stars make bold, one makes italics.": ["<b>Cage:</b> an <i>odd</i> total."],
  "A hyphen begins a list. Enter continues it.": ["[•Walls block the way.][•Every dot is visited.]"],
  "A number begins a numbered list.": ["[1.Colour the cells.][2.Count the rest.]"],
  "An empty line begins a new paragraph.": ["Shade two cells in a row.", "They never touch."],
  "Every other sign stays as typed.": ["> points at the <b>smaller</b> one.|# is a wall."],
  "A backslash takes a sign's meaning away.": ["- stands for minus."],
};
const marked = (text: string, sign: string, on: boolean) => (on ? `<${sign}>${text}</${sign}>` : text);
const show = (block: Block): string => block.kind === "list"
  ? block.items.map(({ sign, blocks }) => `[${sign || "•"}${blocks.map(show).join(" ")}]`).join("")
  : block.lines.map((line) => line.map(({ text, bold, italic }) => marked(marked(text, "i", italic), "b", bold)).join("")).join("|");

it("shows what each caption says, in few words", () => {
  expect(Object.fromEntries(RULES_HELP.map(({ caption, typed }) => [caption, readRules(typed).map(show)]))).toEqual(SHOWS);
  for (const { caption } of RULES_HELP) expect(caption.split(/\s+/).length, caption).toBeLessThanOrEqual(8);
});
