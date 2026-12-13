<script setup lang="ts">
import { computed, useId } from "vue";
import type { TileRuns } from "../engine";
import type { AnswerMode, CellColor } from "../model/geometry";
import AppIcon from "./AppIcon.vue";
import { BACKGROUND, describeTile } from "./tileClues";
import TileSwatch from "./TileSwatch.vue";
import "./tile-editor.css";
import { cellToolsFor, sideToolsFor } from "./tools";
import type { CellTool, SideTool } from "./types";

const props = defineProps<{
  cellTool: CellTool | null;
  sideTool: SideTool;
  answerMode: AnswerMode;
  /** The stored color that is ink while row and column runs are on, which renames the color clues. */
  ink: CellColor | null;
  /** The puzzle's tile runs, whose fixed tile tool replaces the color clues, or `null`. */
  tiles?: TileRuns | null;
  /** The tile letter or background (`.`) that the fixed tile tool places. */
  tileValue?: string;
  canUndo: boolean;
  canRedo: boolean;
  undoLabel: string | null;
  redoLabel: string | null;
}>();

const emit = defineEmits<{
  "update:cellTool": [tool: CellTool | null];
  "update:sideTool": [tool: SideTool];
  "update:tileValue": [value: string];
  undo: [];
  redo: [];
  drawPicture: [];
}>();
const id = useId();

const tileRuns = computed(() => props.tiles ?? null);
const cellTools = computed(() => cellToolsFor(props.answerMode, props.ink, tileRuns.value !== null));
const sideTools = computed(() => sideToolsFor(props.answerMode, tileRuns.value !== null));
/** A tile puzzle that asks only for colors has no side clues; clearing alone is not worth a row. */
const showSides = computed(() => sideTools.value.some((tool) => tool.value !== "clear"));
const tileChoices = computed(() => {
  const runs = tileRuns.value;
  if (runs === null) return [];
  return [
    ...runs.tiles.map((tile) => ({ value: tile.id, short: tile.id, label: `Tile ${tile.id}, ${describeTile(tile)}` })),
    { value: BACKGROUND, short: "Bg", label: "Background" },
  ];
});

/** Choosing a tile also chooses the fixed tile tool, so the next cell selected receives it. */
function chooseTile(value: string): void {
  emit("update:tileValue", value);
  if (props.cellTool !== "tile") emit("update:cellTool", "tile");
}
</script>

<template>
  <div class="toolbar" :class="{ 'toolbar--tiles': tileRuns, 'toolbar--runs': ink }" role="group" aria-label="Design tools">
    <div class="tools tools--cells" :role="answerMode === 'borders' ? 'group' : 'radiogroup'" :aria-labelledby="`${id}-cells`" data-testid="cell-tools">
      <span :id="`${id}-cells`" class="tools__label">Cells</span>
      <div class="tools__items">
        <label v-for="item in cellTools" :key="item.value" class="tool" :title="`${item.hint} (${item.key})`">
          <input
            :type="answerMode === 'borders' ? 'checkbox' : 'radio'"
            class="visually-hidden"
            :name="`${id}-cell`"
            :value="item.value"
            :checked="cellTool === item.value"
            @change="emit('update:cellTool', ($event.target as HTMLInputElement).checked ? item.value : null)"
          />
          <span class="tool__face">
            <TileSwatch v-if="item.value === 'tile' && tileRuns" class="tool__swatch" :runs="tileRuns" :value="tileValue ?? BACKGROUND" />
            <AppIcon v-else :name="item.icon" />
            <span class="tool__label">{{ item.label }}</span>
            <kbd class="tool__key" aria-hidden="true">{{ item.key }}</kbd>
          </span>
        </label>
      </div>
    </div>
    <div
      v-if="tileRuns"
      class="tools tools--tiles tile-picker"
      role="radiogroup"
      :aria-labelledby="`${id}-tiles`"
      :aria-describedby="`${id}-tiles-keys`"
      data-testid="tile-picker"
    >
      <span :id="`${id}-tiles`" class="tools__label">Fixed tile</span>
      <div class="tools__items tile-picker__items">
        <label v-for="choice in tileChoices" :key="choice.value" class="tile-choice" :title="choice.label">
          <input
            type="radio"
            :name="`${id}-tile`"
            :value="choice.value"
            :checked="tileValue === choice.value"
            :aria-label="choice.label"
            :data-testid="`fixed-tile-${choice.value === BACKGROUND ? 'background' : choice.value}`"
            @change="chooseTile(choice.value)"
          />
          <span class="tile-choice__face" :class="{ 'is-tool': cellTool === 'tile' }">
            <TileSwatch class="tile-choice__swatch" :runs="tileRuns" :value="choice.value" />
            <span class="tile-choice__label" aria-hidden="true">{{ choice.short }}</span>
          </span>
        </label>
      </div>
      <span :id="`${id}-tiles-keys`" class="visually-hidden">Press [ or ] on the board to choose the previous or next tile.</span>
    </div>
    <div v-if="showSides" class="tools tools--sides" role="radiogroup" :aria-labelledby="`${id}-sides`" data-testid="side-tools">
      <span :id="`${id}-sides`" class="tools__label">Sides</span>
      <div class="tools__items">
        <label v-for="item in sideTools" :key="item.value" class="tool" :title="`${item.hint} (${item.key})`">
          <input
            type="radio"
            class="visually-hidden"
            :name="`${id}-side`"
            :value="item.value"
            :checked="sideTool === item.value"
            @change="emit('update:sideTool', item.value)"
          />
          <span class="tool__face">
            <AppIcon :name="item.icon" />
            <span class="tool__label">{{ item.label }}</span>
            <kbd class="tool__key" aria-hidden="true">{{ item.key }}</kbd>
          </span>
        </label>
      </div>
    </div>
    <div class="toolbar__history">
      <button
        type="button"
        class="icon-button"
        :disabled="!canUndo"
        :aria-label="undoLabel ? `Undo: ${undoLabel}` : 'Undo'"
        :title="undoLabel ? `Undo: ${undoLabel} (Ctrl+Z)` : 'Nothing to undo'"
        @click="emit('undo')"
      >
        <AppIcon name="undo" />
      </button>
      <button
        type="button"
        class="icon-button"
        :disabled="!canRedo"
        :aria-label="redoLabel ? `Redo: ${redoLabel}` : 'Redo'"
        :title="redoLabel ? `Redo: ${redoLabel} (Ctrl+Shift+Z)` : 'Nothing to redo'"
        @click="emit('redo')"
      >
        <AppIcon name="redo" />
      </button>
    </div>
    <p v-if="tileRuns" class="toolbar__hint">
      Select a cell to fix the chosen tile or background there, or a clue beside the board to edit the tile clues.
      <template v-if="showSides">Select the line between two cells to use the side tool.</template>
    </p>
    <div v-else-if="ink" class="toolbar__hint button-row">
      <button type="button" class="button button--primary" data-testid="draw-picture" @click="emit('drawPicture')">
        <AppIcon name="ink" /> Draw picture
      </button>
      <span>Generate row and column clues.</span>
    </div>
    <p v-else-if="answerMode === 'borders'" class="toolbar__hint">
      Select a line between cells to edit a side. Turn on Cut / restore to change the board shape, or Area size or
      Cell shape to give a region's size or shape from one of its cells.
    </p>
    <p v-else class="toolbar__hint">
      Select a cell to use the cell tool, or the line between two cells to use the side tool.
    </p>
  </div>
</template>
