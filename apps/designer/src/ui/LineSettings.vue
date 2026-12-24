<script setup lang="ts">
import { computed } from "vue";
import type { Ink, LineEnd, LineLook, Over } from "../document/design";
import { covers } from "../document/lines";
import { LIMITS, slider } from "../tools/limits";
import type { LineSettings } from "../tools/line";
import ColourLine from "./ColourLine.vue";

/** `placed`: the settings are those of lines that are there, and say nothing about how the next one is drawn. */
const props = defineProps<{ look: LineSettings; own: readonly Ink[]; placed?: boolean }>();
const emit = defineEmits<{ change: [look: Partial<LineSettings>] }>();

const THROUGH: readonly { through: LineSettings["through"]; name: string; title: string }[] = [
  { through: "auto", name: "Auto", title: "Where the drag starts: a corner or a side when it is near one, otherwise the cell" },
  { through: "cell", name: "Centres", title: "Through the centres of cells" },
  { through: "corner", name: "Corners", title: "Along the corners, on the lines of the grid" },
  { through: "side", name: "Sides", title: "Through the middles of sides" },
];
const STYLES: readonly { dash: LineLook["dash"]; name: string }[] = [
  { dash: "solid", name: "Solid" },
  { dash: "dashed", name: "Dashed" },
  { dash: "dotted", name: "Dotted" },
];
const ENDS: readonly { end: LineEnd; name: string; path: string; filled?: boolean }[] = [
  { end: "none", name: "No end", path: "" },
  { end: "bulb", name: "Bulb", path: "M5 8a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0", filled: true },
  { end: "ring", name: "Ring", path: "M5 8a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0" },
  { end: "arrow", name: "Arrow", path: "M9 4 5 8l4 4" },
  { end: "bar", name: "Bar", path: "M5 3.5v9" },
];

const OVER: readonly { over: Over | undefined; name: string }[] = [
  { over: undefined, name: "1" },
  { over: 2, name: "2" },
  { over: 3, name: "3" },
];
/** What covers cells at the ends of the line, for the question how many. */
const covering = computed(() => {
  const [one, other] = new Set(props.look.ends.filter(covers));
  return other ? "bulb and ring" : one;
});

/** One end of the line: the first one where the drag starts, or the second where it ends. */
function setEnd(which: 0 | 1, end: LineEnd) {
  const ends: [LineEnd, LineEnd] = [...props.look.ends];
  ends[which] = end;
  emit("change", { ends });
}
</script>

<template>
  <fieldset v-if="!placed" class="segments four">
    <legend>Runs through</legend>
    <label v-for="{ through, name, title } in THROUGH" :key="through" :title="title">
      <input type="radio" name="line-through" :value="through" :checked="through === look.through" @change="$emit('change', { through })" /><span>{{ name }}</span>
    </label>
  </fieldset>
  <label class="slider">
    <span>Width</span><output>{{ look.width.toFixed(2) }} cell</output>
    <input
      type="range"
      aria-label="Width"
      :aria-valuetext="`${look.width.toFixed(2)} cell`"
      v-bind="slider(LIMITS.line.width)"
      :value="look.width"
      @input="$emit('change', { width: Number(($event.target as HTMLInputElement).value) })"
    />
  </label>
  <fieldset class="segments three">
    <legend>Style</legend>
    <label v-for="{ dash, name } in STYLES" :key="dash">
      <input type="radio" name="line-dash" :value="dash" :checked="dash === look.dash" @change="$emit('change', { dash })" /><span>{{ name }}</span>
    </label>
  </fieldset>
  <fieldset v-for="which in [0, 1] as const" :key="which" class="ends">
    <legend>{{ which === 0 ? "Starts with" : "Ends with" }}</legend>
    <div role="group" :aria-label="which === 0 ? 'Starts with' : 'Ends with'">
      <button
        v-for="{ end, name, path, filled } in ENDS"
        :key="end"
        type="button"
        :title="name"
        :aria-label="name"
        :aria-pressed="look.ends[which] === end"
        @click="setEnd(which, end)"
      >
        <svg viewBox="0 0 40 16" aria-hidden="true" :class="{ last: which === 1 }">
          <path :d="end === 'ring' ? 'M12 8h24' : 'M5 8h31'" />
          <path v-if="path" :d="path" :class="{ filled }" />
        </svg>
      </button>
    </div>
  </fieldset>
  <fieldset v-if="covering" class="segments three" title="Over two or three cells it becomes a pill, for a number of several digits">
    <legend>Cells under the {{ covering }}</legend>
    <label v-for="{ over, name } in OVER" :key="name">
      <input type="radio" name="line-over" :value="name" :checked="over === look.over" @change="$emit('change', { over })" /><span>{{ name }}</span>
    </label>
  </fieldset>
  <button type="button" class="swap" title="The start gets the end's shape and the end the start's" @click="$emit('change', { ends: [look.ends[1], look.ends[0]] })">
    Swap ends
  </button>
  <label v-if="!placed" class="check" title="Every drag stays a line of its own, as words in a word search do. It goes on from no other line">
    <input type="checkbox" :checked="look.apart === true" @change="$emit('change', { apart: ($event.target as HTMLInputElement).checked || undefined })" />
    <span>Each drag is its own line</span>
  </label>
  <ColourLine :model-value="look.ink" label="Ink" auto :own="own" @update:model-value="$emit('change', { ink: $event })" />
</template>
