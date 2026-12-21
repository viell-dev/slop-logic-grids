/**
 * One colour of the design in place of another, wherever it is: in the marks of both drawings, in the papers, and in the
 * settings of tools. Text and Fill, cells and clues are all the same to it.
 */
import { ANSWERS, type AreaLook, type DrawingChoice, type FillLook, type Ink, type Key, type Lock, type Mark, type Paint, type TextLook } from "../document/design";
import { choicesIn, different, inksOfChoice, lockKey, paintChoice, withLocks } from "../document/choices";
import type { DesignDocument, Draft, Drawing } from "../document/document";
import { inksOfGrid, inksOfLook, inksOfMark, isPainted, WHITE } from "../document/inks";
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
  let choices = choicesIn(document.play).filter((choice) => inksOfChoice(choice).includes(ink)).length;
  for (const tool of Object.values(document.play.answers ?? {})) {
    choices += tool.locks?.filter(({ look }) => inksOfLook(look).includes(ink)).length ?? 0;
  }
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

/** Keep split colours in the same order as the newly drawn marks. */
function changedLook(look: Lock["look"], from: Ink, to: Ink): Lock["look"] {
  const next = { ...look, ...recoloured(look, from, to) } as Lock["look"];
  if ("paint" in next) return { paint: paintChoice(next).paint };
  if ("face" in next && next.backingPaint) next.backingPaint = paintChoice({ paint: next.backingPaint }).paint;
  return next;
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
  for (const kind of ANSWERS) {
    const tool = answers[kind];
    if (!tool?.locks) continue;
    const merged = new Map<string, Lock | null>();
    for (const rule of tool.locks) {
      let next = rule;
      if (inksOfLook(rule.look).includes(from)) {
        uses.choices = (uses.choices ?? 0) + 1;
        next = { ...rule, look: changedLook(rule.look, from, to) };
      }
      const id = lockKey(next);
      // Opposite decisions on looks that became identical go back to Auto.
      merged.set(id, !merged.has(id) || merged.get(id)?.role === next.role ? next : null);
    }
    const locks = [...merged.values()].filter((item) => item !== null);
    const next = withLocks(tool, locks);
    if (Object.keys(next).length) answers[kind] = next;
    else delete answers[kind];
  }
  if (uses.choices) {
    const { answers: _, ...rest } = document.play;
    const play = Object.keys(answers).length ? { ...rest, answers } : rest;
    draft.set("play", "settings", Object.keys(play).length ? play : undefined);
  }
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
