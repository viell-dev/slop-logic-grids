/** Marks go together when they are of one kind and look, and stand on one sort of place. */
import { kindOf, type Ground, type Key, type Look, type Mark, type MarkKind, type Sort } from "../document/design";
import type { DesignDocument } from "../document/document";
import { same } from "../document/same";
import { readPlace } from "../geometry/names";
import { placeOfMark } from "../sheet/markShapes";
import type { Drawn } from "./drawn";

/** Where marks on each sort of place lie, in words. */
export const GROUND_WORDS: Record<Ground, string> = {
  cell: "in cells", part: "in pieces", side: "on sides", half: "on halves of sides", corner: "on corners", spot: "inside cells", spoke: "in cells, as cuts",
  clue: "beside the grid", free: "off the grid", heavy: "heavy lines of the grid",
};

export function groundOf(document: DesignDocument, key: Key, mark: Mark): Ground | undefined {
  // A line and an area lie on many places.
  if (kindOf(key) === "line" || kindOf(key) === "area") return undefined;
  const place = placeOfMark(key, mark);
  return document.fields.of(place)?.block ? "clue" : readPlace(place)?.kind;
}

/** Gives every mark of one sort the same object, so that marks can be counted by it. */
export class Sorts {
  constructor(private readonly known: Sort[] = []) {}

  private find(kind: MarkKind, look: Look, on: Ground | undefined, text: string | undefined): Sort | undefined {
    return this.known.find((one) => one.kind === kind && one.on === on && one.text === text && same(one.look, look));
  }

  knows(kind: MarkKind, look: Look, on: Ground | undefined, text: string | undefined): boolean {
    return this.find(kind, look, on, text) !== undefined;
  }

  of(kind: MarkKind, look: Look, on: Ground | undefined, text?: string): Sort {
    let sort = this.find(kind, look, on, text);
    if (!sort) this.known.push((sort = { kind, look, ...(on && { on }), ...(text !== undefined && { text }) }));
    return sort;
  }
}

/** A longer text is no name for anything. */
const MOST_SAID = 12;

/** What a rule calls one of some marks, such as `thermometer`. `name` is what the tool that draws them is called, or for a text how it looks. */
export function wordFor({ sort: { kind, on, text }, parts }: Pick<Drawn, "sort" | "parts">, name: string): string {
  if (on === "heavy") return "box";
  if (parts) return "region";
  const lower = name.charAt(0).toLowerCase() + name.slice(1);
  const said = text !== undefined && text.length <= MOST_SAID ? `“${text.replace("#", "")}”` : "";
  if (kind === "area") return said ? `${lower} with ${said}` : lower;
  if (kind !== "text") return lower;
  if (on === "clue" || on === "part") return "clue";
  if (said && !text!.includes("#")) return said;
  const word = lower.replace(/\btext\b/, "clue");
  return said ? `${word} with ${said}` : word;
}
