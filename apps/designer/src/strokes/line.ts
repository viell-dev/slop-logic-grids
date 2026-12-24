import type { Key, LineMark } from "../document/design";
import type { DesignDocument, Draft, Drawing } from "../document/document";
import { isClosed, isOnLine, lineKeys, runsThrough, withStretch, writeWithout } from "../document/lines";
import { looksLike, sameSort } from "../document/rules";
import type { Place } from "../geometry/names";
import type { Decide } from "./steps";

/** What a drag does, which its first stretch decides: it erases, the right button erases, or it draws into a line. */
type Plan = { does: "erase" } | { does: "take" } | { does: "draw"; key: Key };

/** Shared by Line and Connect. True when the step draws, so a cross can go in the same step. */
export function lineWriter(
  document: DesignDocument, draft: Draft, drawing: Drawing, mark: LineMark,
  keys: { erase: boolean; ctrl: boolean },
  play?: { locked: (line: LineMark) => boolean; directed?: boolean },
) {
  const number = () => document.nextNumber();
  const lines = () => lineKeys(document.marks(drawing));
  const get = (key: Key) => draft.get(drawing, key) as LineMark;
  /**
   * The lines that were of the same sort when the drag began, and what it leaves of them. A piece that has lost an end of
   * its line would be of another sort by itself, and a drag along a whole arrow takes all of it.
   */
  const alike = new Set(lines().filter((key) => sameSort("line", get(key), mark, get(key).runs[0]![0]!)));
  /** The line this drag began, which a drag that keeps apart compares with the others at its end. */
  let begun: Key | null = null;
  const plan = (a: Place, b: Place): Plan => {
    if (keys.erase) return { does: "take" };
    // A drag that decides anew, as a straight piece does at every move, keeps the number it was given.
    const fresh = () => ({ does: "draw" as const, key: (begun ??= `line|#${number()}`) });
    if (keys.ctrl || mark.look.apart) return fresh();
    const sorts = lines().filter((key) => sameSort("line", get(key), mark, a));
    const along = sorts.filter((key) => runsThrough(get(key), a, b));
    if (along.some((key) => looksLike(get(key), mark))) return { does: "erase" };
    // Joining the beginning of an existing line can reverse a drag. A directed answer must keep its own way.
    if (along.length || play?.directed) return fresh();
    // It leaves a line of the same look: it goes on from its end, or else branches from its middle.
    const own = sorts.filter((key) => looksLike(get(key), mark) && isOnLine(get(key), a));
    const from = own.findLast((key) => endsAt(get(key), a)) ?? own.at(-1);
    return from === undefined ? fresh() : { does: "draw", key: from };
  };
  if (mark.look.apart && !keys.ctrl && !keys.erase) draft.settle(() => {
    if (begun === null) return;
    const drawn = get(begun);
    if (drawn && play?.locked(drawn)) draft.set(drawing, begun, undefined);
    else keepApart(draft, drawing, begun, lines());
  });
  return (a: Place, b: Place, decide: Decide) => {
    const decided = decide(() => plan(a, b));
    const through = lines().filter((key) => runsThrough(get(key), a, b));
    if (decided.does === "take") {
      // The right button takes the stretch from the line drawn last, whatever its look.
      const top = through.at(-1);
      if (top !== undefined) writeWithout(draft, drawing, top, a, b, number);
      return;
    }
    // The stretch is taken from the other lines of the same sort, unless Ctrl keeps both or every drag keeps apart.
    const takes = decided.does === "erase" || !(keys.ctrl || mark.look.apart);
    for (const key of through) {
      if (takes && key !== (decided.does === "draw" ? decided.key : null) && (alike.has(key) || sameSort("line", get(key), mark, a))) {
        for (const piece of writeWithout(draft, drawing, key, a, b, number, !!play)) alike.add(piece);
      }
    }
    if (decided.does !== "draw") return;
    let { key } = decided;
    // A printed stretch in Play can split a drag into several disconnected pieces.
    if (get(key) && !isOnLine(get(key), a)) {
      if (!play || mark.look.apart) return;
      key = lines().findLast((other) => looksLike(get(other), mark) && isOnLine(get(other), a)) ?? `line|#${number()}`;
    }
    draft.set(drawing, key, withStretch(get(key), mark.look, a, b));
    return true;
  };
}

/** Whether a stop is where a line can go on: the end of a run, but not where a closed line closes. */
function endsAt(line: LineMark, stop: Place): boolean {
  if (isClosed(line) && line.runs[0]![0] === stop) return false;
  return line.runs[0]![0] === stop || line.runs.some((run) => run.at(-1) === stop);
}

/**
 * Where every drag keeps apart, a line is the same sort as another only when it runs exactly the same way, and that is
 * known only at the end of the drag. Then the same look erases both, and another look takes the place of the old one.
 */
function keepApart(draft: Draft, drawing: Drawing, drawn: Key, keys: readonly Key[]): void {
  const line = draft.get(drawing, drawn) as LineMark | undefined;
  if (!line) return;
  for (const key of keys) {
    const other = draft.get(drawing, key) as LineMark | undefined;
    if (key === drawn || !other || !sameSort("line", other, line, line.runs[0]![0]!)) continue;
    draft.set(drawing, key, undefined);
    if (looksLike(other, line)) draft.set(drawing, drawn, undefined);
  }
}
