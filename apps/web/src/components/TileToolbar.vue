<script setup lang="ts">
import { computed, useId } from "vue";
import type { TileRuns } from "../engine";
import AppIcon from "./AppIcon.vue";
import { tileToolsFor, type TileTool } from "./tileTools";
import TileSwatch from "./TileSwatch.vue";
import "./tile-editor.css";

const props = defineProps<{
  runs: TileRuns;
  /** A tile letter, background (`.`), or `null` for the eraser. */
  tool: TileTool;
  /** Players of a puzzle that also asks for regions draw borders on the lines between cells. */
  borders: boolean;
  canUndo: boolean;
  canRedo: boolean;
  undoLabel: string | null;
  redoLabel: string | null;
}>();

const emit = defineEmits<{
  "update:tool": [tool: TileTool];
  undo: [];
  redo: [];
}>();
const id = useId();

const tools = computed(() => tileToolsFor(props.runs));
const hint = computed(() => {
  const text = tools.value.find((item) => item.value === props.tool)?.hint ?? "";
  const pick = " Choose a tile in a clue beside the board to pick it up.";
  return props.borders ? `${text}${pick} Tap the line between two cells to draw or erase a border.` : `${text}${pick}`;
});
</script>

<template>
  <div class="region-toolbar tile-toolbar" role="group" aria-label="Play tools" data-testid="tile-toolbar">
    <div class="region-tools tile-tools" role="radiogroup" aria-label="Cell tool" :aria-describedby="`${id}-hint`">
      <label
        v-for="item in tools"
        :key="item.testId"
        class="region-tool tile-tool"
        :class="{ 'tile-tool--erase': item.value === null, 'tile-tool--background': item.value === '.' }"
        :title="item.key === null ? item.label : `${item.label} (${item.key})`"
      >
        <input
          type="radio"
          :name="`${id}-tool`"
          :value="item.testId"
          :checked="tool === item.value"
          :aria-label="item.label"
          :aria-keyshortcuts="item.key ?? undefined"
          :data-testid="`tile-tool-${item.testId}`"
          @change="emit('update:tool', item.value)"
        />
        <span class="region-tool__face tile-tool__face" aria-hidden="true">
          <AppIcon v-if="item.value === null" name="erase" />
          <TileSwatch v-else class="tile-tool__swatch" :runs="runs" :value="item.value" />
          <span class="tile-tool__label">{{ item.short }}</span>
          <kbd v-if="item.key !== null" class="tool__key">{{ item.key }}</kbd>
        </span>
      </label>
    </div>
    <div class="region-toolbar__history">
      <button
        type="button"
        class="icon-button"
        data-testid="tile-undo"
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
        data-testid="tile-redo"
        :disabled="!canRedo"
        :aria-label="redoLabel ? `Redo: ${redoLabel}` : 'Redo'"
        :title="redoLabel ? `Redo: ${redoLabel} (Ctrl+Shift+Z)` : 'Nothing to redo'"
        @click="emit('redo')"
      >
        <AppIcon name="redo" />
      </button>
    </div>
    <p :id="`${id}-hint`" class="region-toolbar__hint" data-testid="play-hint">{{ hint }}</p>
  </div>
</template>
