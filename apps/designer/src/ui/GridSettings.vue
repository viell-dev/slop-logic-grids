<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { GAP, type GridPanel } from "../tools/grid";
import Icon from "./Icon.vue";

const props = defineProps<{ grid: GridPanel }>();
const emit = defineEmits<{ gap: [axis: string, before: number, size: number]; open: [axis: string, before: number] }>();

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
