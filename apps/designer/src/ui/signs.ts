/** Puts the signs of bold, italics and lists into the text of the rules, and takes them out again. */

/** What goes in the place of a part of a text, and what is selected afterwards. */
export interface Change { from: number; to: number; text: string; select: readonly [from: number, to: number] }

/** The sign of a list at the beginning of a line, with the room around it. */
const SIGN = /^(\s*)([-*+]|(\d{1,9})([.)]))(\s+|$)/;

/** Where the line of some place begins and ends. */
const lineAt = (text: string, at: number): [number, number] => {
  const end = text.indexOf("\n", at);
  return [text.lastIndexOf("\n", at - 1) + 1, end < 0 ? text.length : end];
};

/** How many stars stand at a place, going one way. */
function stars(text: string, at: number, way: 1 | -1): number {
  let count = 0;
  while (text[way === 1 ? at + count : at - 1 - count] === "*") count++;
  return count;
}

/** Whether so many stars beside some words have the sign of a kind in them: three are bold and italic. */
const holds = (kind: "bold" | "italic", count: number) => (kind === "bold" ? count >= 2 : count % 2 === 1);

/** Whether words of a kind have begun before the caret and have not ended, in its own line. */
function isOpen(text: string, at: number, kind: "bold" | "italic"): boolean {
  const line = text.slice(lineAt(text, at)[0], at);
  const words = line.slice(SIGN.exec(line)?.[0].length ?? 0);
  return [...words.matchAll(/\\.|\*+/g)].filter(([sign]) => sign.startsWith("*") && holds(kind, sign.length)).length % 2 === 1;
}

/**
 * Makes the selection bold or italic, or takes that away where all of it is so already. Each line is set apart, as neither
 * kind goes on into the next item or paragraph. Without a selection it takes the word at the caret, or makes room for the
 * next words, and at the end of such words it goes on behind them. So the same key begins and ends them while typing.
 */
export function emphasise(text: string, from: number, to: number, kind: "bold" | "italic"): Change {
  const sign = kind === "bold" ? "**" : "*";
  let [start, end] = [from, to];
  if (from === to) {
    const [before, after] = [stars(text, from, -1), stars(text, from, 1)];
    if (holds(kind, after) && isOpen(text, from, kind)) {
      // Nothing was written between the signs, so they go.
      if (before) return { from: from - sign.length, to: to + sign.length, text: "", select: [from - sign.length, from - sign.length] };
      if (/\S/.test(text[from - 1]!)) return { from, to, text: "", select: [from + sign.length, from + sign.length] };
    }
    while (/[\p{L}\p{N}]/u.test(text[start - 1] ?? "")) start--;
    while (/[\p{L}\p{N}]/u.test(text[end] ?? "")) end++;
    if (start === end) return { from, to, text: sign + sign, select: [from + sign.length, from + sign.length] };
    // The caret stays where it is in the word, so that the next letter does not write over it.
    const { select, ...change } = emphasise(text, start, end, kind);
    const at = select[0] + from - start;
    return { ...change, select: [at, at] };
  }
  const parts: { from: number; to: number; has: boolean }[] = [];
  for (let at = start; at < end || !parts.length && at === start; ) {
    const [first, last] = lineAt(text, at);
    const own = first + (SIGN.exec(text.slice(first, last))?.[0].length ?? 0);
    let [a, b] = [Math.max(at, own), Math.min(end, last)];
    while (a < b && /[\s*]/.test(text[a]!)) a++;
    while (b > a && /[\s*]/.test(text[b - 1]!)) b--;
    if (a < b) {
      const around = Math.min(stars(text, a, -1), stars(text, b, 1));
      parts.push({ from: a, to: b, has: holds(kind, around) });
    }
    at = last + 1;
  }
  if (!parts.length) return { from, to, text: text.slice(from, to), select: [from, to] };
  const off = parts.every(({ has }) => has);
  let done = "";
  const [whole] = parts;
  const begin = whole!.from - (off ? sign.length : 0);
  let at = begin;
  for (const part of parts) {
    const change = off || !part.has;
    const words = text.slice(part.from, part.to);
    done += text.slice(at, part.from - (off ? sign.length : 0)) + (change && !off ? sign + words + sign : words);
    at = part.to + (off ? sign.length : 0);
  }
  const edge = !off && !parts[0]!.has ? sign.length : 0;
  const rear = !off && !parts.at(-1)!.has ? sign.length : 0;
  return { from: begin, to: at, text: done, select: [begin + edge, begin + done.length - rear] };
}

/** Makes the lines of the selection items of a list, or plain lines again where all of them are items of that kind. */
export function listed(text: string, from: number, to: number, ordered: boolean): Change {
  const start = lineAt(text, from)[0];
  // A selection that ends at the beginning of a line has nothing of that line.
  const end = lineAt(text, to > from && text[to - 1] === "\n" ? to - 1 : to)[1];
  const lines = text.slice(start, end).split("\n");
  const read = lines.map((line) => ({ line, sign: SIGN.exec(line) }));
  const some = read.some(({ line }) => line.trim());
  const isItem = ({ line, sign }: (typeof read)[number]) => (sign ? (sign[3] !== undefined) === ordered : some && !line.trim());
  const off = read.every(isItem);
  let number = 1;
  const done = read.map(({ line, sign }) => {
    const words = sign ? sign[1]! + line.slice(sign[0].length) : line;
    if (off || (some && !line.trim())) return words;
    const room = /^\s*/.exec(words)![0];
    return `${room}${ordered ? `${number++}.` : "-"} ${words.slice(room.length)}`;
  }).join("\n");
  // A plain line right below would become part of the last item.
  const next = end < text.length ? text.slice(end + 1, lineAt(text, end + 1)[1]) : "";
  const apart = !off && next.trim() && !SIGN.test(next) ? "\n" : "";
  const last = start + done.length;
  return { from: start, to: end, text: done + apart, select: from === to ? [last, last] : [start, last] };
}

/**
 * What Enter does in an item of a list: it begins the next one, and in an empty one it ends the list. An empty line stays
 * below the list then, as what stands right below it would go on with its last item.
 */
export function nextItem(text: string, at: number): Change | null {
  const [start, end] = lineAt(text, at);
  const sign = SIGN.exec(text.slice(start, end));
  if (!sign || at < start + sign[0].length) return null;
  const [all, room, mark, number, dot] = sign;
  if (!text.slice(start + all.length, end).trim()) {
    const apart = text.slice(lineAt(text, start - 1)[0], start).trim() ? "\n" : "";
    return { from: start, to: end, text: apart, select: [start + apart.length, start + apart.length] };
  }
  const next = `\n${room}${number === undefined ? mark : `${Number(number) + 1}${dot}`} `;
  return { from: at, to: at, text: next, select: [at + next.length, at + next.length] };
}
