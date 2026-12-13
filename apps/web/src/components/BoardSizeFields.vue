<script setup lang="ts">
import { computed, useId } from "vue";
import { MAX_SIDE, MIN_SIDE } from "../model/geometry";
import { validSide, validSize, type BoardSize } from "./boardSize";

const size = defineModel<BoardSize>({ required: true });
const id = useId();
const presets = [[4, 4], [9, 9], [15, 15], [20, 15], [25, 25]] as const;
const valid = computed(() => validSize(size.value));
const fields = [["width", "Columns"], ["height", "Rows"]] as const;

// An empty or incomplete field leaves the draft invalid until the author finishes typing.
function change(axis: keyof BoardSize, event: Event): void {
  const value = (event.target as HTMLInputElement).value;
  size.value = { ...size.value, [axis]: /^\d+$/.test(value) ? Number(value) : NaN };
}
</script>

<template>
  <div class="dimensions">
    <div class="dimensions__controls">
      <div class="dimensions__fields">
        <label v-for="[axis, name] in fields" :key="axis">
          {{ name }}
          <input
            type="text"
            inputmode="numeric"
            :value="Number.isNaN(size[axis]) ? '' : size[axis]"
            :data-testid="`size-${axis}`"
            :aria-describedby="`${id}-limits`"
            :aria-invalid="!validSide(size[axis])"
            @focus="($event.target as HTMLInputElement).select()"
            @input="change(axis, $event)"
          />
        </label>
        <button
          type="button" class="swap" aria-label="Swap columns and rows" title="Swap columns and rows"
          @click="size = { width: size.height, height: size.width }"
        >
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor"
            stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M3 6h14l-4-4M17 14H3l4 4" />
          </svg>
        </button>
      </div>
      <p :id="`${id}-limits`" class="hint" :class="{ 'hint--warn': !valid }">
        {{ valid ? 'Each side can be' : 'Enter a whole number from' }} {{ MIN_SIDE }} to {{ MAX_SIDE }}{{ valid ? ' cells.' : '.' }}
      </p>
    </div>
    <div class="dimensions__preview" aria-hidden="true">
      <svg v-if="valid" :viewBox="`0 0 ${size.width * 10} ${size.height * 10}`" width="104" height="84">
        <rect width="100%" height="100%" fill="var(--blue-soft)" />
        <path v-for="i in size.width - 1" :key="`x${i}`" :d="`M${10*i} 0v${10*size.height}`" />
        <path v-for="i in size.height - 1" :key="`y${i}`" :d="`M0 ${10*i}h${10*size.width}`" />
        <rect width="100%" height="100%" stroke-width="2.5" />
      </svg>
    </div>
    <div class="dimensions__presets" role="group" aria-label="Common sizes">
      <button
        v-for="[w,h] in presets" :key="w" type="button"
        :aria-pressed="size.width === w && size.height === h"
        @click="size = { width: w, height: h }"
      >{{ w }} × {{ h }}</button>
    </div>
  </div>
</template>

<style scoped>
.dimensions {
  display: grid;
  grid-template-columns: minmax(0, 1fr) min(31%, 120px);
  align-items: center;
  gap: 10px 16px;
  container-type: inline-size;
}
.dimensions__fields {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 40px minmax(0, 1fr);
  align-items: end;
  gap: 4px;
  max-width: 290px;
}
label { min-width: 0; font-weight: 600; font-size: 0.9rem; }
label:nth-child(2) { grid-column: 3; }
input, button {
  min-height: 44px;
  color: var(--ink);
  font: inherit;
  font-variant-numeric: tabular-nums;
  background: var(--paper-raised);
  border: 1px solid var(--grid);
  border-radius: var(--radius-small);
}
input {
  display: block;
  width: 100%;
  margin-top: 5px;
  font-size: 1.15rem;
  padding: 5px 8px;
  text-align: center;
}
input[aria-invalid="true"] { border-color: var(--bad); }
button { cursor: pointer; touch-action: manipulation; }
.swap {
  grid-area: 1 / 2;
  display: grid;
  place-items: center;
  border-color: transparent;
  color: var(--ink-2);
}
.hint { margin: 5px 0 0; }
.dimensions__preview { display: grid; place-items: center; }
.dimensions__preview svg { max-width: 100%; color: var(--blue); }
.dimensions__preview path, .dimensions__preview rect:last-child {
  stroke: currentColor;
  vector-effect: non-scaling-stroke;
  fill: none;
}
.dimensions__preview path { opacity: 0.6; }
.dimensions__presets {
  grid-column: 1 / -1;
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 5px;
}
.dimensions__presets button { font-size: 0.875rem; padding: 4px 1px; border-color: var(--hairline); }
button[aria-pressed="true"], button:hover {
  border-color: var(--blue);
  background: var(--blue-soft);
}
@container (max-width: 370px) {
  .dimensions__presets { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
@media (max-width: 420px) {
  .dimensions { column-gap: 8px; grid-template-columns: minmax(0, 1fr) 25%; }
}
@media (forced-colors: active) {
  button[aria-pressed="true"] { outline: 2px solid Highlight; outline-offset: -3px; }
}
</style>
