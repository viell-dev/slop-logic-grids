/** The help for the export: a small puzzle, laid out on the page by the designer itself with the settings of each frame. */
import type { Key, Mark } from "../document/design";
import { DesignDocument } from "../document/document";
import { newDesign } from "../document/newDesign";
import type { PageSettings } from "../sheet/page";

export interface PageRow {
  caption: string;
  /** For people who cannot see the frames. */
  says: string;
  pages: readonly PageSettings[];
}

const digit = (text: string, ink: "#1a2030" | "#2f6fbf"): Mark => ({ text, look: { ink, size: 0.62, weight: 400, face: "sans" } });
const given = (text: string) => digit(text, "#1a2030");
const answer = (text: string) => digit(text, "#2f6fbf");

/** Three rows and columns with 1 to 3, with three of them given. */
export function pagePuzzle(): DesignDocument {
  const design = newDesign({ kind: "square", columns: 3, rows: 3 }, { dots: false, lines: "solid", frame: "heavy" });
  const cell = (x: number, y: number): Key => `text|g1/f:${x},${y}`;
  design.title = "Trio";
  design.rules = "- Use **1 to 3**.\n- Repeat none.";
  design.start = new Map([[cell(0, 0), given("1")], [cell(2, 1), given("1")], [cell(1, 2), given("1")]]);
  design.end = new Map([
    [cell(1, 0), answer("2")], [cell(2, 0), answer("3")], [cell(0, 1), answer("2")], [cell(1, 1), answer("3")], [cell(0, 2), answer("3")], [cell(2, 2), answer("2")],
  ]);
  return new DesignDocument(design);
}

const PLAIN: PageSettings = { drawing: "start", title: true, name: "", rules: "none", rulesTitle: "Rules", rulesSize: 1, background: "sheet" };

export const PAGE_HELP: readonly PageRow[] = [
  {
    caption: "The rules stand beside the puzzle or below.", says: "With Right the rules stand beside the puzzle, with Below under it, each time with their own title.",
    pages: [{ ...PLAIN, rules: "right" }, { ...PLAIN, rules: "below" }],
  },
  {
    caption: "A few rules can have larger letters.", says: "With Text size of the rules at 1.6 the same rules take up more of the room beside the puzzle.",
    pages: [{ ...PLAIN, rules: "right" }, { ...PLAIN, rules: "right", rulesSize: 1.6 }],
  },
  {
    caption: "The name under By follows the title.", says: "At first the title stands alone. With Alex typed under By it says Trio by Alex.",
    pages: [PLAIN, { ...PLAIN, name: "Alex" }],
  },
  {
    caption: "Start is the puzzle, End the solution.", says: "Start shows three given digits. End shows them with all the others.",
    pages: [PLAIN, { ...PLAIN, drawing: "end" }],
  },
  {
    caption: "Without a background, what is behind shows.", says: "With None under Background the picture is see-through, which the preview shows with small squares.",
    pages: [PLAIN, { ...PLAIN, background: "none" }],
  },
];
