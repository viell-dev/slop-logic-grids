<script setup lang="ts">
import { computed } from "vue";
import { badgeParts, type CountSymbol } from "./countClues";

/**
 * A count clue's badge, drawn inside an SVG: the color's symbol beside the number, on its own paper
 * so it reads over any cell. The symbol matches the board's marks, a circle for blue and a diamond for
 * yellow, or a solid square for ink and a cross for background on a board with run clues, so the
 * badge never depends on color alone.
 */
const props = withDefaults(defineProps<{ symbol: CountSymbol; count: number; x: number; y: number; scale?: number }>(), {
  scale: 1,
});

const parts = computed(() => badgeParts(props.count, 0, 0));
const half = computed(() => parts.value.symbol.size / 2);
const transform = computed(() => `translate(${props.x} ${props.y})${props.scale === 1 ? "" : ` scale(${props.scale})`}`);
</script>

<template>
  <g class="count-badge" :class="`count-badge--${symbol}`" :transform="transform">
    <rect class="count-badge__tag" :x="parts.x" :y="parts.y" :width="parts.width" :height="parts.height" rx="9" />
    <g :transform="`translate(${parts.symbol.x} ${parts.symbol.y})`">
      <circle v-if="symbol === 'blue'" class="count-badge__symbol" r="7" />
      <path v-else-if="symbol === 'yellow'" class="count-badge__symbol" :d="`M0 ${-half}L${half} 0L0 ${half}L${-half} 0Z`" />
      <rect v-else-if="symbol === 'ink'" class="count-badge__symbol" x="-6.5" y="-6.5" width="13" height="13" rx="2" />
      <g v-else class="count-badge__cross">
        <rect x="-6.5" y="-6.5" width="13" height="13" rx="2" />
        <path d="M-3.5 -3.5l7 7m0 -7l-7 7" />
      </g>
    </g>
    <text class="count-badge__number" :x="parts.text.x" :y="parts.text.y">{{ count }}</text>
  </g>
</template>
