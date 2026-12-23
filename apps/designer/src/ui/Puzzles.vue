<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, shallowRef } from "vue";
import type { Design } from "../document/design";
import { DesignDocument } from "../document/document";
import { readDesign, VersionError } from "../document/readFile";
import type { Game } from "../play/game";
import { puzzleKey } from "../play/progress";
import { needsReading, propose } from "../play/proposal";
import { openFile } from "./files";
import Icon from "./Icon.vue";
import type { Entry } from "./keptDesigns";
import { claimGame, openGame, puzzles } from "./keptGame";
import Player from "./Player.vue";
import ModeSwitch from "./ModeSwitch.vue";
import { whenWords } from "./words";

const game = shallowRef<Game>();
const choosing = ref(false);
const entries = shallowRef<Entry[]>();
const choose = ref<HTMLButtonElement>();
const opening = ref(false);
const trouble = ref("");
const unlisted = ref(false);
let now = Date.now();
let held: { key: string; release: () => void } | undefined;
onBeforeUnmount(() => held?.release());

async function list() {
  entries.value = undefined;
  now = Date.now();
  try {
    entries.value = await puzzles.list();
  } catch {
    trouble.value = "This browser could not list your puzzles. You can still open a file.";
  }
}

async function play(read: () => Promise<Design | null>) {
  if (opening.value) return;
  opening.value = true;
  trouble.value = "";
  let pending: (() => void) | null | undefined;
  try {
    const file = await read();
    if (!file) return;
    const design = new DesignDocument(file);
    const tools = propose(design);
    if (needsReading(tools)) tools.ready = false;
    const key = puzzleKey(design, tools);
    // Keep the current game if Open is cancelled, the file is bad or the other game is busy.
    if (held?.key !== key) pending = await claimGame(key).catch(() => undefined);
    if (pending === null) {
      trouble.value = "This puzzle is open in another tab. Close that tab or open a different puzzle there, then try again here.";
      return;
    }
    const opened = openGame(design, tools, key, held?.key === key || !!pending);
    // It shows only once it is stored, so that a reload finds it from the start.
    unlisted.value = await puzzles.keepPuzzle(key, file).then(() => false, () => true);
    // Reload this game, but keep the address free of anything specific to this puzzle or browser.
    history.replaceState({ puzzle: key }, "");
    if (held?.key !== key) {
      held?.release();
      held = pending && { key, release: pending };
      pending = undefined;
    }
    game.value = opened;
    choosing.value = false;
  } catch (error) {
    // Other file errors can quote the answer.
    if (error instanceof VersionError) {
      trouble.value = error.newer
        ? "This puzzle needs a newer version of Logic Grids. Reload the page or update Logic Grids, then try again."
        : "An earlier prototype made this puzzle. This version of Logic Grids cannot open it.";
    } else trouble.value = "Could not open this puzzle. Choose a Logic Grids file (.json).";
  } finally {
    pending?.();
    opening.value = false;
  }
}

const resume = (id: string) => play(async () => (await puzzles.open(id)).design);
function fromFile() {
  void play(async () => {
    const file = await openFile();
    return file && readDesign(file.text);
  });
}

function choosePuzzle() {
  choosing.value = true;
  trouble.value = "";
  void list();
  void nextTick(() => choose.value?.focus());
}

onMounted(async () => {
  const id = history.state?.puzzle;
  if (typeof id === "string") await resume(id);
  if (!game.value) await list();
});
</script>

<template>
  <Player v-if="game && !choosing" :game="game" :unlisted="unlisted" @open="choosePuzzle" />
  <div v-else class="puzzles" @keydown.esc="!opening && (choosing = false)">
    <header class="top">
      <ModeSwitch />
    </header>
    <main>
      <section>
        <header>
          <h1>Open a puzzle</h1>
          <button ref="choose" type="button" class="main" :disabled="opening" @click="fromFile"><Icon name="open" />Choose a file…</button>
        </header>
        <button v-if="game" type="button" class="back" :disabled="opening" @click="choosing = false">Back to {{ game.sheet.title || "the puzzle" }}</button>
        <p v-if="trouble" role="alert">{{ trouble }}</p>
        <h2 class="eyebrow">Continue in this browser</h2>
        <p v-if="entries && !entries.length">Puzzles you open to play will appear here.</p>
        <ul v-else>
          <li v-for="entry of entries" :key="entry.id">
            <button type="button" :disabled="opening" @click="resume(entry.id)">
              <Icon name="play" /><strong>{{ entry.title || "Untitled puzzle" }}</strong>
              <small>{{ whenWords(entry.changed, now) }}</small>
            </button>
          </li>
        </ul>
      </section>
    </main>
  </div>
</template>

<style scoped>
.puzzles { display: flex; flex-direction: column; min-height: 100dvh; }
.top { min-height: 2.75rem; }
main { flex: 1; display: grid; place-items: center; padding: 2rem 1rem; }
section { width: min(100%, 40rem); background: var(--panel); border: 1px solid var(--edge); border-radius: 0.75rem; padding: 1.25rem; }
section header { display: flex; align-items: center; justify-content: space-between; gap: 1rem; flex-wrap: wrap; }
h1 { margin: 0; font-size: 1.375rem; }
section button { min-height: 2.5rem; padding: 0.5rem 0.875rem; font-size: 0.9375rem; }
.back { margin-top: 0.75rem; border-color: var(--edge); overflow-wrap: anywhere; }
h2 { margin: 1.75rem 0 0.5rem; }
p { color: var(--quiet); font-size: 0.875rem; }
p[role="alert"] { margin-top: 1rem; color: var(--start); }
ul { list-style: none; }
li { border-top: 1px solid var(--edge); }
li button { width: 100%; gap: 0.75rem; justify-content: start; padding: 0.875rem 0.25rem; text-align: left; }
li .icon { color: #9dc8ff; }
strong { overflow-wrap: anywhere; }
small { flex: none; margin-left: auto; color: var(--quiet); }
</style>
