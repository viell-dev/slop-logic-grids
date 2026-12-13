/**
 * Moving between the board and the clue keys below it. A key can run for many screens, so each
 * route here keeps focus and the view together: whatever is focused is brought on screen, and the
 * view never leaves the focused element behind. Nothing here reads or changes a puzzle or a mark.
 */

export type ClueKind = "shape" | "count" | "chain";
/** A key entry: a shape by its letter, a count or a path condition by its position. */
export type ClueRef = { kind: ClueKind; id: string | number };

function entryFor(ref: ClueRef): HTMLElement | null {
  return document.getElementById(`${ref.kind}-entry-${ref.id}`);
}

function linkTo(target: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`.clue-nav [aria-controls="${CSS.escape(target)}"]`);
}

const boardFrame = (): HTMLElement | null => document.getElementById("board");

/** Whether two elements can be on screen at once, however the page is scrolled. */
function fitTogether(first: Element, second: Element): boolean {
  const a = first.getBoundingClientRect();
  const b = second.getBoundingClientRect();
  return Math.max(a.bottom, b.bottom) - Math.min(a.top, b.top) <= document.documentElement.clientHeight;
}

/** Focuses an element and brings it on screen with the least scrolling. */
function focusInView(element: HTMLElement | null, block: ScrollLogicalPosition = "nearest"): boolean {
  if (element === null) return false;
  element.focus({ preventScroll: true });
  element.scrollIntoView({ block, inline: "nearest" });
  return true;
}

/**
 * After inspecting from the board: brings the entry on screen only when the board can stay there
 * too, so the focused cell is never scrolled away. Otherwise the row below the board leads to it.
 */
export function revealEntryBesideBoard(ref: ClueRef): void {
  const entry = entryFor(ref);
  const frame = boardFrame();
  if (entry !== null && frame !== null && fitTogether(entry, frame)) entry.scrollIntoView({ block: "nearest" });
}

/**
 * After choosing Show in a key: brings the board on screen. When that leaves the entry behind,
 * focus moves to the row's way back to it, so the next key press or tap returns to the same entry.
 */
export function showBoardFromEntry(ref: ClueRef): void {
  const frame = boardFrame();
  if (frame === null) return;
  const entry = entryFor(ref);
  frame.scrollIntoView({ block: "nearest" });
  if (!entry) return;
  if (fitTogether(entry, frame)) entry.scrollIntoView({ block: "nearest" });
  else focusInView(linkTo(entry.id));
}

/** Keep Show visible even when the list of comparisons fills several screens. */
export function goToEntry(ref: ClueRef): boolean {
  const entry = entryFor(ref);
  if (entry === null) return false;
  const show = entry.querySelector<HTMLElement>("button[aria-pressed]");
  if (entry.getBoundingClientRect().height > document.documentElement.clientHeight) {
    // Leave room for the focus ring and the neighboring actions, even with fractional line heights.
    return focusInView(show, "center");
  }
  entry.scrollIntoView({ block: "center" });
  return focusInView(show);
}

/** Goes to the start of a key: its heading takes focus, so reading and Tab continue from there. */
export function goToKey(kind: ClueKind): boolean {
  const section = document.getElementById(`${kind}-key`);
  if (section === null) return false;
  section.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
  section.scrollIntoView({ block: "start" });
  return true;
}

/** Focuses the row's link to a key, the nearest thing left when what had focus is gone. */
export function focusKeyLink(kind: ClueKind): boolean {
  return focusInView(linkTo(`${kind}-key`));
}

/** After removing an entry: focuses the one now in its place, or the last one. */
export function focusEntryAfterRemoval(kind: Exclude<ClueKind, "shape">, index: number, remaining: number): void {
  goToEntry({ kind, id: Math.min(index, remaining - 1) });
}

/** Brings the board on screen before the caller returns focus to the place last used on it. */
export function bringBoardIntoView(): void {
  boardFrame()?.scrollIntoView({ block: "nearest" });
}
