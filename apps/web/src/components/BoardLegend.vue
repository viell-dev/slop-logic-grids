<script setup lang="ts">
import { computed } from "vue";
import type { Puzzle } from "../engine";
import { answerModeOf, asksBorders, asksColors, relationsOf } from "../model/puzzle";
import type { BoardMode } from "./types";

const props = defineProps<{ mode: BoardMode; puzzle: Puzzle }>();

const colors = computed(() => asksColors(answerModeOf(props.puzzle)));
const borders = computed(() => asksBorders(answerModeOf(props.puzzle)));
/** Authors see every relation they can place; players only those the puzzle uses. */
const relationShown = computed(() => {
  const used = new Set(relationsOf(props.puzzle).map(([, , relation]) => relation));
  const all = props.mode === "design" && colors.value;
  return { same: all || used.has("same"), different: all || used.has("different") };
});
</script>

<template>
  <ul class="legend" aria-label="Board key">
    <template v-if="colors">
      <li>
        <svg viewBox="0 0 40 40" aria-hidden="true" class="legend__swatch">
          <rect width="40" height="40" class="board__cell board__cell--blue" />
          <circle cx="20" cy="20" r="8" class="board__glyph board__glyph--blue" />
        </svg>
        Blue (circle)
      </li>
      <li>
        <svg viewBox="0 0 40 40" aria-hidden="true" class="legend__swatch">
          <rect width="40" height="40" class="board__cell board__cell--yellow" />
          <path d="M20 10 30 20 20 30 10 20Z" class="board__glyph board__glyph--yellow" />
        </svg>
        Yellow (diamond)
      </li>
      <li>
        <svg viewBox="0 0 40 40" aria-hidden="true" class="legend__swatch">
          <rect width="40" height="40" class="board__cell board__cell--empty" />
          <path d="M4 4h14L4 18Z" class="board__pin board__pin--legend" />
        </svg>
        Fixed color (pin)
      </li>
    </template>
    <li v-if="relationShown.same">
      <svg viewBox="0 0 40 40" aria-hidden="true" class="legend__swatch">
        <rect width="40" height="40" class="board__cell board__cell--empty" />
        <line x1="20" y1="2" x2="20" y2="38" class="board__grid" />
        <g class="board__relation board__relation--same">
          <circle cx="20" cy="20" r="11" />
          <path d="M14.5 17h11M14.5 23h11" />
        </g>
      </svg>
      Same color (=)
    </li>
    <li v-if="relationShown.different">
      <svg viewBox="0 0 40 40" aria-hidden="true" class="legend__swatch">
        <rect width="40" height="40" class="board__cell board__cell--empty" />
        <line x1="20" y1="2" x2="20" y2="38" class="board__grid" />
        <g class="board__relation board__relation--different">
          <circle cx="20" cy="20" r="11" />
          <path d="M14.5 17h11M14.5 23h11M22.5 12.5l-5 15" />
        </g>
      </svg>
      Different colors (≠)
    </li>
    <template v-if="borders">
      <li>
        <svg viewBox="0 0 40 40" aria-hidden="true" class="legend__swatch">
          <rect width="40" height="40" class="board__cell board__cell--empty" />
          <line x1="20" y1="2" x2="20" y2="38" class="board__border board__border--given-line" />
          <circle cx="20" cy="20" r="3" class="board__rivet" />
        </svg>
        Fixed border (rivet)
      </li>
      <li v-if="mode === 'play'">
        <svg viewBox="0 0 40 40" aria-hidden="true" class="legend__swatch">
          <rect width="40" height="40" class="board__cell board__cell--empty" />
          <line x1="20" y1="2" x2="20" y2="38" class="board__border board__border--drawn-line" />
        </svg>
        Your border
      </li>
      <li>
        <svg viewBox="0 0 40 40" aria-hidden="true" class="legend__swatch">
          <rect width="40" height="40" class="board__cell board__cell--empty" />
          <line x1="2" y1="20" x2="38" y2="20" class="board__grid" />
          <g class="board__bridge" transform="translate(20 20) scale(0.7)">
            <rect x="-7" y="-16" width="14" height="19" rx="7" />
            <rect x="-7" y="-3" width="14" height="19" rx="7" />
          </g>
        </svg>
        Fixed open (link)
      </li>
    </template>
    <li>
      <svg viewBox="0 0 40 40" aria-hidden="true" class="legend__swatch">
        <rect width="40" height="40" class="legend__hole" />
      </svg>
      Hole
    </li>
  </ul>
</template>
