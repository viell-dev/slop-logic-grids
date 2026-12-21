import type { DesignDocument } from "../document/document";
import { writeDesign } from "../document/writeFile";
import type { Proposal } from "./proposal";

/** A stable browser key. Ignore drawing order in sets and maps, but keep the order of the buttons. */
export function puzzleKey(design: DesignDocument, { write, brushes, pens, division }: Proposal): string {
  const start = writeDesign({
    id: design.id, grids: new Map(design.grids), start: new Map(design.marks("start")), end: new Map(), colours: [], title: "", rules: "",
  });
  const tools = JSON.stringify([
    write && { ...write, greyAfter: undefined }, brushes, pens,
    division && { grids: division.grids, given: division.given, sidesOnly: division.sidesOnly },
  ], (_, value: unknown) => {
    if (value instanceof Map) return [...value].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
    if (value instanceof Set) return [...value].sort();
    if (value && typeof value === "object" && !Array.isArray(value)) {
      return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0));
    }
    return value;
  });
  // Two small checksums keep a large Start out of every save. This is a local cache key only.
  let a = 0x811c9dc5, b = 5381;
  for (const part of [start, tools]) for (let i = 0; i < part.length; i++) {
    a = Math.imul(a ^ part.charCodeAt(i), 16777619);
    b = Math.imul(b, 33) ^ part.charCodeAt(i);
  }
  return `logic-grids/play/1/${design.id}/${a}.${b}`;
}
