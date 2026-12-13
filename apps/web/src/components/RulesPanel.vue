<script setup lang="ts">
import { computed, useId } from "vue";
import type { Puzzle } from "../engine";
import { MAX_REGION_SIZE, MAX_SIDE, MIN_SIDE, type Rules } from "../model/geometry";
import { activeCount } from "../model/puzzle";
import AppIcon from "./AppIcon.vue";
import NumberStepper from "./NumberStepper.vue";

const props = defineProps<{ puzzle: Puzzle }>();
const emit = defineEmits<{
  resize: [width: number, height: number];
  rules: [rules: Rules];
  blank: [];
  example: [];
}>();

const id = useId();
const cells = computed(() => activeCount(props.puzzle));
const size = computed(() => props.puzzle.rules.regionSize);
const sizeWarning = computed(() => {
  const value = size.value;
  if (value === null) return null;
  if (value > cells.value) return `The board has only ${cells.value} cells, so regions of ${value} cannot fit.`;
  if (cells.value % value !== 0) return `${cells.value} cells cannot be split evenly into regions of ${value}.`;
  return null;
});

function setAlternate(alternate: boolean): void {
  emit("rules", { alternate, regionSize: props.puzzle.rules.regionSize });
}

function setSizeEnabled(enabled: boolean): void {
  const fallback = Math.min(3, cells.value) || 1;
  emit("rules", { alternate: props.puzzle.rules.alternate, regionSize: enabled ? fallback : null });
}

function setSize(value: number): void {
  emit("rules", { alternate: props.puzzle.rules.alternate, regionSize: value });
}
</script>

<template>
  <section class="panel-section" :aria-labelledby="`${id}-board`">
    <h2 :id="`${id}-board`" class="panel-section__title">Board</h2>
    <div class="steppers">
      <NumberStepper
        label="Columns"
        :value="puzzle.width"
        :min="MIN_SIDE"
        :max="MAX_SIDE"
        test-id="columns"
        @change="(value) => emit('resize', value, puzzle.height)"
      />
      <NumberStepper
        label="Rows"
        :value="puzzle.height"
        :min="MIN_SIDE"
        :max="MAX_SIDE"
        test-id="rows"
        @change="(value) => emit('resize', puzzle.width, value)"
      />
    </div>
    <p class="hint">{{ cells }} active {{ cells === 1 ? "cell" : "cells" }}. Resizing clears play marks and drops clues outside the board. Undo restores them.</p>
    <div class="button-row">
      <button type="button" class="button button--quiet" @click="emit('blank')">
        <AppIcon name="blank" /> Blank board
      </button>
      <button type="button" class="button button--quiet" @click="emit('example')">
        <AppIcon name="spark" /> Worked example
      </button>
    </div>
  </section>

  <section class="panel-section" :aria-labelledby="`${id}-rules`">
    <h2 :id="`${id}-rules`" class="panel-section__title">Rules</h2>
    <label class="switch">
      <input
        type="checkbox"
        role="switch"
        :checked="puzzle.rules.alternate"
        @change="setAlternate(($event.target as HTMLInputElement).checked)"
      />
      <span class="switch__track" aria-hidden="true"><span class="switch__thumb" /></span>
      <span class="switch__text">
        <strong>Alternating colors</strong>
        <span>Cells sharing a side are opposite colors, even across a border.</span>
      </span>
    </label>
    <label class="switch">
      <input
        type="checkbox"
        role="switch"
        :checked="size !== null"
        @change="setSizeEnabled(($event.target as HTMLInputElement).checked)"
      />
      <span class="switch__track" aria-hidden="true"><span class="switch__thumb" /></span>
      <span class="switch__text">
        <strong>Fixed region size</strong>
        <span>Cells joined through open sides form regions of one size.</span>
      </span>
    </label>
    <div v-if="size !== null" class="region-size">
      <NumberStepper label="Cells per region" :value="size" :min="1" :max="MAX_REGION_SIZE" unit="cells" test-id="region-size" @change="setSize" />
    </div>
    <p v-if="sizeWarning" class="hint hint--warn"><AppIcon name="alert" /> {{ sizeWarning }}</p>
    <p class="hint">Always: every border must separate two different regions.</p>
  </section>
</template>
