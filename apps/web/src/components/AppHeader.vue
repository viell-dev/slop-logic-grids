<script setup lang="ts">
import { onDeactivated, ref } from "vue";
import type { PuzzleDocument } from "../engine";
import { readPuzzleFile } from "../model/files";
import type { Mode, SaveResult } from "../model/storage";
import AppIcon from "./AppIcon.vue";

defineProps<{ family: "grid" | "digits"; mode: Mode; saveState: SaveResult }>();
const emit = defineEmits<{
  mode: [value: Mode];
  switch: [];
  save: [];
  open: [puzzle: PuzzleDocument];
  openError: [message: string, name: string];
}>();

const fileInput = ref<HTMLInputElement | null>(null);
// A later selection or a switch to the other draft supersedes a slow file read.
let selection = 0;
onDeactivated(() => {
  selection += 1;
});

async function onFileChosen(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (file === undefined) return;
  const current = ++selection;
  try {
    const opened = await readPuzzleFile(file);
    if (current === selection) emit("open", opened);
  } catch (error) {
    if (current !== selection) return;
    const detail = error instanceof Error ? error.message : String(error);
    emit("openError", `${detail} Your current puzzle is unchanged.`, file.name);
  }
}
</script>

<template>
  <header class="topbar">
    <div class="brand">
      <svg class="brand__mark" viewBox="0 0 32 32" aria-hidden="true">
        <rect x="2" y="2" width="28" height="28" rx="6" class="brand__tile" />
        <rect x="6" y="6" width="10" height="10" rx="1.5" class="brand__blue" />
        <rect x="16" y="16" width="10" height="10" rx="1.5" class="brand__blue" />
        <rect x="16" y="6" width="10" height="10" rx="1.5" class="brand__yellow" />
        <rect x="6" y="16" width="10" height="10" rx="1.5" class="brand__yellow" />
        <path d="M16 5v11h11" class="brand__line" />
      </svg>
      <span class="brand__name">Logic Grids</span>
      <span class="brand__tag">prototype</span>
    </div>

    <div class="mode-switch" role="group" aria-label="Mode">
      <button type="button" :aria-pressed="mode === 'design'" @click="emit('mode', 'design')">Design</button>
      <button type="button" :aria-pressed="mode === 'play'" @click="emit('mode', 'play')">Play</button>
    </div>

    <div class="file-actions">
      <button
        type="button"
        class="button"
        :data-testid="family === 'grid' ? 'switch-to-digits' : 'switch-to-grid'"
        :title="family === 'grid' ? 'Open the Sudoku draft' : 'Return to the color and region draft'"
        @click="emit('switch')"
      >
        <svg v-if="family === 'grid'" class="icon" viewBox="0 0 24 24" aria-hidden="true">
          <rect x="3" y="3" width="18" height="18" rx="2" />
          <path d="M9 3v18M15 3v18M3 9h18M3 15h18" />
        </svg>
        <AppIcon v-else name="mode-both" />
        <span>{{ family === "grid" ? "Sudoku" : "Other grids" }}</span>
      </button>
      <button type="button" class="button button--quiet" @click="fileInput?.click()">
        <AppIcon name="open-file" /> <span>Open file</span>
      </button>
      <button type="button" class="button button--quiet" data-testid="export" @click="emit('save')">
        <AppIcon name="save-file" /> <span>Save file</span>
      </button>
      <input
        ref="fileInput"
        class="visually-hidden"
        type="file"
        accept=".json,application/json"
        tabindex="-1"
        aria-hidden="true"
        data-testid="file-input"
        @change="onFileChosen"
      />
    </div>

    <p class="save-state" :class="{ 'is-failed': !saveState.ok }" data-testid="save-state">
      <AppIcon :name="saveState.ok ? 'check' : 'alert'" />
      {{ saveState.ok ? "Draft saved in this browser" : "Draft not saved" }}
    </p>
  </header>
</template>
