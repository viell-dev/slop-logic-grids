<script setup lang="ts">
import { computed, nextTick } from "vue";
import type { Puzzle, TileRuns } from "../engine";
import type { AnswerMode } from "../model/geometry";
import AppIcon from "./AppIcon.vue";
import { tileCluedCount } from "../model/puzzle";
import { tileWarnings } from "../model/tileLines";
import { describeTile } from "./tileClues";
import TileSwatch from "./TileSwatch.vue";
import "./tile-editor.css";

const props = defineProps<{ puzzle: Puzzle; runs: TileRuns | null; mode: AnswerMode }>();
const emit = defineEmits<{
  /** Turns tile runs on or off; the parent confirms anything it would remove. */
  tiles: [enabled: boolean];
  editPalette: [];
  editClues: [];
}>();

const summary = computed(() => {
  const runs = props.runs;
  if (runs === null) return "";
  const total = props.puzzle.width + props.puzzle.height;
  const clued = tileCluedCount(runs);
  const finished = props.mode === "both" ? "tiles and borders" : "tiles";
  const blanks = `players may leave background blank, and finished ${finished} are recognized as they play`;
  if (clued === total) return `Every line has a clue, so ${blanks}.`;
  return `${clued} of ${total} lines have clues. With a clue on every line, ${blanks}.`;
});
/**
 * The parent may ask first and the author may cancel. The switch then shows the puzzle's state
 * again rather than the click, since the bound value itself did not change.
 */
function onSwitch(event: Event): void {
  const input = event.target as HTMLInputElement;
  emit("tiles", input.checked);
  void nextTick(() => {
    input.checked = props.runs !== null;
  });
}

const warnings = computed(() => tileWarnings(props.puzzle));
</script>

<template>
  <div class="runs-setting tile-setting" data-testid="tile-setting">
    <label class="switch">
      <input
        type="checkbox"
        role="switch"
        data-testid="tiles-switch"
        :checked="runs !== null"
        @change="onSwitch"
      />
      <span class="switch__track" aria-hidden="true"><span class="switch__thumb" /></span>
      <span class="switch__text">
        <strong>Multicolor tiles</strong>
        <span>
          Cells hold tiles from a palette instead of two colors, and the clues beside the board give each row's and
          column's runs of tiles in order.
        </span>
      </span>
    </label>
    <div v-if="runs !== null" class="runs-setting__body">
      <ul class="tile-key" aria-label="Palette" data-testid="tile-key">
        <li v-for="tile in runs.tiles" :key="tile.id" :title="`Tile ${tile.id}, ${describeTile(tile)}`">
          <TileSwatch class="tile-key__swatch" :runs="runs" :value="tile.id" />
          <span class="visually-hidden">Tile {{ tile.id }}, {{ describeTile(tile) }}</span>
          <strong aria-hidden="true">{{ tile.id }}</strong>
        </li>
        <li title="Background">
          <TileSwatch class="tile-key__swatch" :runs="runs" value="." />
          <span class="visually-hidden">Background</span>
          <span aria-hidden="true">bg</span>
        </li>
      </ul>
      <p class="hint" data-testid="tile-summary">{{ summary }}</p>
      <div class="button-row">
        <button type="button" class="button button--quiet" data-testid="edit-palette" @click="emit('editPalette')">
          <AppIcon name="ink" /> Edit palette
        </button>
        <button type="button" class="button button--quiet" data-testid="edit-tile-clues" @click="emit('editClues')">
          <AppIcon name="runs" /> Edit tile clues
        </button>
      </div>
    </div>
    <p v-for="problem in warnings" :key="problem" class="hint hint--warn" data-testid="tile-warning">
      <AppIcon name="alert" /> {{ problem }}
    </p>
  </div>
</template>
