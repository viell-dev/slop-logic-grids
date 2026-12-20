/**
 * The page that is exported: a drawing with the puzzle's title, the author's name and the rules around it. The page is cut
 * to these, with an even margin. It is laid out in sheet units and given as shapes in pixels at size one.
 */
import type { Ink } from "../document/design";
import type { DesignDocument, Drawing } from "../document/document";
import { SHEET, WHITE } from "../document/inks";
import { readRules } from "../document/rulesText";
import type { Point } from "../geometry/names";
import type { Bounds } from "../geometry/outline";
import { inkOn } from "./contrast";
import { measureRun, setRules, setWords, type Column, type MeasureRun, type Written } from "./flow";
import { drawnBounds, pictureOf } from "./picture";
import type { Shape } from "./shapes";
import { FACES, plainText } from "./textShapes";
import { pixels, UNIT } from "./units";

export interface PageSettings {
  drawing: Drawing;
  /** Whether the puzzle's title stands above it, with the name of its author. */
  title: boolean;
  name: string;
  rules: "none" | "right" | "below";
  rulesTitle: string;
  /** How much larger the letters of the rules are than usual. */
  rulesSize: number;
  background: "sheet" | "white" | "none";
}

/** The drawing on a page: its shapes as they lie on the sheet, and what they take up there. */
export interface Drawn { shapes: Shape[]; bounds: Bounds }
export interface Page {
  width: number;
  height: number;
  /** Where the sheet's origin lies on the page. */
  at: Point;
  /** The title, the name and the rules. */
  words: Shape[];
}

const MARGIN = 0.7;
/** The room between the drawing and the rules, and between the line of the titles and what is below it. */
const BESIDE = 0.9;
const UNDER = 0.6;
/** The columns of the rules and of a title over a narrow drawing are no wider than this. */
const COLUMN = 7;
const TITLE = { size: 0.55, line: 0.66, bold: true };
const NAME = { size: 0.28, line: 0.36 };
/** The title of the rules grows with them, until it is as large as that of the puzzle. */
const RULES_TITLE = { size: 0.36, line: 0.46, bold: true };
const rulesTitleLook = (by: number) => {
  const size = Math.min(RULES_TITLE.size * by, TITLE.size);
  return { ...RULES_TITLE, size, line: (RULES_TITLE.line / RULES_TITLE.size) * size };
};
/** How high the capitals of a font stand, and the room between the title and the name, in ems and units. */
const CAPITAL = 0.72;
const BEFORE_NAME = 0.2;

export const inkOfPage = (background: PageSettings["background"]): Ink | null => (background === "none" ? null : background === "white" ? WHITE : SHEET);

/** What is drawn, without anything that only helps while editing. */
export function drawnFor(document: DesignDocument, { drawing, background }: Pick<PageSettings, "drawing" | "background">): Drawn {
  const shown: Drawing[] = drawing === "end" ? ["start", "end"] : ["start"];
  const shapes = pictureOf(document, shown);
  return { shapes: background === "white" ? shapes.map(onWhite) : shapes, bounds: drawnBounds(document, shown) };
}

/** Halos and open symbols have the colour of the sheet, and on a white page that of the page. */
function onWhite(shape: Shape): Shape {
  const attributes = Object.fromEntries(Object.entries(shape.attributes).map(([name, value]) => [name, value === SHEET ? WHITE : value]));
  return { ...shape, attributes, ...(shape.children ? { children: shape.children.map(onWhite) } : {}) };
}

