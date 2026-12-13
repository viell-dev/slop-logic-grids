<script setup lang="ts">
import { computed } from "vue";
import type { Relation } from "../engine";
import type { StepState } from "./chainClues";
import "./board-chains.css";

/**
 * One step of a path condition, drawn inside an SVG: = for "same" or ≠ for "different" on a small
 * square tag, so it never reads as a relation clue's round badge. While a player inspects the
 * condition, a step the colors decide gets a ring: solid where it holds, dashed where it fails.
 */
const props = withDefaults(defineProps<{ relation: Relation; x: number; y: number; state?: StepState | null; scale?: number }>(), {
  state: null,
  scale: 1,
});

const HALF = 11;
const glyph = computed(() => {
  const bars = "M-6 -3.5h12M-6 3.5h12";
  return props.relation === "same" ? bars : `${bars}M3 -8L-3 8`;
});
const transform = computed(() => `translate(${props.x} ${props.y})${props.scale === 1 ? "" : ` scale(${props.scale})`}`);
</script>

<template>
  <g class="chain-step" :class="[`chain-step--${relation}`, state && `is-${state}`]" :transform="transform">
    <rect v-if="state === 'holds' || state === 'fails'" class="chain-step__ring" :x="-HALF - 5" :y="-HALF - 5" :width="HALF * 2 + 10" :height="HALF * 2 + 10" rx="9" />
    <rect class="chain-step__tag" :x="-HALF" :y="-HALF" :width="HALF * 2" :height="HALF * 2" rx="5" />
    <path class="chain-step__glyph" :d="glyph" />
  </g>
</template>
