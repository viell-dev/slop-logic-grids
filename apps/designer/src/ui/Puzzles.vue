<script setup lang="ts">
import { nextTick, onMounted, ref, shallowRef } from "vue";
import type { Design } from "../document/design";
import { DesignDocument } from "../document/document";
import { readDesign } from "../document/readFile";
import type { Game } from "../play/game";
import { needsReading, propose } from "../play/proposal";
import { openFile } from "./files";
import Icon from "./Icon.vue";
import type { Entry } from "./keptDesigns";
import { openGame, puzzles } from "./keptGame";
import Player from "./Player.vue";
import Welcome from "./Welcome.vue";
import { whenWords } from "./words";

const game = shallowRef<Game>();
const entries = shallowRef<Entry[]>();
const choose = ref<HTMLButtonElement>();
const opening = ref(false);
const trouble = ref("");
const unlisted = ref(false);
let now = Date.now();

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
  try {
    const file = await read();
    if (!file) return;
    const design = new DesignDocument(file);
    const tools = propose(design);
    if (needsReading(tools)) tools.ready = false;
    const opened = openGame(design, tools);
    // Reload this game, but keep the address free of anything specific to this puzzle or browser.
    history.replaceState({ puzzle: opened.key }, "");
    unlisted.value = false;
    game.value = opened.game;
    if (!await opened.kept && game.value === opened.game) unlisted.value = true;
  } catch {
    // Detailed file errors can quote the answer.
    trouble.value = "Could not open this puzzle. Choose a Logic Grids file (.json).";
  } finally {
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

function close() {
  history.replaceState(null, "");
  game.value = undefined;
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
  <Player v-if="game" :game="game" :unlisted="unlisted" @close="close" />
  <Welcome v-else>
    <section>
      <header>
        <h2>Play</h2>
        <button ref="choose" type="button" class="main" :disabled="opening" @click="fromFile"><Icon name="open" />Choose a file…</button>
      </header>
      <p v-if="trouble" role="alert">{{ trouble }}</p>
      <h3 class="eyebrow">Continue in this browser</h3>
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
  </Welcome>
</template>

<style scoped>
section { background: var(--panel); border: 1px solid var(--edge); border-radius: 0.75rem; padding: 1.25rem; }
header { display: flex; align-items: center; justify-content: space-between; gap: 1rem; flex-wrap: wrap; }
h2 { color: #9dc8ff; font-size: 1.375rem; }
button { min-height: 2.5rem; padding: 0.5rem 0.875rem; font-size: 0.9375rem; }
h3 { margin: 1.75rem 0 0.5rem; }
p { color: var(--quiet); font-size: 0.875rem; }
p[role="alert"] { margin-top: 1rem; color: var(--start); }
ul { list-style: none; }
li { border-top: 1px solid var(--edge); }
li button { width: 100%; gap: 0.75rem; justify-content: start; padding: 0.875rem 0.25rem; text-align: left; }
li .icon { color: #9dc8ff; }
strong { overflow-wrap: anywhere; }
small { flex: none; margin-left: auto; color: var(--quiet); }
</style>
