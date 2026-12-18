import type { InjectionKey, Ref } from "vue";
import type { Ink } from "../document/design";

/**
 * The pipette that every colour line has. One line has it at a time: `line` says which, and `pick` picks it up for a
 * line, or puts it away when that line has it.
 */
export interface Pipette {
  line: Readonly<Ref<string | null>>;
  pick(line: string, take: (ink: Ink) => void): void;
}

export const PIPETTE: InjectionKey<Pipette> = Symbol("pipette");
