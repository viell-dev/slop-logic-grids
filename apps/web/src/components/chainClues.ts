import type { ChainClue, Color, Relation } from "../engine";
import { cellName, edgeKey } from "../model/geometry";
import { pathSummary } from "./countClues";

// Wording, local feedback and drawing helpers for path conditions, kept apart from the components so
// each rule can be tested on its own. A path condition compares the colors of consecutive cells along
// a drawn path, one step at a time, joins the step results with "all" or "any", and may require that
// whole statement to fail instead.

/** How a step stands from the colors a player can see: met, broken, or waiting for a blank cell. */
export type StepState = "holds" | "fails" | "open";

/** How a whole condition stands: settled either way, or still undecided. */
export type ChainState = "met" | "broken" | "open";

export interface ChainReading {
  /** One entry per step, in the condition's order. */
  steps: StepState[];
  /** The joined statement before any negation: `null` while it is undecided. */
  joined: boolean | null;
  result: ChainState;
}

/**
 * Reads a condition from the colors shown on the board, givens included. A step with a blank end is
 * undecided. One failing step settles "all" as false, one holding step settles "any" as true, and a
 * statement every step has decided is settled too. Anything else stays undecided, negated or not,
 * even when the blanks could not possibly satisfy it: this is local feedback, not a solver.
 */
export function readChain(
  clue: Pick<ChainClue, "cells" | "steps" | "join" | "negate">,
  colorOf: (cell: number) => Color | null | undefined,
): ChainReading {
  const steps = clue.steps.map((relation, index): StepState => {
    const a = colorOf(clue.cells[index]!) ?? null;
    const b = colorOf(clue.cells[index + 1]!) ?? null;
    if (a === null || b === null) return "open";
    return (a === b) === (relation === "same") ? "holds" : "fails";
  });
  let joined: boolean | null;
  if (clue.join === "all") joined = steps.includes("fails") ? false : steps.includes("open") ? null : true;
  else joined = steps.includes("holds") ? true : steps.includes("open") ? null : false;
  const result: ChainState = joined === null ? "open" : joined !== clue.negate ? "met" : "broken";
  return { steps, joined, result };
}

/** The word a board badge shows for the requirement: every step, at least one, or their negations. */
export function requirementWord(clue: Pick<ChainClue, "join" | "negate">): "all" | "any" | "not all" | "none" {
  if (clue.join === "all") return clue.negate ? "not all" : "all";
  return clue.negate ? "none" : "any";
}

/** The requirement in a few words, as the editor and key name it. */
export function requirementText(clue: Pick<ChainClue, "join" | "negate">): string {
  if (clue.join === "all") return clue.negate ? "not every step holds" : "every step holds";
  return clue.negate ? "no step holds" : "at least one step holds";
}

const RELATION_WORD: Readonly<Record<Relation, string>> = { same: "same", different: "different" };

/** One step in words, such as "A1–B1 same". */
export function stepText(width: number, cells: readonly number[], steps: readonly Relation[], index: number): string {
  return `${cellName(width, cells[index]!)}–${cellName(width, cells[index + 1]!)} ${RELATION_WORD[steps[index]!]}`;
}

/** Every step in order, such as "A1–B1 same, B1–C1 different". */
export function stepsText(width: number, cells: readonly number[], steps: readonly Relation[]): string {
  return steps.map((_, index) => stepText(width, cells, steps, index)).join(", ");
}

/** A condition in a few words, for undo labels and announcements. */
export function chainShort(width: number, clue: ChainClue): string {
  return `${requirementWord(clue)} on ${pathSummary(width, clue.cells)}`;
}

const plural = (count: number, noun: string, nouns = `${noun}s`): string => `${count} ${count === 1 ? noun : nouns}`;

const RESULT_WORD: Readonly<Record<ChainState, string>> = { met: "Met", broken: "Not met", open: "Undecided" };

/** How a reading stands, in words a player can act on. It only describes the visible colors. */
export function readingText(reading: ChainReading): string {
  const holds = reading.steps.filter((step) => step === "holds").length;
  const fails = reading.steps.filter((step) => step === "fails").length;
  const open = reading.steps.length - holds - fails;
  const parts = [`${plural(holds, "step")} ${holds === 1 ? "holds" : "hold"}`, `${fails} ${fails === 1 ? "fails" : "fail"}`];
  if (open > 0) parts.push(`${open} ${open === 1 ? "has" : "have"} a blank cell`);
  return `${RESULT_WORD[reading.result]} by the colors so far: ${parts.join(", ")}.`;
}

/** The indices of the conditions whose paths include a cell, in clue order. */
export function chainsThrough(chains: readonly ChainClue[], cell: number): number[] {
  const result: number[] = [];
  chains.forEach((clue, index) => {
    if (clue.cells.includes(cell)) result.push(index);
  });
  return result;
}

/**
 * The steps for a redrawn path. Each step keeps its comparison when the new path still joins the
 * same two cells, in either direction, so taking back or extending the end never loses the choices
 * already made. New steps take `fallback`.
 */
export function carrySteps(
  cells: readonly number[],
  steps: readonly Relation[],
  next: readonly number[],
  fallback: Relation,
): Relation[] {
  const known = new Map<string, Relation>();
  for (let index = 0; index + 1 < cells.length; index += 1) {
    const step = steps[index];
    if (step !== undefined) known.set(edgeKey(cells[index]!, cells[index + 1]!), step);
  }
  const result: Relation[] = [];
  for (let index = 0; index + 1 < next.length; index += 1) {
    result.push(known.get(edgeKey(next[index]!, next[index + 1]!)) ?? fallback);
  }
  return result;
}

/** The comparison most steps use, which new steps follow, or "different" for a path without steps. */
export function usualStep(steps: readonly Relation[]): Relation {
  const same = steps.filter((step) => step === "same").length;
  return same * 2 > steps.length ? "same" : "different";
}
