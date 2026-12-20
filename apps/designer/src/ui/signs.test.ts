import { describe, expect, it } from "vitest";
import { readRules } from "../document/rulesText";
import { emphasise, listed, nextItem, type Change } from "./signs";

/** A text with its selection between [ and ], or the caret at |. */
function read(marked: string): [text: string, from: number, to: number] {
  const text = marked.replace(/[[\]|]/g, "");
  const from = marked.search(/[[|]/);
  return [text, from, marked.includes("|") ? from : marked.indexOf("]") - 1];
}
function shown(text: string, change: Change | null): string | null {
  if (!change) return null;
  const done = text.slice(0, change.from) + change.text + text.slice(change.to);
  const [from, to] = change.select;
  return from === to ? `${done.slice(0, from)}|${done.slice(from)}` : `${done.slice(0, from)}[${done.slice(from, to)}]${done.slice(to)}`;
}

describe("bold and italics", () => {
  it.each<[string, "bold" | "italic", string, string]>([
    ["takes the selection", "bold", "a [word] more", "a **[word]** more"],
    ["leaves out the room around it", "bold", "a[ word ]more", "a **[word]** more"],
    ["goes away again", "bold", "a **[word]** more", "a [word] more"],
    ["goes away when its signs are selected too", "bold", "a [**word**] more", "a [word] more"],
    ["takes the word at the caret", "italic", "a wo|rd more", "a *wo|rd* more"],
    ["takes the word before the caret", "bold", "a word|", "a **word|**"],
    ["leaves the word at the caret", "italic", "a *wo|rd* more", "a wo|rd more"],
    ["ends where its words end", "bold", "- **Cage:|** more", "- **Cage:**| more"],
    ["ends inside the other kind", "italic", "a ***word|***", "a ***word*|**"],
    ["takes its empty signs back", "bold", "a **|**", "a |"],
    ["takes its own empty signs back", "bold", "a ***|***", "a *|*"],
    ["is not ended by a star that is only a star", "italic", "\\* a|*b*", "\\* *a|**b*"],
    ["makes room where no word is", "italic", "a | more", "a *|* more"],
    ["joins the other kind", "italic", "a **[word]** more", "a ***[word]*** more"],
    ["leaves the other kind", "italic", "a ***[word]*** more", "a **[word]** more"],
    ["leaves the other kind too", "bold", "a ***[word]*** more", "a *[word]* more"],
    ["takes each item of a list, without its sign", "bold", "[- one\n- two]", "- **[one**\n- **two]**"],
    ["takes the lines that do not have it yet", "bold", "[**one**\n\ntwo]", "**[one**\n\n**two]**"],
    ["goes away from all lines", "bold", "**[one**\n\n**two]**", "[one\n\ntwo]"],
    ["does nothing to an empty line", "bold", "a[\n]b", "a[\n]b"],
  ])("%s: %s", (_, kind, before, after) => {
    const [text, from, to] = read(before);
    expect(shown(text, emphasise(text, from, to, kind))).toBe(after);
  });

  it("shows what was asked for", () => {
    const [text, from, to] = read("[Cage: add\n- one\n- two]");
    const { from: a, to: b, text: done } = emphasise(text, from, to, "bold");
    const blocks = JSON.stringify(readRules(text.slice(0, a) + done + text.slice(b)));
    expect(blocks.match(/"bold":true/g)).toHaveLength(3);
    expect(blocks).not.toContain("*");
  });
});

describe("lists", () => {
  it.each<[string, boolean, string, string]>([
    ["begins at an empty line", false, "|", "- |"],
    ["takes the line at the caret", false, "a\nb|c", "a\n- bc|"],
    ["takes every line of the selection", true, "[a\nb\n\nc]", "[1. a\n2. b\n\n3. c]"],
    ["goes away again", true, "[1. a\n2. b]", "[a\nb]"],
    ["becomes the other kind", true, "[- a\n- b]", "[1. a\n2. b]"],
    ["keeps the plain line below apart", false, "|a\nb", "- a|\n\nb"],
    ["does not take a line of which nothing is selected", false, "[a\n]b", "[- a]\n\nb"],
  ])("%s", (_, ordered, before, after) => {
    const [text, from, to] = read(before);
    expect(shown(text, listed(text, from, to, ordered))).toBe(after);
  });

  it.each<[string, string, string | null]>([
    ["goes on with the next item", "- a|", "- a\n- |"],
    ["counts", "9) a|b", "9) a\n10) |b"],
    ["keeps the room before the sign", "  * a|", "  * a\n  * |"],
    ["ends the list in an empty item, below an empty line", "- a\n- |", "- a\n\n|"],
    ["takes the sign from a list without an item", "a\n\n- |", "a\n\n|"],
    ["takes the sign from the first line", "- |", "|"],
    ["is an ordinary Enter elsewhere", "a|", null],
    ["is an ordinary Enter before the sign", "|- a", null],
  ])("Enter %s", (_, before, after) => {
    const [text, from] = read(before);
    expect(shown(text, nextItem(text, from))).toBe(after);
  });
});
