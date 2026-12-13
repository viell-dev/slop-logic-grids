<script setup lang="ts">
import { useId } from "vue";
import AppIcon from "./AppIcon.vue";
import type { DesignTool, IconName } from "./types";

defineProps<{
  tool: DesignTool;
  canUndo: boolean;
  canRedo: boolean;
  undoLabel: string | null;
  redoLabel: string | null;
}>();

const emit = defineEmits<{ "update:tool": [tool: DesignTool]; undo: []; redo: [] }>();
const name = useId();

const tools: { value: DesignTool; label: string; hint: string; icon: IconName; key: string }[] = [
  { value: "blue", label: "Blue clue", hint: "Fix a cell blue", icon: "blue", key: "1" },
  { value: "yellow", label: "Yellow clue", hint: "Fix a cell yellow", icon: "yellow", key: "2" },
  { value: "hole", label: "Cut / restore", hint: "Remove a cell from the board or put it back", icon: "cut", key: "3" },
  { value: "erase", label: "Erase", hint: "Remove a clue from a cell or side", icon: "erase", key: "4" },
];
</script>

<template>
  <div class="toolbar" role="group" aria-label="Design tools">
    <fieldset class="tools">
      <legend class="visually-hidden">Cell tool</legend>
      <label v-for="item in tools" :key="item.value" class="tool" :title="`${item.hint} (${item.key})`">
        <input
          type="radio"
          class="visually-hidden"
          :name="name"
          :value="item.value"
          :checked="tool === item.value"
          @change="emit('update:tool', item.value)"
        />
        <span class="tool__face">
          <AppIcon :name="item.icon" />
          <span class="tool__label">{{ item.label }}</span>
          <kbd class="tool__key" aria-hidden="true">{{ item.key }}</kbd>
        </span>
      </label>
    </fieldset>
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
  </div>
</template>
