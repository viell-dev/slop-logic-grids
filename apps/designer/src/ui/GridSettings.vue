<script setup lang="ts">
import { computed, ref, watch } from "vue";
import type { GridLook, Ink } from "../document/design";
import { GAP, type GridPanel } from "../tools/grid";
import { PRESETS, presetOf, type Boxes, type Preset } from "../tools/looks";
import ColourLine from "./ColourLine.vue";
import Icon from "./Icon.vue";

const props = defineProps<{ grid: GridPanel; own: readonly Ink[] }>();
const emit = defineEmits<{
  gap: [axis: string, before: number, size: number];
  open: [axis: string, before: number];
  look: [change: Partial<GridLook>];
  boxes: [boxes: Boxes];
  preset: [id: Preset["id"]];
}>();

const LINES: readonly { lines: GridLook["lines"]; name: string }[] = [
  { lines: "none", name: "None" },
  { lines: "dotted", name: "Dotted" },
  { lines: "solid", name: "Solid" },
];
const FRAMES: readonly { frame: GridLook["frame"]; name: string; title: string }[] = [
  { frame: "none", name: "None", title: "No frame" },
  { frame: "thin", name: "Thin", title: "A thin line round the printed cells" },
  { frame: "heavy", name: "Heavy", title: "A heavy line round the printed cells" },
  { frame: "corners", name: "Corners", title: "Only the corners of the frame" },
];
const BOXES: readonly { boxes: Boxes; name: string; title: string }[] = [
  { boxes: "none", name: "None", title: "Clues stand on the sheet" },
  { boxes: "tray", name: "Tray", title: "A tinted tray under each clue" },
  { boxes: "box", name: "Box", title: "A box round each clue" },
];
const preset = computed(() => presetOf(props.grid.look, props.grid.boxes));
const heavier = (event: Event) => Math.max(0, Math.min(99, Math.round(Number((event.target as HTMLInputElement).value)) || 0));

/** Where a new gap goes: between which lines of which direction, after the one counted from 1. */
const lines = computed(() => props.grid.lines.filter((one) => one.count > 1));
const axis = ref(lines.value[0]?.axis ?? "");
const after = ref(1);
const line = computed(() => lines.value.find((one) => one.axis === axis.value) ?? lines.value[0]);
// Another grid, or one with fewer lines, can leave the choice out of range.
watch(line, (now) => {
  if (now && now.axis !== axis.value) axis.value = now.axis;
});

const sized = (event: Event) => Number((event.target as HTMLInputElement).value);
function open(): void {
  if (!line.value) return;
  const { axis, low, count } = line.value;
  emit("open", axis, low + Math.min(Math.max(1, Math.round(after.value) || 1), count - 1));
}
</script>

<template>
  <p class="size" aria-live="polite">{{ grid.size }}</p>
  <fieldset class="looks">
    <legend>Look</legend>
    <div class="presets">
      <button v-for="one in PRESETS" :key="one.id" type="button" :title="one.title" :aria-pressed="one.id === preset" @click="emit('preset', one.id)">
        {{ one.name }}
      </button>
    </div>
  </fieldset>
  <label class="check" title="Dots where things snap">
    <input type="checkbox" :checked="grid.look.dots" @change="emit('look', { dots: ($event.target as HTMLInputElement).checked })" />
    <span>Dots</span>
  </label>
  <fieldset class="segments three">
    <legend>Lines</legend>
    <label v-for="{ lines, name } in LINES" :key="lines">
      <input type="radio" name="grid-lines" :value="lines" :checked="lines === grid.look.lines" @change="emit('look', { lines })" /><span>{{ name }}</span>
    </label>
  </fieldset>
  <label class="every" title="Every so many lines is heavier, counted from the first printed one. 0 makes none heavier">
    <span>Heavier every</span>
    <input
      type="number"
      min="0"
      max="99"
      step="1"
      :value="grid.look.heavyEvery ?? 0"
      :disabled="grid.look.lines === 'none'"
      @change="emit('look', { heavyEvery: heavier($event) })"
    />
    <span>lines</span>
  </label>
  <fieldset class="segments four">
    <legend>Frame</legend>
    <label v-for="{ frame, name, title } in FRAMES" :key="frame" :title="title">
      <input type="radio" name="grid-frame" :value="frame" :checked="frame === grid.look.frame" @change="emit('look', { frame })" /><span>{{ name }}</span>
    </label>
  </fieldset>
  <ColourLine :model-value="grid.look.paper" label="Paper" none :own="own" @update:model-value="emit('look', { paper: $event })" />
  <fieldset v-if="grid.boxes" class="segments three">
    <legend>Clue boxes</legend>
    <label v-for="{ boxes, name, title } in BOXES" :key="boxes" :title="title">
      <input type="radio" name="grid-boxes" :value="boxes" :checked="boxes === grid.boxes" @change="emit('boxes', boxes)" /><span>{{ name }}</span>
    </label>
  </fieldset>
  <fieldset class="gaps">
    <legend>Gaps</legend>
    <ul v-if="grid.gaps.length">
      <li v-for="gap in grid.gaps" :key="`${gap.axis} ${gap.before}`">
        <label>
          <span>{{ gap.words }}</span>
          <input
            type="number"
            :aria-label="`Gap between ${gap.words.toLowerCase()}, in cells`"
            min="0"
            :max="Math.max(GAP.most, gap.size)"
            :step="GAP.step"
            :value="gap.size"
            @change="emit('gap', gap.axis, gap.before, sized($event))"
          />
        </label>
        <button type="button" class="quiet" :aria-label="`Close the gap between ${gap.words.toLowerCase()}`" title="Close the gap" @click="emit('gap', gap.axis, gap.before, 0)">
          <Icon name="close" />
        </button>
      </li>
    </ul>
    <p v-else class="none">Drag a grip between two lines, or open one here.</p>
    <div v-if="line" class="open">
      <select v-model="axis" aria-label="Lines of the new gap">
        <option v-for="one in lines" :key="one.axis" :value="one.axis">{{ one.name }}</option>
      </select>
      <label>
        <span>after</span>
        <input v-model.number="after" type="number" aria-label="After line" min="1" :max="line.count - 1" step="1" />
      </label>
      <button type="button" class="quiet" @click="open">Open</button>
    </div>
  </fieldset>
</template>
