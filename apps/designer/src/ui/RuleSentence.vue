<script setup lang="ts">
import type { Phrased } from "@logic-grids/engine";
import { vWritten } from "./written";

/** The sentence of a rule. What stands in its blanks can be changed where there is a choice, unless it is `fixed`. */
const props = defineProps<{ parts: readonly Phrased[]; fixed?: boolean }>();
const emit = defineEmits<{ fill: [blank: string, value: string | number] }>();

type Blank = Exclude<Phrased, string>;
/** A choice at the beginning of the sentence has a capital there. */
const chosen = ({ choices, text }: Blank) => choices!.find((choice) => choice.toLowerCase() === text.toLowerCase()) ?? "";
const written = (event: Event) => (event.target as HTMLInputElement).value;
function count(part: Blank, event: Event) {
  const input = event.target as HTMLInputElement;
  if (/^-?\d{1,6}$/.test(input.value)) emit("fill", part.blank, Number(input.value));
  else input.value = numberIn(part);
}
const numberIn = ({ text }: Blank) => (/^-?\d+$/.test(text) ? text : "");
const words = (part: Phrased) => (typeof part === "string" ? part : part.text);
</script>

<template>
  <span class="sentence">
    <span v-if="props.fixed">{{ parts.map(words).join("") }}</span>
    <template v-for="(part, i) in parts" v-else :key="i">
      <template v-if="typeof part === 'string'">{{ part }}</template>
      <select v-else-if="part.choices" :aria-label="part.blank" :value="chosen(part)" @change="emit('fill', part.blank, written($event))">
        <option v-for="choice in part.choices" :key="choice" :value="choice">{{ choice === chosen(part) ? part.text : choice }}</option>
      </select>
      <input v-else-if="part.number" type="number" step="1" :aria-label="part.blank" v-written="numberIn(part)" @change="count(part, $event)" />
      <b v-else>{{ part.text }}</b>
    </template>
  </span>
</template>
