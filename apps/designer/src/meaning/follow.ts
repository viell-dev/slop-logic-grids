/** What is said about all marks of a look goes along when all of them get another one. */
import type { DesignDocument, Draft } from "../document/document";
import { propose } from "../play/proposal";
import { drawnIn, printedIn, type Drawn } from "./drawn";

const drawnNow = (document: DesignDocument): Drawn[] => drawnIn(document, printedIn(propose(document)));

/** Looks at the marks before a draft changes them, and once more when it is kept. */
export function followLooks(document: DesignDocument, draft: Draft): void {
  if (!Object.keys(document.meaning.marks).length) return;
  const before = drawnNow(document);
  draft.settle(() => {
    const { meaning } = document;
    const after = drawnNow(document);
    const lost = before.filter(({ id, keys }) => id in meaning.marks && keys.length && !after.some((one) => one.id === id && one.keys.length));
    const moved = lost.flatMap(({ id, keys }) => {
      const left = keys.filter((key) => document.get("start", key));
      const now = left.length ? after.find((one) => !(one.id in meaning.marks) && left.every((key) => one.keys.includes(key))) : undefined;
      const { about } = meaning.marks[id]!;
      return now ? [[id, { ...now.sort, ...(about !== undefined && { about }) }] as const] : [];
    });
    if (moved.length) draft.set("meaning", "all", { ...meaning, marks: { ...meaning.marks, ...Object.fromEntries(moved) } });
  });
}
