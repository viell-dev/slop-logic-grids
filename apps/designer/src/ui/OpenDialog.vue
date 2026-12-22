<script setup lang="ts">
import { onBeforeUnmount, onMounted, reactive, ref } from "vue";
import { DesignDocument } from "../document/document";
import { wrongVersion } from "../document/readFile";
import { imageOf } from "../sheet/picture";
import Icon from "./Icon.vue";
import type { DesignStore, Entry } from "./keptDesigns";
import { openedElsewhere } from "./openTabs";
import { discardTrials } from "./trials";
import { whenWords } from "./words";

/** The designs that this browser keeps, to open or to delete, and the way to a file. `here` is the one that is open. */
const props = defineProps<{ store: DesignStore; here: string | null }>();
const emit = defineEmits<{ open: [id: string]; file: []; close: [] }>();
const dialog = ref<HTMLDialogElement>();

/**
 * `wrong` says why one cannot be opened. `gone` is one that is being deleted or is deleted, and then `back` brings it
 * back, as long as the list shows.
 */
interface Row extends Entry { picture?: string; wrong?: string; gone?: boolean; back?: () => Promise<void>; elsewhere: boolean }
const rows = ref<Row[] | null>(null);
const trouble = ref("");
const now = Date.now();
let closed = false;

const nameOf = ({ title }: Entry) => (title ? `“${title}”` : "Untitled puzzle");
const reasonOf = (error: unknown) => (error instanceof Error ? error.message : "The browser gives no reason.");

onMounted(async () => {
  dialog.value?.showModal();
  try {
    const [entries, elsewhere] = await Promise.all([props.store.list(), openedElsewhere(props.here)]);
    rows.value = entries.map((entry) => {
      const wrong = wrongVersion(entry.version);
      return reactive({ ...entry, elsewhere: elsewhere.has(entry.id), ...(wrong && { wrong: wrong.message }) });
    });
    await picture(rows.value);
  } catch (error) {
    trouble.value = `This browser does not give its designs. ${reasonOf(error)}`;
  }
});
/** Draws the pictures one after another, so that the list can be used meanwhile. */
async function picture(all: readonly Row[]): Promise<void> {
  for (const row of all) {
    await new Promise(requestAnimationFrame);
    if (closed) return;
    if (row.wrong || row.gone || row.picture) continue;
    try {
      const { design } = await props.store.open(row.id);
      const image = imageOf(new DesignDocument(design), ["start", "end"]);
      if (!closed) row.picture = URL.createObjectURL(image);
    } catch (error) {
      // One that was deleted meanwhile has nothing wrong with it.
      if (!row.gone) row.wrong = reasonOf(error);
    }
  }
}
onBeforeUnmount(() => {
  closed = true;
  for (const { picture: url } of rows.value ?? []) if (url) URL.revokeObjectURL(url);
});

async function remove(row: Row): Promise<void> {
  if (row.gone) return;
  row.gone = true;
  try {
    const restore = await props.store.remove(row.id);
    const restoreTrial = discardTrials(row.id);
    row.back = async () => {
      await restore();
      try { restoreTrial(); }
      catch { trouble.value = "The design is back, but this browser could not restore its game."; }
    };
  } catch (error) {
    row.gone = false;
    trouble.value = `That design was not deleted. ${reasonOf(error)}`;
  }
}
async function bringBack(row: Row): Promise<void> {
  try {
    await row.back?.();
    delete row.back;
    row.gone = false;
  } catch (error) {
    trouble.value = `That design was not brought back. ${reasonOf(error)}`;
  }
  await picture([row]);
}

/** The browser tells a little late that a dialog has closed, and until then the keys would count for nothing. */
function leave(): void {
  dialog.value?.close();
  emit("close");
}
function open(id: string): void {
  leave();
  emit("open", id);
}
function openFile(): void {
  leave();
  emit("file");
}
/** The keys that opened the list go on to the files. The window must not hear them, or it would open the list again. */
function onKeydown(event: KeyboardEvent): void {
  if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "o") return;
  event.preventDefault();
  event.stopPropagation();
  openFile();
}
</script>

<template>
  <dialog ref="dialog" class="designs" aria-labelledby="open-title" @cancel.prevent="leave" @close="$emit('close')" @keydown="onKeydown">
    <h2 id="open-title">Open</h2>
    <button type="button" class="main file" title="Ctrl+O again" autofocus @click="openFile"><Icon name="open" />Choose a file…</button>
    <h3 class="eyebrow">Kept in this browser</h3>
    <p v-if="trouble" role="alert">{{ trouble }}</p>
    <p v-else-if="rows && !rows.length" class="note">Nothing yet. A design is kept here from the first change on.</p>
    <ul v-if="rows?.length">
      <li v-for="row in rows" :key="row.id" :class="{ opened: row.id === here, wrong: row.wrong }">
        <template v-if="row.back">
          <span class="gone">{{ nameOf(row) }} is deleted</span>
          <button type="button" class="quiet" @click="bringBack(row)"><Icon name="undo" />Undo</button>
        </template>
        <template v-else>
          <button type="button" class="design" :disabled="row.wrong !== undefined" @click="open(row.id)">
            <img v-if="row.picture" :src="row.picture" alt="" /><span v-else class="blank" />
            <span class="about">
              <b>{{ row.title || "Untitled puzzle" }}</b>
              <small v-if="row.wrong" class="reason">{{ row.wrong }}</small>
              <small v-else>{{ whenWords(row.changed, now) }}<template v-if="row.copy"> · a copy</template><template v-if="row.id === here"> · open here</template><template v-else-if="row.elsewhere"> · open in another tab</template></small>
            </span>
          </button>
          <button v-if="row.id !== here" type="button" class="only-icon" :aria-label="`Delete ${nameOf(row)}`" title="Delete" @click="remove(row)"><Icon name="delete" /></button>
        </template>
      </li>
    </ul>
    <footer><button type="button" class="quiet" @click="leave">Cancel</button></footer>
  </dialog>
</template>
