/** Copies a rule of the Rules view, to say something similar about the same marks, or the same about others. */
import { shallowRef, watch } from "vue";
import type { MeantRule } from "../document/design";
import type { DesignDocument } from "../document/document";
import { same } from "../document/same";
import { marksOfRule } from "../meaning/drawn";
import { aboutOthers, addRule } from "../meaning/edits";
import type { Ruling } from "./ruling";

/** A rule that is about to be copied, by its position, and the marks that it could be about as well. */
export interface Copying { index: number; others: { word: string; rule: MeantRule }[] }

export function useCopying(document: DesignDocument, { reading, rows, readable }: Ruling) {
  const copying = shallowRef<Copying | null>(null);
  watch(reading, () => { copying.value = null; });

  /** Asks what the copy is about, if there is more than one thing. Otherwise it is made at once, and this gives its position. */
  async function begin(index: number): Promise<number | null> {
    const before = reading.value;
    const rule = before.rules[index]!;
    const [first, ...spoken] = marksOfRule(rule);
    const others = first === undefined ? [] : rows.value.filter(({ id }) => id !== first && !spoken.includes(id))
      .map(({ id }) => ({ word: before.puzzle!.word(id), rule: aboutOthers(rule, first, id) }))
      .filter((other) => !before.rules.some((one) => same(one, other.rule)));
    const fitting = await readable(others.map((other) => other.rule));
    if (reading.value !== before) return null;
    copying.value = { index, others: others.filter((other) => fitting.includes(other.rule)) };
    return copying.value.others.length ? null : finish(rule);
  }
  /** Adds the copy behind the other rules, and tells its position. */
  function finish(rule: MeantRule): number {
    const at = reading.value.rules.length;
    addRule(document, rule, rows.value, reading.value.puzzle!.sights);
    return at;
  }
  const stop = () => { copying.value = null; };

  return { copying, begin, finish, stop };
}
