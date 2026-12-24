<script setup lang="ts">
import { computed, ref } from "vue";
import type { Ink, SymbolLook } from "../document/design";
import { SHAPES, shapeKind } from "../document/symbols";
import { blockPath, OUTLINES } from "../sheet/symbolShapes";
import { LIMITS, slider } from "../tools/limits";
import type { Lands } from "../tools/places";
import type { SymbolSettings } from "../tools/symbol";
import ColourLine from "./ColourLine.vue";

/** `placed`: the settings are those of symbols that are there, and say nothing about where the next one goes. */
const props = defineProps<{ look: SymbolSettings; own: readonly Ink[]; placed?: boolean }>();
const emit = defineEmits<{ change: [look: Partial<SymbolSettings>] }>();

const LANDS: readonly { lands: Lands; name: string; title: string }[] = [
  { lands: "auto", name: "Auto", title: "A corner or a side when the pointer is near it, otherwise the cell" },
  { lands: "cell", name: "Cell", title: "Always the middle of the cell" },
  { lands: "side", name: "Side", title: "The nearest side" },
  { lands: "corner", name: "Corner", title: "The nearest corner" },
  { lands: "spot", name: "Spot", title: "A small spot inside the cell, toward a corner or a side" },
  { lands: "piece", name: "Piece", title: "A piece of a cell that borders cut" },
  { lands: "free", name: "Free", title: "Anywhere on the sheet, also beside the grid. Alt and a click do the same" },
];
const LINES: readonly { line: NonNullable<SymbolLook["line"]>; name: string; title: string }[] = [
  { line: "cut", name: "Interrupt", title: "The line on the side stops at the symbol" },
  { line: "join", name: "Join", title: "The line bends into the symbol. Only a chevron can" },
  { line: "keep", name: "Leave", title: "The line runs on under the symbol" },
];
/** A block shape that a new pad starts from. */
const FIRST_BLOCK: [number, number][] = [[1, 1], [1, 2], [1, 3], [2, 3]];

const search = ref("");
const shown = computed(() => SHAPES.filter(({ name }) => name.includes(search.value.trim().toLowerCase())));
const isBlock = computed(() => typeof props.look.shape === "object" && "cells" in props.look.shape);
const character = computed(() => (typeof props.look.shape === "object" && "character" in props.look.shape ? props.look.shape.character : ""));
const cells = computed(() => (typeof props.look.shape === "object" && "cells" in props.look.shape ? props.look.shape.cells : []));
/** The last block that was drawn, so that choosing the block again brings it back. */
const lastBlock = ref<[number, number][]>(FIRST_BLOCK);

const has = (x: number, y: number) => cells.value.some(([a, b]) => a === x && b === y);
function toggle(x: number, y: number) {
  const next: [number, number][] = has(x, y) ? cells.value.filter(([a, b]) => a !== x || b !== y) : [...cells.value, [x, y]];
  if (!next.length) return;
  lastBlock.value = next.toSorted(([a, b], [c, d]) => b - d || a - c);
  emit("change", { shape: { cells: lastBlock.value } });
}

/** One character, as a person sees it: a letter with its accents, or an emoji of several code points. */
function firstCharacter(text: string): string {
  const [first] = new Intl.Segmenter().segment(text);
  return first?.segment ?? "";
}
function typeCharacter(event: Event) {
  const typed = firstCharacter((event.target as HTMLInputElement).value.trim());
  if (typed) emit("change", { shape: { character: typed } });
}

const joins = computed(() => shapeKind(props.look.shape)?.joins === true);
const aims = computed(() => shapeKind(props.look.shape)?.aims === true);
</script>

