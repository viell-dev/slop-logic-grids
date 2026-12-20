/**
 * Reads the formatting of the rules: paragraphs, bold, italics, the two kinds of lists, and the backslash that turns a
 * sign back into a character. It gives plain data, from which the panel and the exported page build their text. Every
 * other part of Markdown stays as it was typed, and nothing here knows what a rule means.
 */
import MarkdownIt, { type Token } from "markdown-it";

/** Some characters that look the same. */
export interface Run { text: string; bold: boolean; italic: boolean }
/** One line break stays a line break, so a paragraph is a list of lines. */
export interface Paragraph { kind: "paragraph"; lines: Run[][] }
/** The sign before an item is its number, or empty for a bullet. A loose list has room between its items. */
export interface List { kind: "list"; ordered: boolean; loose: boolean; items: { sign: string; blocks: Block[] }[] }
export type Block = Paragraph | List;

const reader = new MarkdownIt("zero", { maxNesting: 100 }).enable(["list", "emphasis", "balance_pairs", "escape", "newline"]);

export function readRules(text: string): Block[] {
  const root: Block[] = [];
  /** Where the next block goes, and the lists that are open around it. */
  const into: Block[][] = [root];
  const lists: { list: List; next: number }[] = [];
  for (const token of reader.parse(text, {})) {
    const open = lists.at(-1);
    switch (token.type) {
      case "bullet_list_open":
      case "ordered_list_open": {
        const list: List = { kind: "list", ordered: token.type === "ordered_list_open", loose: false, items: [] };
        into.at(-1)!.push(list);
        lists.push({ list, next: Number(token.attrGet("start") ?? 1) });
        break;
      }
      case "list_item_open": {
        const item = { sign: open!.list.ordered ? `${open!.next++}${token.markup}` : "", blocks: [] };
        open!.list.items.push(item);
        into.push(item.blocks);
        break;
      }
      case "list_item_close": into.pop(); break;
      case "bullet_list_close":
      case "ordered_list_close": lists.pop(); break;
      case "paragraph_open": if (open && !token.hidden) open.list.loose = true; break;
      case "inline": into.at(-1)!.push({ kind: "paragraph", lines: linesOf(token.children ?? []) }); break;
    }
  }
  return root;
}

function linesOf(tokens: readonly Token[]): Run[][] {
  const lines: Run[][] = [[]];
  let [bold, italic] = [0, 0];
  for (const { type, content } of tokens) {
    if (type === "strong_open") bold++;
    else if (type === "strong_close") bold--;
    else if (type === "em_open") italic++;
    else if (type === "em_close") italic--;
    else if (type === "softbreak" || type === "hardbreak") lines.push([]);
    else if (content) {
      const line = lines.at(-1)!, last = line.at(-1);
      if (last && last.bold === bold > 0 && last.italic === italic > 0) last.text += content;
      else line.push({ text: content, bold: bold > 0, italic: italic > 0 });
    }
  }
  return lines;
}
