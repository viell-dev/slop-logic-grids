<script setup lang="ts">
import Icon from "./Icon.vue";
import RuleSentence from "./RuleSentence.vue";
import type { Choice, Line, State } from "./ruling";

/** Some rules with what End says about each, and below them those that could be added, while `open`. */
defineProps<{ lines: readonly Line[]; open: boolean; choices: readonly Choice[] | null; about: string }>();
defineEmits<{ fill: [line: Line, blank: string, value: string | number]; remove: [line: Line]; add: [choice: Choice]; point: [state: State | null] }>();

const WORDS = { waiting: "…", obeyed: "✓ End obeys it", open: "End isn't finished", untold: "Couldn't check End in time" } as const;
const wordsOf = (state: State) => ("words" in state ? state.words : WORDS[state.is]);
</script>

<template>
  <ul v-if="lines.length" class="rule-lines" :aria-label="`Rules for ${about}`">
    <li v-for="line in lines" :key="line.index" @pointerenter="$emit('point', line.state)" @pointerleave="$emit('point', null)">
      <RuleSentence :parts="line.parts" @fill="(blank, value) => $emit('fill', line, blank, value)" />
      <button type="button" class="only-icon" aria-label="Remove this rule" title="Remove this rule" @click="$emit('remove', line)"><Icon name="close" /></button>
      <small class="state" :class="line.state.is">{{ wordsOf(line.state) }}</small>
    </li>
  </ul>
  <div v-if="open" class="choices">
    <p v-if="!choices" class="why">…</p>
    <p v-else-if="!choices.length" class="why">There is no {{ lines.length ? "other " : "" }}ready-made rule for this yet.</p>
    <ul v-else :aria-label="`Ready-made rules for ${about}`">
      <li v-for="(choice, i) in choices" :key="i">
        <button
          type="button"
          @click="$emit('add', choice)"
          @pointerenter="$emit('point', choice.state)"
          @pointerleave="$emit('point', null)"
          @focus="$emit('point', choice.state)"
          @blur="$emit('point', null)"
        ><RuleSentence :parts="choice.parts" fixed /><small class="state" :class="choice.state.is">{{ wordsOf(choice.state) }}</small></button>
      </li>
    </ul>
  </div>
</template>
