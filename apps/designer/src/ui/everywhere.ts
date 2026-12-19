import type { InjectionKey } from "vue";
import type { Ink } from "../document/design";
import type { Uses } from "../tools/recolour";

/** Changes a colour in the whole design, which the picker of every colour line offers. */
export interface Everywhere {
  uses(ink: Ink): Uses;
  /**
   * Shows the design with another colour in the place of the one that the line has. Further changes before the hand lets
   * go are of the same colour still, and all are one step.
   */
  change(from: Ink, to: Ink): void;
}

export const EVERYWHERE: InjectionKey<Everywhere> = Symbol("everywhere");