<template>
  <div class="search">
    <input v-model="search" type="search" placeholder="Search shapes" aria-label="Search shapes" />
  </div>
  <div class="shapes" role="group" aria-label="Shape">
    <button
      v-for="{ name } in shown"
      :key="name"
      type="button"
      :title="name"
      :aria-label="name"
      :aria-pressed="look.shape === name"
      @click="$emit('change', { shape: name })"
    ><svg viewBox="-60 -60 120 120" aria-hidden="true"><path :d="OUTLINES[name]" fill-rule="evenodd" /></svg></button>
    <button
      v-if="'block'.includes(search.trim().toLowerCase())"
      type="button"
      title="Block shape"
      aria-label="Block shape"
      :aria-pressed="isBlock"
      @click="$emit('change', { shape: { cells: lastBlock } })"
    ><svg viewBox="-60 -60 120 120" aria-hidden="true"><path :d="blockPath(isBlock ? cells : lastBlock)" /></svg></button>
  </div>
  <label class="character">
    <span>or any character</span>
    <input type="text" :value="character" placeholder="type or paste" maxlength="16" @input="typeCharacter" />
  </label>
  <fieldset v-if="isBlock" class="pad">
    <legend>Block shape · {{ cells.length }} {{ cells.length === 1 ? "cell" : "cells" }}</legend>
    <div role="group" aria-label="Cells of the block">
      <template v-for="y in 5" :key="y">
        <button
          v-for="x in 5"
          :key="x"
          type="button"
          :aria-label="`Column ${x}, row ${y}`"
          :aria-pressed="has(x - 1, y - 1)"
          @click="toggle(x - 1, y - 1)"
        />
      </template>
    </div>
  </fieldset>
  <label class="check" title="Filled with the paper behind it, so a line under it does not show">
    <input type="checkbox" :checked="look.open === true" @change="$emit('change', { open: ($event.target as HTMLInputElement).checked || undefined })" />
    <span>Open</span>
  </label>
  <fieldset v-if="!placed" class="segments three">
    <legend>Lands on</legend>
    <label v-for="{ lands, name, title } in LANDS" :key="lands" :title="title">
      <input type="radio" name="symbol-lands" :value="lands" :checked="lands === look.lands" @change="$emit('change', { lands })" /><span>{{ name }}</span>
    </label>
  </fieldset>
  <label class="slider">
    <span>Size</span><output>{{ look.size.toFixed(2) }} cell</output>
    <input
      type="range"
      aria-label="Size"
      :aria-valuetext="`${look.size.toFixed(2)} cell`"
      v-bind="slider(LIMITS.symbol.size)"
      :value="look.size"
      @input="$emit('change', { size: Number(($event.target as HTMLInputElement).value) })"
    />
  </label>
  <label class="slider">
    <span>Turn <kbd>R</kbd> turns one step</span><output>{{ look.turn }}°</output>
    <input
      type="range"
      aria-label="Turn"
      :aria-valuetext="`${look.turn}°`"
      v-bind="slider(LIMITS.symbol.turn)"
      :value="look.turn"
      @input="$emit('change', { turn: Number(($event.target as HTMLInputElement).value) })"
    />
  </label>
  <label v-if="!placed" class="check" :title="aims ? 'Points toward the side or corner where the pointer is, turned on by the turn above' : 'Only arrows and chevrons aim'">
    <input type="checkbox" :checked="look.aims" :disabled="!aims" @change="$emit('change', { aims: ($event.target as HTMLInputElement).checked })" />
    <span>Aim with the pointer</span>
  </label>
  <fieldset class="segments three">
    <legend>On a line</legend>
    <label v-for="{ line, name, title } in LINES" :key="line" :title="title">
      <input
        type="radio"
        name="symbol-line"
        :value="line"
        :checked="line === (look.line ?? 'cut')"
        :disabled="line === 'join' && !joins"
        @change="$emit('change', { line })"
      /><span>{{ name }}</span>
    </label>
  </fieldset>
  <ColourLine :model-value="look.ink" label="Ink" auto :own="own" @update:model-value="$emit('change', { ink: $event })" />
</template>
