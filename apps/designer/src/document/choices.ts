import type { DrawingChoice, FillLook, Ink, Lock, Paint, PaintChoice, Play, Role, Where } from "./design";
import { inksOfLook } from "./inks";
import { FACING, isSplit } from "./splits";
import { storedTurn } from "./symbols";

/** Store the direction on the tool. A spoke number would only make sense on one particular cell. */
export function paintChoice({ paint }: FillLook, facing = FACING): PaintChoice {
  if (typeof paint === "string" || !isSplit(paint)) return { paint };
  const [a, b] = paint.split;
  if (a === b) return { paint: a };
  const turn = a < b ? facing : facing + 180;
  return { paint: { split: a < b ? [a, b] : [b, a] }, facing: Math.round(turn * 1e4) % 3600000 / 1e4 };
}

export function paintKey(paint: Paint): string {
  return typeof paint === "string" ? paint : "split" in paint ? paint.split.join("/") : paint.pattern + paint.ink;
}

/** Includes the way a tile or symbol faces, never where it came from. */
export function choiceKey(choice: DrawingChoice): string {
  if ("paint" in choice) return paintKey(choice.paint) + " " + (choice.facing ?? 0);
  if ("dash" in choice) {
    return JSON.stringify([choice.ink, choice.width, choice.dash, ...("ends" in choice ? [...choice.ends, !!choice.apart] : [])]);
  }
  const { shape, ink, size, open, line } = choice.look;
  return JSON.stringify([shape, ink, size, !!open, line ?? "cut", storedTurn(shape, choice.turn ?? 0)]);
}

export function different<T extends DrawingChoice>(choices: readonly T[]): T[] {
  return [...new Map(choices.map((item) => [choiceKey(item), item])).values()];
}

export const inksOfChoice = (choice: DrawingChoice): Ink[] => inksOfLook("look" in choice ? choice.look : choice);
export function choicesIn(play: Play): DrawingChoice[] {
  return Object.values(play.answers ?? {}).flatMap((one) => "choices" in one && Array.isArray(one.choices) ? one.choices : []);
}

export function answerInks(play: Play): Ink[] {
  const inks = choicesIn(play).flatMap(inksOfChoice);
  for (const tool of Object.values(play.answers ?? {})) {
    for (const { look } of tool.locks ?? []) inks.push(...inksOfLook(look));
  }
  return inks;
}

export const cellRule = (role: Role) => role === "skip" || role === "open";

export function withLocks(tool: Where | undefined, locks: Lock[]): Where {
  const next = { ...tool };
  if (locks.length) next.locks = locks.toSorted((a, b) => lockKey(a) < lockKey(b) ? -1 : 1);
  else delete next.locks;
  return next;
}

/** Like Select same look, a rule ignores text content and the way a mark is turned. */
export function lockKey({ look, role }: Lock): string {
  if ("paint" in look) return (cellRule(role) ? "cell|" : "paint|") + paintKey(look.paint);
  if ("face" in look) return JSON.stringify([look.ink, look.size, look.weight, look.face, look.backing,
    look.backingPaint && paintKey(look.backingPaint)]);
  return choiceKey("shape" in look ? { look } : look);
}