/** Where everything goes. Without words there is only the drawing, and rules that say nothing take no room. */
export function layPage(bounds: Bounds, words: { readonly title: string; readonly rules: string }, settings: PageSettings, measured: MeasureRun = measureRun): Page {
  const [wide, high] = [bounds.right - bounds.left, bounds.bottom - bounds.top];
  const room = Math.max(wide, COLUMN);
  const columns: Column[] = [];
  const put = (column: Column): Column => {
    columns.push(column);
    return column;
  };

  const heading = settings.title ? words.title.trim() : "";
  const author = heading && settings.name.trim() && `by ${settings.name.trim()}`;
  const blocks = settings.rules === "none" ? [] : readRules(words.rules);
  const over = blocks.length ? settings.rulesTitle.trim() : "";
  const beside = settings.rules === "right";
  const overLook = rulesTitleLook(settings.rulesSize);

  // The last lines of both titles stand on one line, with the others above them.
  const title = heading ? setWords(heading, TITLE, 0, 0, room, measured) : null;
  const rulesTitle = over ? setWords(over, overLook, 0, 0, beside ? COLUMN : room, measured) : null;
  const lines = Math.max(title?.height ?? 0, (beside && rulesTitle?.height) || 0);
  const base = MARGIN + CAPITAL * TITLE.size + lines;
  let top = title || (beside && rulesTitle) ? base + UNDER : MARGIN;
  let left = wide;
  if (title) {
    put(moved(title, MARGIN, base - title.height));
    left = Math.max(left, title.width);
    if (author) {
      const one = setWords(author, NAME, 0, 0, room, measured);
      const follows = title.height === 0 && one.height === 0 && title.width + BEFORE_NAME + one.width <= room;
      put(moved(one, MARGIN + (follows ? title.width + BEFORE_NAME : 0), base + (follows ? 0 : NAME.line * 1.1)));
      left = Math.max(left, follows ? title.width + BEFORE_NAME + one.width : one.width);
      if (!follows) top += NAME.line * 1.1 + one.height;
    }
  }
  let [right, bottom] = [MARGIN + left, top + high];
  if (blocks.length) {
    const rules = scaled(setRules(blocks, (beside ? COLUMN : room) / settings.rulesSize, measured), settings.rulesSize);
    const x = beside ? right + BESIDE : MARGIN;
    let y = beside ? top : bottom + UNDER;
    if (rulesTitle) {
      const capitals = CAPITAL * overLook.size;
      put(moved(rulesTitle, x, beside ? base - rulesTitle.height : y + capitals));
      if (!beside) y += capitals + rulesTitle.height + UNDER / 2;
    }
    put(moved(rules, x, y));
    right = Math.max(right, x + Math.max(rules.width, rulesTitle?.width ?? 0));
    bottom = Math.max(bottom, y + rules.height);
  }
  const ink = inkOn(inkOfPage(settings.background) ?? SHEET);
  return {
    width: Math.ceil((right + MARGIN) * UNIT),
    height: Math.ceil((bottom + MARGIN) * UNIT),
    // On whole pixels thin lines are as sharp as on the sheet.
    at: [Math.round((MARGIN - bounds.left) * UNIT), Math.round((top - bounds.top) * UNIT)],
    words: columns.flatMap((column) => column.lines.filter(({ runs }) => runs.length).map((line) => textOf(line, ink))),
  };
}

const moved = (column: Column, x: number, y: number): Column =>
  ({ ...column, lines: column.lines.map((line) => ({ ...line, x: line.x + x, y: line.y + y })) });

const scaled = (column: Column, by: number): Column => ({
  lines: column.lines.map(({ x, y, size, runs }) => ({ x: x * by, y: y * by, size: size * by, runs })), width: column.width * by, height: column.height * by,
});

/** A line of words. They are set as they were measured, at every size and zoom, and keep the spaces between them. */
const textOf = ({ x, y, size, runs }: Written, ink: Ink): Shape => ({
  tag: "text",
  attributes: {
    x: pixels(x), y: pixels(y), "font-size": pixels(size), "font-family": FACES.sans, fill: ink, "text-rendering": "geometricPrecision", style: "white-space: pre",
  },
  children: runs.map(({ text, bold, italic }) => ({
    tag: "tspan", attributes: { ...(bold ? { "font-weight": 700 } : {}), ...(italic ? { "font-style": "italic" } : {}) }, text: plainText(text),
  })),
});
