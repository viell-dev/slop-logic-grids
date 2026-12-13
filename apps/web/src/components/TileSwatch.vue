<script setup lang="ts">
import { computed } from "vue";
import type { TileRuns } from "../engine";
import { tileShape } from "./boardTiles";
import "./board-tiles.css";

/**
 * A square drawing of one tile value: a tile ID or `.` for background. It carries no text and is
 * hidden from assistive technology, so give the control or entry around it its own label. It is
 * 1.5em square by default; size it with CSS `inline-size` and `block-size`.
 */
const props = defineProps<{ runs: TileRuns; value: string }>();

const shape = computed(() => tileShape(props.runs, props.value, 0, 0, 40));
</script>

<template>
  <svg class="tile-swatch" viewBox="0 0 40 40" aria-hidden="true" focusable="false" :data-tile="value" :data-kind="shape.kind">
    <path v-for="(piece, index) in shape.pieces" :key="index" class="tile-swatch__piece" :d="piece.d" :style="{ fill: piece.color }" />
    <path v-if="shape.divider" class="tile-swatch__divider" :d="shape.divider" :style="{ stroke: shape.mark }" />
    <path v-if="shape.cross" class="tile-swatch__cross" :d="shape.cross" :style="{ stroke: shape.mark }" />
    <path v-if="shape.kind === 'missing'" class="tile-swatch__cross" d="M12 12l16 16m0 -16l-16 16" :style="{ stroke: shape.mark }" />
    <rect class="tile-swatch__rim" x="0.75" y="0.75" width="38.5" height="38.5" rx="3" />
  </svg>
</template>
