<script setup lang="ts">
import type { AreaLook, Ink } from "../document/design";
import type { AreaSettings } from "../tools/area";
import { LIMITS, slider } from "../tools/limits";
import ColourLine from "./ColourLine.vue";

/** `placed`: the settings are those of areas that are there. */
defineProps<{ look: AreaSettings; own: readonly Ink[]; placed?: boolean }>();
defineEmits<{ change: [look: Partial<AreaSettings>] }>();

const OUTLINES: readonly { outline: AreaLook["outline"]; name: string; title: string }[] = [
  { outline: "dashes", name: "Dashes", title: "Dashes inside the rim of the cells, as round a cage" },
  { outline: "line", name: "Line", title: "A line inside the rim of the cells" },
  { outline: "sides", name: "Sides", title: "Along the sides of the cells, as round a region" },
  { outline: "none", name: "None", title: "No outline, as for a tinted patch" },
];
</script>

<template>
  <fieldset class="segments four">
    <legend>Outline</legend>
    <label v-for="{ outline, name, title } in OUTLINES" :key="outline" :title="title">
      <input type="radio" name="area-outline" :value="outline" :checked="outline === look.outline" @change="$emit('change', { outline })" /><span>{{ name }}</span>
    </label>
  </fieldset>
  <label class="slider">
    <span>Width</span><output>{{ look.width.toFixed(2) }} cell</output>
    <input
      type="range"
      aria-label="Width"
      :aria-valuetext="`${look.width.toFixed(2)} cell`"
      v-bind="slider(LIMITS.area.width)"
      :value="look.width"
      :disabled="look.outline === 'none'"
      @input="$emit('change', { width: Number(($event.target as HTMLInputElement).value) })"
    />
  </label>
  <label class="check" title="Corners turn in arcs. A round area over two cells is a pill">
    <input type="checkbox" :checked="look.round === true" @change="$emit('change', { round: ($event.target as HTMLInputElement).checked || undefined })" />
    <span>Round corners</span>
  </label>
  <label v-if="!placed" class="check" title="After a drag that draws a new area, the caret waits in the corner of its first cell for the total">
    <input type="checkbox" :checked="look.label" @change="$emit('change', { label: ($event.target as HTMLInputElement).checked })" />
    <span>Label</span>
  </label>
  <ColourLine v-if="look.outline !== 'none'" :model-value="look.ink" label="Ink" auto :own="own" @update:model-value="$emit('change', { ink: $event ?? 'auto' })" />
  <ColourLine :model-value="look.wash" label="Wash" none :own="own" @update:model-value="$emit('change', { wash: $event })" />
</template>
