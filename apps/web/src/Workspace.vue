<script setup lang="ts">
import { nextTick, provide, reactive, ref, shallowRef, watch } from "vue";
import App from "./App.vue";
import DigitApp from "./DigitApp.vue";
import { isDigitPuzzle, type DigitPuzzle, type PuzzleDocument } from "./engine";
import StarterDialog from "./components/StarterDialog.vue";
import { workspaceKey, type DraftSlot } from "./composables/useWorkspace";
import { DIGIT_DRAFT_KEY } from "./digits/storage";
import { DRAFT_KEY } from "./model/storage";
import type { Layout } from "./model/starters";

const ACTIVE_KEY = "logic-grids.active";
const LAYOUT_KEY = "logic-grids.layout";

function lastLayout(fallback: Layout): Layout {
  try {
    const saved = localStorage.getItem(LAYOUT_KEY);
    if (saved === "board" || saved === "digits" || saved === "runs") return saved;
  } catch {
    // Layouts are usable without storage.
  }
  return fallback;
}

// Read only the title of the inactive draft. Its editor owns validation and recovery on activation.
function savedTitle(key: string, initial: string): string {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return initial;
    const title: unknown = JSON.parse(raw)?.puzzle?.title;
    if (typeof title === "string") return title.trim() || "Untitled puzzle";
  } catch {
    // Storage denied or a draft the editor will recover.
  }
  return "Previous draft";
}

function lastDraftSlot(): DraftSlot {
  try {
    return localStorage.getItem(ACTIVE_KEY) === "digits" ? "digits" : "grid";
  } catch {
    return "grid";
  }
}

const active = ref<DraftSlot>(lastDraftSlot());
const grid = shallowRef<InstanceType<typeof App> | null>(null);
const digits = shallowRef<InstanceType<typeof DigitApp> | null>(null);

const layout = ref(lastLayout(active.value === "digits" ? "digits" : "board"));
watch(layout, (value) => {
  try {
    localStorage.setItem(LAYOUT_KEY, value);
  } catch {
    // Keep using it for this session.
  }
});

const titles = reactive({
  grid: savedTitle(DRAFT_KEY, "Groups of three"),
  digits: savedTitle(DIGIT_DRAFT_KEY, "Morning squares"),
});
const picker = shallowRef<{ copy: DigitPuzzle | null } | null>(null);
// A later file, a template (including a copy), or a draft switch supersedes a slow file read.
const fileSelection = ref(0);
provide(workspaceKey, {
  layout,
  fileSelection,
  titles,
  chooseStarter(source) {
    fileSelection.value++;
    picker.value = { copy: source ?? null };
  },
});

// A layout change never switches drafts. Keep both drafts' undo histories while they are open.
async function activate(next: DraftSlot): Promise<void> {
  if (active.value === next) return;
  fileSelection.value++;
  active.value = next;
  try {
    localStorage.setItem(ACTIVE_KEY, next);
  } catch {
    // Each editor reports its own save failures and remains usable without storage.
  }
  await nextTick();
  document.querySelector<HTMLElement>(".mode-switch [aria-pressed=true]")?.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

async function start(puzzle: PuzzleDocument, order: Layout): Promise<void> {
  picker.value = null;
  layout.value = order;
  if (isDigitPuzzle(puzzle)) {
    await activate("digits");
    digits.value?.startPuzzle(puzzle);
  } else {
    await activate("grid");
    grid.value?.startPuzzle(puzzle);
  }
  await nextTick();
  window.scrollTo(0, 0);
}

async function openFile(puzzle: PuzzleDocument): Promise<void> {
  if (isDigitPuzzle(puzzle)) {
    await activate("digits");
    digits.value?.openPuzzle(puzzle);
  } else {
    await activate("grid");
    grid.value?.openPuzzle(puzzle);
  }
}
</script>

<template>
  <KeepAlive>
    <App v-if="active === 'grid'" ref="grid" @switch="activate('digits')" @open="openFile" />
    <DigitApp v-else ref="digits" @switch="activate('grid')" @open="openFile" />
  </KeepAlive>
  <StarterDialog v-if="picker" :copy="picker.copy" @start="start" @cancel="picker = null" />
</template>
