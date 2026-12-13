<script setup lang="ts">
import { computed, useId } from "vue";
import type { RegionTool } from "../model/regions";
import AppIcon from "./AppIcon.vue";
import { REGION_TOOLS, regionToolInfo } from "./regionTools";

const props = defineProps<{
  tool: RegionTool;
  canUndo: boolean;
  canRedo: boolean;
  undoLabel: string | null;
  redoLabel: string | null;
}>();

const emit = defineEmits<{
  "update:tool": [tool: RegionTool];
  undo: [];
  redo: [];
}>();
const id = useId();

const hint = computed(() => regionToolInfo(props.tool).hint);
</script>

<template>
  <div class="region-toolbar" role="group" aria-label="Play tools" data-testid="region-toolbar">
    <div class="region-tools" role="radiogroup" aria-label="Tool" :aria-describedby="`${id}-hint`">
      <label
        v-for="item in REGION_TOOLS"
        :key="item.value"
        class="region-tool"
        :class="`region-tool--${item.kind}`"
        :title="`${item.label} (${item.key})`"
      >
        <input
          type="radio"
          :name="`${id}-tool`"
          :value="item.value"
          :checked="tool === item.value"
          :aria-label="item.label"
          :data-testid="`region-tool-${item.value}`"
          @change="emit('update:tool', item.value)"
        />
        <span class="region-tool__face" aria-hidden="true">
          <svg class="icon region-tool__icon" viewBox="0 0 24 24" focusable="false">
            <path v-if="item.value === 'border'" d="M4 18.5h7.5v-13H20" class="icon__heavy" />
            <template v-else-if="item.kind === 'paint'">
              <rect
                x="3.5"
                y="3.5"
                width="17"
                height="17"
                rx="4"
                class="region-swatch"
                :class="`region-swatch--${item.value}`"
              />
              <text class="paint-initial" x="12" y="12">{{ item.short.charAt(0) }}</text>
            </template>
            <g v-else-if="item.value === 'erase-paint'">
              <rect x="3.5" y="3.5" width="13" height="13" rx="3" stroke-dasharray="3 2.5" />
              <path d="m15 15 5.5 5.5m0-5.5L15 20.5" />
            </g>
            <g v-else>
              <path d="M3.5 15.5h6v-12h8" stroke-dasharray="3 2.5" />
              <path d="m15 15 5.5 5.5m0-5.5L15 20.5" />
            </g>
          </svg>
          <span class="region-tool__label">{{ item.short }}</span>
        </span>
      </label>
    </div>
    <div class="region-toolbar__history">
      <button
        type="button"
        class="icon-button"
        data-testid="region-undo"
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
        data-testid="region-redo"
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
