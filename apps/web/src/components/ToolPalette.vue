<script setup lang="ts">
import { computed, useId } from "vue";
import type { AnswerMode, CellColor } from "../model/geometry";
import AppIcon from "./AppIcon.vue";
import { cellToolsFor, sideToolsFor } from "./tools";
import type { CellTool, SideTool } from "./types";

const props = defineProps<{
  cellTool: CellTool | null;
  sideTool: SideTool;
  answerMode: AnswerMode;
  /** The stored color that is ink while row and column runs are on, which renames the color clues. */
  ink: CellColor | null;
  canUndo: boolean;
  canRedo: boolean;
  undoLabel: string | null;
  redoLabel: string | null;
}>();

const emit = defineEmits<{
  "update:cellTool": [tool: CellTool | null];
  "update:sideTool": [tool: SideTool];
  undo: [];
  redo: [];
}>();
const id = useId();

const cellTools = computed(() => cellToolsFor(props.answerMode, props.ink));
const sideTools = computed(() => sideToolsFor(props.answerMode));
</script>

<template>
  <div class="toolbar" role="group" aria-label="Design tools">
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
            <AppIcon :name="item.icon" />
            <span class="tool__label">{{ item.label }}</span>
            <kbd class="tool__key" aria-hidden="true">{{ item.key }}</kbd>
          </span>
        </label>
      </div>
    </div>
    <div class="tools tools--sides" role="radiogroup" :aria-labelledby="`${id}-sides`" data-testid="side-tools">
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
    <p v-if="answerMode === 'borders'" class="toolbar__hint">
      Select a line between cells to edit a side. Turn on Cut / restore to change the board shape, or Area size or
      Cell shape to give a region's size or shape from one of its cells.
    </p>
    <p v-else class="toolbar__hint">
      Select a cell to use the cell tool, or the line between two cells to use the side tool.
    </p>
  </div>
</template>
