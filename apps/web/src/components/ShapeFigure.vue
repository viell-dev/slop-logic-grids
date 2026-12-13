<script setup lang="ts">
import { computed } from "vue";
import { normalizeCells, shapeBounds, type TemplateCell } from "../model/shapes";

const props = withDefaults(
  defineProps<{
    cells: readonly TemplateCell[];
    /** The size of one cell on screen, in CSS pixels. */
    cell?: number;
    /** The accessible description. Without one the drawing is decorative. */
    label?: string;
    /** Marks a way the shape may not lie, such as its mirror image. */
    crossed?: boolean;
  }>(),
  { cell: 16, label: undefined, crossed: false },
);

/** Drawing units per cell, and the margin that keeps the outline inside the drawing. */
const UNIT = 10;
const PAD = 1.5;

const normalized = computed(() => normalizeCells(props.cells));
const bounds = computed(() => shapeBounds(normalized.value));
const viewBox = computed(
  () => `${-PAD} ${-PAD} ${bounds.value.width * UNIT + PAD * 2} ${bounds.value.height * UNIT + PAD * 2}`,
);
const size = computed(() => ({
  width: ((bounds.value.width * UNIT + PAD * 2) * props.cell) / UNIT,
  height: ((bounds.value.height * UNIT + PAD * 2) * props.cell) / UNIT,
}));

/** The rim of the shape, including the edges of any hole inside it, as separate unit strokes. */
const outline = computed(() => {
  const filled = new Set(normalized.value.map(([x, y]) => `${x},${y}`));
  const has = (x: number, y: number): boolean => filled.has(`${x},${y}`);
  const parts: string[] = [];
  for (const [x, y] of normalized.value) {
    const left = x * UNIT;
    const top = y * UNIT;
    if (!has(x, y - 1)) parts.push(`M${left} ${top}h${UNIT}`);
    if (!has(x, y + 1)) parts.push(`M${left} ${top + UNIT}h${UNIT}`);
    if (!has(x - 1, y)) parts.push(`M${left} ${top}v${UNIT}`);
    if (!has(x + 1, y)) parts.push(`M${left + UNIT} ${top}v${UNIT}`);
  }
  return parts.join("");
});
</script>

<template>
  <svg
    class="shape-figure"
    :class="{ 'shape-figure--crossed': crossed }"
    :viewBox="viewBox"
    :width="size.width"
    :height="size.height"
    :role="label ? 'img' : undefined"
    :aria-label="label"
    :aria-hidden="label ? undefined : 'true'"
    focusable="false"
  >
    <rect
      v-for="[x, y] in normalized"
      :key="`${x},${y}`"
      class="shape-figure__cell"
      :x="x * UNIT"
      :y="y * UNIT"
      :width="UNIT"
      :height="UNIT"
    />
    <path class="shape-figure__outline" :d="outline" />
    <path
      v-if="crossed"
      class="shape-figure__cross"
      :d="`M${-PAD / 2} ${-PAD / 2}L${bounds.width * UNIT + PAD / 2} ${bounds.height * UNIT + PAD / 2}`"
    />
  </svg>
</template>
