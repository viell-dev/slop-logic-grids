<script setup lang="ts">
import { computed } from "vue";
import Icon from "./Icon.vue";
import RuleSentence from "./RuleSentence.vue";
import type { Spot } from "../meaning/puzzle";
import { stateWords, type Choice, type Line } from "./ruling";

/**
 * Some rules with what End says about each, and below them those that could be added, while `open`. `single` when they are
 * about one mark, which End can't tell much about. `own` tells which of the rules the author built, and `editing` is the
 * position of the one on the workbench.
 */
const props = defineProps<{
  lines: readonly Line[]; open: boolean; choices: readonly Choice[] | null; about: string; single?: boolean; own: ReadonlySet<number>; editing: number | null;
}>();
/** Those that End breaks in most places come last, and only on demand if there are others. */
const groups = computed(() => {
  const all = props.choices ?? [];
  const isOut = ({ state }: Choice) => state.is === "broken" && !state.nearly;
  const [fitting, others] = [all.filter((one) => !isOut(one)), all.filter(isOut)];
  return fitting.length ? { fitting, others } : { fitting: others, others: [] };
});
defineEmits<{
  fill: [line: Line, blank: string, value: string | number]; remove: [line: Line]; add: [choice: Choice]; point: [wrong: Spot[] | null];
  edit: [line: Line]; quote: [line: Line]; build: [];
}>();

/** Where to look for what is told about a rule. */
const spotsOf = ({ state, note }: Pick<Line, "state" | "note">): Spot[] => [...("spots" in state ? state.spots : []), ...(note?.spots ?? [])];
const editWords = ({ index }: Line) => (props.own.has(index) ? "Change this rule" : "Take this rule apart into blocks");
</script>

<template>
  <ul v-if="lines.length" class="rule-lines" :aria-label="`Rules for ${about}`">
    <li v-for="line in lines" :key="line.index" :data-rule="line.index" :class="{ editing: line.index === editing }" @pointerenter="$emit('point', spotsOf(line))" @pointerleave="$emit('point', null)">
      <RuleSentence :parts="line.parts" @fill="(blank, value) => $emit('fill', line, blank, value)" />
      <span class="does">
        <button type="button" class="only-icon" aria-label="Put this sentence into the text for the player" title="Put this sentence into the text for the player" @click="$emit('quote', line)"><Icon name="text" /></button>
        <button type="button" class="only-icon" data-edit :aria-label="editWords(line)" :title="editWords(line)" @click="$emit('edit', line)"><Icon name="edit" /></button>
        <button type="button" class="only-icon" aria-label="Remove this rule" title="Remove this rule" @click="$emit('remove', line)"><Icon name="close" /></button>
      </span>
      <small class="state" :class="line.state.is">{{ stateWords(line.state) }}</small>
      <small v-if="line.familiar" class="state familiar">In this puzzle, this is the same as: {{ line.familiar }}</small>
      <small v-if="line.note" class="state left-out">{{ line.note.words }}</small>
    </li>
  </ul>
  <div v-if="open" class="choices">
    <p v-if="!choices" class="why">…</p>
    <p v-else-if="!choices.length" class="why">There is no {{ lines.length ? "other " : "" }}ready-made rule for this yet.</p>
    <template v-else>
      <p v-if="single && choices.some(({ state }) => state.is === 'obeyed')" class="why">There is only one of these, so many rules fit by chance.</p>
      <template v-for="(group, name) in groups" :key="name">
        <component :is="name === 'others' ? 'details' : 'div'" v-if="group.length">
          <summary v-if="name === 'others'">{{ group.length }} more that {{ group.length === 1 ? "doesn't" : "don't" }} fit End</summary>
          <ul :aria-label="`${name === 'others' ? 'Other ready-made rules' : 'Ready-made rules'} for ${about}`">
            <li v-for="(choice, i) in group" :key="i">
              <button
                type="button"
                @click="$emit('add', choice)"
                @pointerenter="$emit('point', spotsOf(choice))"
                @pointerleave="$emit('point', null)"
                @focus="$emit('point', spotsOf(choice))"
                @blur="$emit('point', null)"
              ><RuleSentence :parts="choice.parts" fixed /><small class="state" :class="[choice.state.is, { nearly: 'nearly' in choice.state && choice.state.nearly }]">{{ stateWords(choice.state) }}</small></button>
            </li>
          </ul>
        </component>
      </template>
    </template>
    <button type="button" class="own" @click="$emit('build')"><Icon name="plus" />Build your own rule</button>
  </div>
</template>
