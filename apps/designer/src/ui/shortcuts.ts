/** Option on a Mac can produce a symbol or start a dead key. Keep ordinary letters in the user's layout. */
export const mac = navigator.platform.startsWith("Mac");
export const altName = mac ? "⌥" : "Alt";

// Some browsers report Option as AltGraph. On other layouts AltGr is for typing.
export const altGr = (event: KeyboardEvent) => !mac && event.getModifierState("AltGraph");

export function shortcutLetter(event: KeyboardEvent): string {
  const key = event.key.toLowerCase();
  if (event.altKey && !/^[a-z]$/.test(key) && /^Key[A-Z]$/.test(event.code)) return event.code.slice(3).toLowerCase();
  return key;
}

export const numberKey = (event: KeyboardEvent) =>
  /^Digit(\d)$/.exec(event.code)?.[1] ?? (/^Numpad\d$/.test(event.code) && /^\d$/.test(event.key) ? event.key : undefined);
