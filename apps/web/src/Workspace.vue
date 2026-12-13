<script setup lang="ts">
import { nextTick, ref, shallowRef } from "vue";
import App from "./App.vue";
import DigitApp from "./DigitApp.vue";
import { isDigitPuzzle, type PuzzleDocument } from "./engine";

type Family = "grid" | "digits";
const ACTIVE_KEY = "logic-grids.active";
function lastFamily(): Family {
  try {
    return localStorage.getItem(ACTIVE_KEY) === "digits" ? "digits" : "grid";
  } catch {
    return "grid";
  }
}

const active = ref<Family>(lastFamily());
const grid = shallowRef<InstanceType<typeof App> | null>(null);
const digits = shallowRef<InstanceType<typeof DigitApp> | null>(null);

// The two editors own separate drafts. Keep their in-memory undo histories when switching.
async function activate(next: Family): Promise<void> {
  if (active.value === next) return;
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
</template>
