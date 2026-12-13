/** Whether two hint lists hold the same text in the same order, whatever arrays hold them. */
export function sameHints(first: readonly string[], second: readonly string[]): boolean {
  return first.length === second.length && first.every((text, index) => text === second[index]);
}

/** Returns a copy of `list` with the item at `from` moved to `to`; out-of-range moves change nothing. */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  const copy = [...list];
  if (from === to || from < 0 || to < 0 || from >= copy.length || to >= copy.length) return copy;
  const [item] = copy.splice(from, 1) as [T];
  copy.splice(to, 0, item);
  return copy;
}

export const plural = (count: number, noun: string): string => `${count} ${noun}${count === 1 ? "" : "s"}`;

/**
 * How far a player has read: `revealed` pages are open to them, and `page` is the one on screen, or
 * `null` while the hints are hidden. Pages past `revealed` stay unread and their text off the page.
 */
export interface HintProgress {
  revealed: number;
  page: number | null;
}

export const NO_PROGRESS: HintProgress = { revealed: 0, page: null };

/** Opens the next unread page and shows it. Nothing changes once every page is revealed. */
export function revealNext(progress: HintProgress, total: number): HintProgress {
  if (progress.revealed >= total) return progress;
  return { revealed: progress.revealed + 1, page: progress.revealed };
}

/** Turns to another revealed page. A step past the last revealed page is refused, never a reveal. */
export function turnPage(progress: HintProgress, step: -1 | 1): HintProgress {
  if (progress.page === null) return progress;
  const page = progress.page + step;
  if (page < 0 || page >= progress.revealed) return progress;
  return { ...progress, page };
}

export function hidePages(progress: HintProgress): HintProgress {
  return { ...progress, page: null };
}

/** Shows the revealed pages again from the latest one, without revealing more. */
export function showPages(progress: HintProgress): HintProgress {
  if (progress.revealed === 0) return progress;
  return { ...progress, page: progress.revealed - 1 };
}

/** The count line that stays visible whatever page is shown. */
export function remainingText(total: number, revealed: number): string {
  const hidden = total - revealed;
  if (hidden <= 0) return total === 1 ? "The hint is revealed" : `All ${total} hints revealed`;
  if (revealed === 0) return total === 1 ? "1 hint, not revealed yet" : `${total} hints, none revealed yet`;
  return `${hidden} of ${total} ${total === 1 ? "hint" : "hints"} still hidden`;
}
