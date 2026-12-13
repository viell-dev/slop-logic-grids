<script setup lang="ts">
import { computed, useId } from "vue";
import type { RunTool } from "../model/runLines";
import AppIcon from "./AppIcon.vue";
import { RUN_TOOLS, runToolInfo } from "./runTools";

const props = defineProps<{
  tool: RunTool;
  /** Players of a puzzle that also asks for regions draw borders on the lines between cells. */
  borders: boolean;
  canUndo: boolean;
  canRedo: boolean;
  undoLabel: string | null;
  redoLabel: string | null;
}>();

const emit = defineEmits<{
  "update:tool": [tool: RunTool];
  undo: [];
  redo: [];
}>();
const id = useId();

const hint = computed(() => {
  const text = runToolInfo(props.tool).hint;
  return props.borders ? `${text} Tap the line between two cells to draw or erase a border.` : text;
});
</script>

<template>
  <div class="region-toolbar run-toolbar" role="group" aria-label="Play tools" data-testid="run-toolbar">
    <div class="region-tools run-tools" role="radiogroup" aria-label="Cell tool" :aria-describedby="`${id}-hint`">
      <label v-for="item in RUN_TOOLS" :key="item.value" class="region-tool run-tool" :title="`${item.label} (${item.key})`">
        <input
          type="radio"
          :name="`${id}-tool`"
          :value="item.value"
          :checked="tool === item.value"
          :aria-label="item.label"
          :data-testid="`run-tool-${item.value}`"
          @change="emit('update:tool', item.value)"
        />
        <span class="region-tool__face" aria-hidden="true">
          <AppIcon :name="item.icon" />
          <span class="run-tool__label">{{ item.label }}</span>
          <kbd class="tool__key">{{ item.key }}</kbd>
        </span>
      </label>
    </div>
    <div class="region-toolbar__history">
      <button
        type="button"
        class="icon-button"
        data-testid="run-undo"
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
        data-testid="run-redo"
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
