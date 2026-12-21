/**
 * One colour of the design in place of another, wherever it is: in the marks of both drawings, in the papers, and in the
 * settings of tools. Text and Fill, cells and clues are all the same to it.
 */
import type { AreaLook, DrawingChoice, FillLook, Ink, Key, Mark, Paint, TextLook } from "../document/design";
import { choicesIn, different, inksOfChoice, paintChoice } from "../document/choices";
import type { DesignDocument, Draft, Drawing } from "../document/document";
import { inksOfGrid, inksOfMark, isPainted, WHITE } from "../document/inks";
import { restyled, type Placed } from "../document/placed";
import { withSettings } from "./settingsOf";
import type { DrawingToolId, Settings } from "./toolbox";

/** How many marks and papers have a colour. */
export interface Uses { marks: number; papers: number; choices?: number }

const DRAWINGS: readonly Drawing[] = ["start", "end"];

export function usesOf(document: DesignDocument, ink: Ink): Uses {
  const uses: Uses = { marks: 0, papers: 0 };
  for (const drawing of DRAWINGS) for (const mark of document.marks(drawing).values()) if (inksOfMark(mark).includes(ink)) uses.marks++;
  for (const grid of document.grids.values()) if (inksOfGrid(grid).includes(ink)) uses.papers++;
  const choices = choicesIn(document.play).filter((choice) => inksOfChoice(choice).includes(ink)).length;
  if (choices) uses.choices = choices;
  return uses;
}

/** What changes of some settings, or of a look, when one colour takes the place of another. */
export function recoloured(settings: object, from: Ink, to: Ink): Partial<Settings[DrawingToolId]> {
  const swap = (ink: Ink): Ink => (ink === from ? to : ink);
  const painted = (paint: Paint): Paint => {
    if (typeof paint === "string") return swap(paint);
    return "split" in paint ? { split: [swap(paint.split[0]), swap(paint.split[1])] } : { ...paint, ink: swap(paint.ink) };
  };
  const { ink, wash, paint, backing, backingPaint } = settings as Partial<FillLook & TextLook & AreaLook>;
  // A backing that has no paint of its own is white.
  const behind = backingPaint ?? (isPainted(backing) ? WHITE : undefined);
  return {
    ...(ink === from ? { ink: to } : {}),
    ...(wash === from ? { wash: to } : {}),
    ...(paint === undefined ? {} : { paint: painted(paint) }),
    ...(behind === undefined ? {} : { backingPaint: painted(behind) }),
  } as Partial<Settings[DrawingToolId]>;
}

function changedChoice(choice: DrawingChoice, from: Ink, to: Ink): DrawingChoice {
  if ("paint" in choice) {
    const paint = (recoloured(choice, from, to) as FillLook).paint;
    return paintChoice({ paint }, choice.facing);
  }
  if ("look" in choice) return { ...choice, look: { ...choice.look, ink: to } };
  return { ...choice, ink: to };
}

/** Writes one colour for another in the whole design, and tells how often. */
export function recolour(document: DesignDocument, draft: Draft, from: Ink, to: Ink): Uses {
  const uses: Uses = { marks: 0, papers: 0 };
  const answers = { ...document.play.answers };
  for (const kind of ["Shade", "Place", "Trace", "Connect"] as const) {
    const tool = answers[kind];
    if (!tool?.choices) continue;
    const choices = tool.choices.map((choice) => {
      if (!inksOfChoice(choice).includes(from)) return choice;
      uses.choices = (uses.choices ?? 0) + 1;
      return changedChoice(choice, from, to);
    });
    answers[kind] = { ...tool, choices: different(choices) };
  }
  if (uses.choices) draft.set("play", "settings", { ...document.play, answers });
  for (const [id, grid] of [...document.grids]) {
    if (grid.look.paper !== from) continue;
    draft.set("grids", id, { ...grid, look: { ...grid.look, paper: to } } as typeof grid);
    uses.papers++;
  }
  const { fields } = document;
  for (const drawing of DRAWINGS) {
    const marks = [...document.marks(drawing)].flatMap(([key, mark]: [Key, Mark]): Placed[] =>
      (inksOfMark(mark).includes(from) ? [{ key, mark: withSettings(fields, key, mark, recoloured(mark.look, from, to)) }] : []));
    restyled(document, draft, drawing, marks);
    uses.marks += marks.length;
  }
  return uses;
}
