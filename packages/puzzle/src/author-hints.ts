/** The most written hints a puzzle may carry. A puzzle without hints omits `authorHints`. */
export const MAX_AUTHOR_HINTS = 16;

/** The most Unicode scalar values (characters) in one written hint. */
export const MAX_AUTHOR_HINT_LENGTH = 500;

/** A character other than Unicode `White_Space` and U+FEFF, the byte order mark. */
const hasContent = /[^\p{White_Space}\uFEFF]/u;

/**
 * Explains why `text` cannot be a written hint, or returns `null` when it can: it must be well
 * formed, hold 1 to `MAX_AUTHOR_HINT_LENGTH` Unicode scalar values, and contain at least one
 * character other than Unicode `White_Space` and U+FEFF. The text is otherwise kept exactly as
 * written, including surrounding whitespace and line breaks. The decoders use this check, so an
 * editor can show the same message before saving.
 */
export function authorHintProblem(text: string): string | null {
  if (!text.isWellFormed()) return "The hint contains an unpaired surrogate";
  if (text === "") return "The hint is empty";
  if ([...text].length > MAX_AUTHOR_HINT_LENGTH) {
    return `The hint is longer than ${MAX_AUTHOR_HINT_LENGTH} characters`;
  }
  if (!hasContent.test(text)) return "The hint contains only whitespace";
  return null;
}
