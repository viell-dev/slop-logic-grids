/** The help for the rules: what is typed, and beside it what the designer itself makes of that. */
export interface RulesRow {
  caption: string;
  typed: string;
  /** The keys that put the signs in. */
  keys?: readonly string[];
}

/** How marks get rules that the program can check, for the website with the engine. */
export const MEANING_HELP: readonly { caption: string; text: string }[] = [
  { caption: "The words on the left are for the player.", text: "The program can't read them. On the right you tell it what your marks mean." },
  { caption: "End says what the player enters.", text: "The numbers are read from there. You can also set them yourself, also for a puzzle that you haven't solved yet." },
  { caption: "Click a mark to give it a rule.", text: "Its line opens on the right with the rules that can be about such marks. All marks that look the same get the rule together." },
  { caption: "A clue beside the grid looks along its line.", text: "The nearest cell is its first one. If the clues at each side mean something else, say so in their open line. If they are runs, a line without a clue stays empty. That is a rule of its own, which comes along and can be taken out." },
  { caption: "The likeliest rules come first.", text: "Below each one stands how well End fits it. That is only a guess, so read the sentence before you choose." },
  { caption: "Build a rule that isn't there.", text: "It is a sentence of blocks with gaps. Type what you look for, and Enter puts it into the gap. Only what fits is listed. The pencil beside a ready-made rule takes that apart into its blocks." },
  { caption: "A click fills a gap too.", text: "Click a mark on the sheet for what is about such marks. A word with a dotted line can be exchanged, for example “is” for “is at least”. Delete takes a block out, and Undo leads back to the gap where you were." },
  { caption: "A line lies on the sides that it crosses.", text: "It passes through a cell if one of its sides has the line, and it ends there if only one has. Search for “passes through” or “ends at” to put that in at once." },
  { caption: "Your rule can be a familiar one.", text: "If it comes to the same as a ready-made rule in this puzzle, the program tells you. The player learns nothing of it." },
  { caption: "End tests every rule at once.", text: "Where it breaks one, the cells have a red outline, and the rule tells what is wrong with the numbers there." },
  { caption: "Copy a rule for other marks.", text: "The two sheets beside a rule do that. A copy for the same marks is there to be changed." },
  { caption: "Prove looks for a second answer.", text: "It says whether the puzzle has exactly one answer, more than one, or none. After any change it has to be proven again." },
  { caption: "The result shows where to look.", text: "Two answers can be put on the sheet, with an outline around what differs. If there is none, a few rules are named that can't hold together." },
  { caption: "“All answers” shows what is still open.", text: "What is the same in every answer stands there as usual, and what only some have is small or pale. So you see where another clue would help. What stands small in two cells needn't go together. As long as a place has a “?”, nobody knows all of it yet." },
];

export const RULES_HELP: readonly RulesRow[] = [
  { caption: "Two stars make bold, one makes italics.", typed: "**Cage:** an *odd* total.", keys: ["Ctrl+B", "Ctrl+I"] },
  { caption: "A hyphen begins a list. Enter continues it.", typed: "- Walls block the way.\n- Every dot is visited." },
  { caption: "A number begins a numbered list.", typed: "1. Colour the cells.\n2. Count the rest." },
  { caption: "An empty line begins a new paragraph.", typed: "Shade two cells in a row.\n\nThey never touch." },
  { caption: "Every other sign stays as typed.", typed: "> points at the **smaller** one.\n# is a wall." },
  { caption: "A backslash takes a sign's meaning away.", typed: "\\- stands for minus." },
];
