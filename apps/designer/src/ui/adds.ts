/** What End adds to Start, as the panel lists it: by look and by where it lies, so that a stray mark shows at once. */
import { kindOf, type Key, type Mark, type Sort, type TextMark } from "../document/design";
import type { DesignDocument } from "../document/document";
import { hasGiven, startSays } from "../document/says";
import { plural } from "../geometry/kinds";
import { GROUND_WORDS, groundOf, Sorts } from "../meaning/sorts";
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

/** What was found out about a mark: whether Start has another text there, and its sort, or none if it says the same as Start. */
interface Note { differs: boolean; sort: Sort | null }

/**
 * Lists what End adds to Start, anew after every step. An End can have tens of thousands of marks, so what was found out
 * about each of them is remembered until that mark changes, or Start or a grid does.
 */
export class EndAdds {
  private readonly notes = new Map<Key, Note>();
  private sorts = new Sorts();

  constructor(private readonly document: DesignDocument) {
    document.onTouched((touched) => {
      for (const { map, key } of touched) {
        if (map === "end") this.notes.delete(key);
        else if (map !== "about" && map !== "play" && map !== "meaning") this.forget();
      }
    });
  }

  list(toolsets: readonly Toolset[]): Added {
    const { document } = this;
    const lines = new Map<Sort, { keys: Key[]; mark: Mark }>();
    const [again, differ]: [Key[], Key[]] = [[], []];
    for (const [key, mark] of document.marks("end")) {
      const { sort, differs } = this.noteOn(key, mark);
      if (!sort) {
        again.push(key);
        continue;
      }
      if (differs) differ.push(key);
      const line = lines.get(sort);
      if (line) line.keys.push(key);
      else lines.set(sort, { keys: [key], mark });
    }
    return {
      words: counted(document.marks("end").size - again.length, "mark"),
      groups: [...lines].sort(([, a], [, b]) => b.keys.length - a.keys.length).map(([sort, { keys, mark }]) => groupOf(document, sort, keys, mark, toolsets)),
      again,
      differ,
    };
  }

  private noteOn(key: Key, mark: Mark): Note {
    let note = this.notes.get(key);
    if (!note) {
      const { document } = this;
      note = startSays(document, key, mark)
        ? { differs: false, sort: null }
        : { differs: overGiven(document, key, mark), sort: this.sorts.of(kindOf(key), mark.look, groundOf(document, key, mark)) };
      this.notes.set(key, note);
    }
    return note;
  }

  private forget(): void {
    this.notes.clear();
    this.sorts = new Sorts();
  }
}

/** Some marks of one sort as a list shows them. The first one of them is `mark`. */
export function groupOf({ fields }: DesignDocument, { on }: Pick<Sort, "on">, keys: readonly Key[], mark: Mark, toolsets: readonly Toolset[]): Group {
  const using = settingsOf(fields, keys[0]!, mark);
  return {
    keys,
    using,
    text: "text" in mark ? mark.text : undefined,
    // A fill goes by its colour, as the tools that paint one have names that say where it is used.
    name: (using.tool === "fill" ? undefined : nameOf(toolsets, using.tool, mark)) ?? toolWords(using),
    what: on === "heavy" ? GROUND_WORDS[on] : [using.tool === "text" ? "text" : plural(using.tool, keys.length), on && GROUND_WORDS[on]].filter(Boolean).join(" "),
  };
}

/** Whether a text stands where Start has another one. */
const overGiven = (document: DesignDocument, key: Key, mark: Mark): boolean =>
  kindOf(key) === "text" && (mark as TextMark).text !== "" && hasGiven(document, placeOfMark(key, mark));
