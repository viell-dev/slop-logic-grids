/** The help for the rules: what is typed, and beside it what the designer itself makes of that. */
export interface RulesRow {
  caption: string;
  typed: string;
  /** The keys that put the signs in. */
  keys?: readonly string[];
}

export const RULES_HELP: readonly RulesRow[] = [
  { caption: "Two stars make bold, one makes italics.", typed: "**Cage:** an *odd* total.", keys: ["Ctrl+B", "Ctrl+I"] },
  { caption: "A hyphen begins a list. Enter continues it.", typed: "- Walls block the way.\n- Every dot is visited." },
  { caption: "A number begins a numbered list.", typed: "1. Colour the cells.\n2. Count the rest." },
  { caption: "An empty line begins a new paragraph.", typed: "Shade two cells in a row.\n\nThey never touch." },
  { caption: "Every other sign stays as typed.", typed: "> points at the **smaller** one.\n# is a wall." },
  { caption: "A backslash takes a sign's meaning away.", typed: "\\- stands for minus." },
];
