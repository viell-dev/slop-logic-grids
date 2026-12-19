/** What End adds to Start, as the panel lists it: by look and by where it lies, so that a stray mark shows at once. */
import { kindOf, type Key, type Mark, type TextMark } from "../document/design";
import type { DesignDocument } from "../document/document";
import { same } from "../document/same";
import { hasGiven, startSays } from "../document/says";
import { plural } from "../geometry/kinds";
import { readPlace } from "../geometry/names";
import { placeOfMark } from "../sheet/markShapes";
import type { Toolset } from "../tools/readyMade";
import { settingsOf } from "../tools/settingsOf";
import type { Using } from "../tools/toolbox";
import { counted, nameOf } from "./selected";
import { toolWords } from "./words";

/** Some marks of End, which a click selects. */
export interface Group {
  keys: readonly Key[];
  /** What draws marks like them, and for texts what the first one says. */
  using: Using;
  text: string | undefined;
  /** The ready-made tool that draws them, or else their look in words. */
  name: string;
  /** What they are and where they lie: `text in cells`. */
  what: string;
}

export interface Added {
  /** How many marks say something that Start does not. */
  words: string;
  groups: Group[];
  /** Marks that have come to say the same as Start, as it was changed beneath them, and texts that say something else than the one beneath. */
  again: readonly Key[];
  differ: readonly Key[];
}

/** Where marks on each sort of place lie. */
const WHERE: Record<string, string> = {
  cell: "in cells", part: "in pieces", side: "on sides", half: "on halves of sides", corner: "on corners", spot: "inside cells", spoke: "in cells, as cuts", free: "off the grid",
};

export function addedBy(document: DesignDocument, toolsets: readonly Toolset[]): Added {
  const groups: { keys: Key[]; mark: Mark; using: Using; where: string }[] = [];
  const [again, differ]: [Key[], Key[]] = [[], []];
  for (const [key, mark] of document.marks("end")) {
    if (startSays(document, key, mark)) {
      again.push(key);
      continue;
    }
    if (overGiven(document, key, mark)) differ.push(key);
    const where = whereWords(document, key, mark);
    const group = groups.find((one) => one.using.tool === kindOf(key) && one.where === where && same(one.mark.look, mark.look));
    if (group) group.keys.push(key);
    else groups.push({ keys: [key], mark, using: settingsOf(document.fields, key, mark), where });
  }
  return {
    words: counted(document.marks("end").size - again.length, "mark"),
    groups: groups.sort((a, b) => b.keys.length - a.keys.length).map(({ keys, mark, using, where }) => ({
      keys,
      using,
      text: "text" in mark ? mark.text : undefined,
      // A fill goes by its colour, as the tools that paint one have names that say where it is used.
      name: (using.tool === "fill" ? undefined : nameOf(toolsets, using.tool, mark)) ?? toolWords(using),
      what: [using.tool === "text" ? "text" : plural(using.tool, keys.length), where].filter(Boolean).join(" "),
    })),
    again,
    differ,
  };
}

/** Whether a text stands where Start has another one. */
const overGiven = (document: DesignDocument, key: Key, mark: Mark): boolean =>
  kindOf(key) === "text" && (mark as TextMark).text !== "" && hasGiven(document, placeOfMark(key, mark));

function whereWords(document: DesignDocument, key: Key, mark: Mark): string {
  // A line and an area lie on many places.
  if (kindOf(key) === "line" || kindOf(key) === "area") return "";
  const place = placeOfMark(key, mark);
  return document.fields.of(place)?.block ? "in clues" : WHERE[readPlace(place)?.kind ?? ""] ?? "";
}
