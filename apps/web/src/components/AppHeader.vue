<script setup lang="ts">
import { computed, ref, watch } from "vue";
import type { PuzzleDocument } from "../engine";
import { readPuzzleFile } from "../model/files";
import type { Mode, SaveResult } from "../model/storage";
import AppIcon from "./AppIcon.vue";
import { useWorkspace } from "../composables/useWorkspace";

const props = defineProps<{ family: "grid" | "digits"; title: string; mode: Mode; saveState: SaveResult }>();
const { chooseStarter, fileSelection, titles } = useWorkspace();
watch(() => props.title, (name) => { titles[props.family] = name.trim() || "Untitled puzzle"; }, { immediate: true });
const other = computed(() => titles[props.family === "grid" ? "digits" : "grid"]);
const emit = defineEmits<{
  mode: [value: Mode];
  switch: [];
  save: [];
  open: [puzzle: PuzzleDocument];
  openError: [message: string, name: string];
}>();

const fileInput = ref<HTMLInputElement | null>(null);

async function onFileChosen(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (file === undefined) return;
  const current = ++fileSelection.value;
  try {
    const opened = await readPuzzleFile(file);
    if (current === fileSelection.value) emit("open", opened);
  } catch (error) {
    if (current !== fileSelection.value) return;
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
      <button type="button" class="button" data-testid="new-puzzle" @click="chooseStarter()">
        <AppIcon name="blank" /> <span>New</span>
      </button>
      <button
        type="button"
        class="button button--quiet"
        :data-testid="family === 'grid' ? 'switch-to-digits' : 'switch-to-grid'"
        :title="`Open the other draft · ${other}`"
        :aria-label="`Other draft, ${other}`"
        @click="emit('switch')"
      >Other draft</button>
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

<style scoped>
@media (min-width: 961px) {
  .topbar {
    column-gap: 12px;
  }

  /* Let the save message use two lines beside the buttons before adding a header row. */
  .save-state {
    flex: 1 1 7rem;
    max-inline-size: max-content;
  }
}

@media (min-width: 961px) and (max-width: 1240px) {
  .file-actions .button {
    padding-inline: 10px;
  }

  .file-actions .icon {
    display: none;
  }
}

@media (max-width: 520px) {
  .file-actions {
    inline-size: 100%;
    gap: 4px;
    justify-content: space-between;
  }

  .file-actions .button {
    padding-inline: 5px;
    font-size: 0.875rem;
  }

  .file-actions .icon {
    display: none;
  }
}
</style>
