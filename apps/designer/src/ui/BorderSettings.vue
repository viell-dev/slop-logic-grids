<script setup lang="ts">
import type { BorderLook, Ink } from "../document/design";
import ColourLine from "./ColourLine.vue";

defineProps<{ look: BorderLook; own: readonly Ink[] }>();
defineEmits<{ change: [look: Partial<BorderLook>] }>();

const STYLES: readonly { dash: BorderLook["dash"]; name: string; title: string }[] = [
  { dash: "solid", name: "Solid", title: "One line" },
  { dash: "dashed", name: "Dashed", title: "Dashes" },
  { dash: "dotted", name: "Dotted", title: "Dots" },
  { dash: "blank", name: "Blank", title: "Hides the printed line" },
];
</script>

<template>
  <label class="slider">
    <span>Width</span><output>{{ look.width.toFixed(2) }} cell</output>
    <input
      type="range"
      aria-label="Width"
      :aria-valuetext="`${look.width.toFixed(2)} cell`"
      min="0.02"
      max="0.4"
      step="0.01"
      :value="look.width"
      :disabled="look.dash === 'blank'"
      @input="$emit('change', { width: Number(($event.target as HTMLInputElement).value) })"
    />
  </label>
  <fieldset class="segments four">
    <legend>Style</legend>
    <label v-for="{ dash, name, title } in STYLES" :key="dash" :title="title">
      <input type="radio" name="dash" :value="dash" :checked="dash === look.dash" @change="$emit('change', { dash })" /><span>{{ name }}</span>
    </label>
  </fieldset>
  <ColourLine v-if="look.dash !== 'blank'" :model-value="look.ink" label="Ink" auto :own="own" @update:model-value="$emit('change', { ink: $event })" />
</template>
