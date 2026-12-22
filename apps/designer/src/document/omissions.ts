import { withLeftOut, type Key } from "./design";
import type { Draft, Drawing } from "./document";

/** One mark can become several, or several can trade places. A copy has no source here. */
export type Rename = readonly [from: Key | undefined, to: Key | undefined];

/** Move the author's choices in the same draft as the marks, reading all the old keys before writing any new ones. */
export function followMarks(draft: Draft, drawing: Drawing, moves: readonly Rename[]): void {
  if (drawing !== "end" || !moves.length) return;
  const play = draft.get("play", "settings");
  if (!play?.leftOut) return;
  const before = new Set(play.leftOut);
  const after = new Set(before);
  for (const [from, to] of moves) {
    if (from) after.delete(from);
    if (to) after.delete(to);
  }
  for (const [from, to] of moves) if (from && to && before.has(from)) after.add(to);
  if (after.size !== before.size || play.leftOut.some((key) => !after.has(key))) {
    draft.set("play", "settings", withLeftOut(play, [...after]));
  }
}
