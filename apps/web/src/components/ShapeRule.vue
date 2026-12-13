<script setup lang="ts">
import { computed } from "vue";
import type { RegionShape } from "../engine";
import { describeShape, mirrorImage, shapeTurns } from "../model/shapes";
import ShapeFigure from "./ShapeFigure.vue";

const props = withDefaults(
  defineProps<{
    shape: RegionShape;
    large?: boolean;
    /** What the drawing is called in its accessible description, such as `Shape A`. */
    name?: string;
    /** What has to match the shape. */
    note?: string;
  }>(),
  { large: false, name: "Region shape", note: "Regions may turn but never flip over." },
);

const count = computed(() => props.shape.cells.length);
const label = computed(() => `${props.name}: ${describeShape(props.shape.cells)}`);
/** Every distinct way a region may lie, then the mirror image the rule excludes, if it differs. */
const turns = computed(() => shapeTurns(props.shape.cells));
const mirror = computed(() => mirrorImage(props.shape.cells));
const turnsLabel = computed(() => {
  const ways = turns.value.length;
  return ways === 1
    ? "Allowed: the shape in any turn, which always looks the same"
    : `Allowed: the shape in each of its ${ways} different turns`;
});
</script>

<template>
  <figure class="shape-rule" :class="{ 'shape-rule--large': large }" data-testid="shape-rule">
    <div class="shape-rule__main">
      <ShapeFigure class="shape-rule__template" :cells="shape.cells" :cell="large ? 22 : 16" :label="label" />
      <figcaption class="shape-rule__caption">
        <strong>{{ count }} {{ count === 1 ? "cell" : "cells" }}</strong>
        <span>{{ note }}</span>
      </figcaption>
    </div>
    <div class="shape-rule__ways">
      <div class="shape-rule__way" role="img" :aria-label="turnsLabel" data-testid="shape-turns">
        <span class="shape-rule__way-label" aria-hidden="true">Allowed</span>
        <span class="shape-rule__figures">
          <ShapeFigure v-for="(turn, index) in turns" :key="index" :cells="turn" :cell="large ? 10 : 8" />
        </span>
      </div>
      <div
        v-if="mirror"
        class="shape-rule__way shape-rule__way--excluded"
        role="img"
        aria-label="Not allowed: the mirror image"
        data-testid="shape-mirror"
      >
        <span class="shape-rule__way-label" aria-hidden="true">Not allowed</span>
        <span class="shape-rule__figures">
          <ShapeFigure :cells="mirror" :cell="large ? 10 : 8" crossed />
        </span>
      </div>
    </div>
  </figure>
</template>
