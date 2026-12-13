<script setup lang="ts">
import { computed, nextTick, onMounted, ref, useId } from "vue";
import type { Tile, TileInk, TileKind, TileRuns } from "../engine";
import { copyTileRuns } from "../model/puzzle";
import AppIcon from "./AppIcon.vue";
import {
  BACKGROUND,
  describeTile,
  isHexColor,
  lookalikeTiles,
  MAX_INKS,
  MAX_TILES,
  nextInkId,
  nextTileId,
  TILE_KINDS,
  tileInks,
  tileUses,
  tileUseText,
} from "./tileClues";
import TileSwatch from "./TileSwatch.vue";
import "./tile-editor.css";

const props = defineProps<{
  runs: TileRuns;
  /** The player's marks, so removing a tile that only marks use can say they will be cleared. */
  marks: ReadonlyMap<number, string>;
}>();
const emit = defineEmits<{ save: [runs: TileRuns]; cancel: [] }>();

const id = useId();
const dialog = ref<HTMLDialogElement | null>(null);
const body = ref<HTMLElement | null>(null);

// The draft is edited freely and saved as one step. Tile values, clues and fixed cells refer to tile
// and ink IDs, which never change here, so a new look or reordered palette keeps every value.
const draft = ref<TileRuns>(copyTileRuns(props.runs));
const uses = tileUses(props.runs);
const marked = new Set(props.marks.values());

const inkUsers = computed(() => {
  const users = new Map<number, string[]>();
  for (const tile of draft.value.tiles) {
    for (const ink of new Set(tileInks(tile))) users.set(ink, [...(users.get(ink) ?? []), tile.id]);
  }
  return users;
});

function inkUseText(ink: TileInk): string | null {
  const users = inkUsers.value.get(ink.id);
  if (users === undefined) return null;
  return `Used by ${users.length === 1 ? "tile" : "tiles"} ${users.join(", ")}`;
}

const removedMarked = computed(() => {
  const kept = new Set(draft.value.tiles.map((tile) => tile.id));
  return [...marked].filter((value) => value !== BACKGROUND && !kept.has(value)).sort();
});

const problems = computed(() => {
  const list: string[] = [];
  if (!isHexColor(draft.value.background)) list.push("The background needs a color.");
  for (const ink of draft.value.inks) if (!isHexColor(ink.color)) list.push(`Ink ${ink.id} needs a color.`);
  for (const tile of draft.value.tiles) {
    if (tile.kind !== "solid" && tile.top === tile.bottom) list.push(`Tile ${tile.id} needs two different inks.`);
  }
  return list;
});
const refused = ref(false);

const lookalikes = computed(() => lookalikeTiles(draft.value));
const inkOptions = computed(() => draft.value.inks.map((ink) => ({ value: ink.id, label: `Ink ${ink.id}` })));

/** The `<input type="color">` value, which only takes lowercase. The file keeps the author's case. */
const pickerValue = (color: string): string => (isHexColor(color) ? color.toLowerCase() : "#000000");

function setBackground(event: Event): void {
  draft.value = { ...draft.value, background: (event.target as HTMLInputElement).value };
  refused.value = false;
}

function setInkColor(inkId: number, event: Event): void {
  const color = (event.target as HTMLInputElement).value;
  draft.value = { ...draft.value, inks: draft.value.inks.map((ink) => (ink.id === inkId ? { ...ink, color } : ink)) };
  refused.value = false;
}

async function focusLast(selector: string): Promise<void> {
  await nextTick();
  const items = body.value?.querySelectorAll<HTMLElement>(selector);
  items?.[items.length - 1]?.focus();
}

function addInk(): void {
  const inkId = nextInkId(draft.value.inks);
  if (inkId === null) return;
  // A new ink starts with a color the palette does not use yet, where possible.
  const used = new Set(draft.value.inks.map((ink) => ink.color.toLowerCase()));
  const color = ["#d0453a", "#3c9a5f", "#8a5cc2", "#e0d24a", "#e07ab0", "#4ab3c9", "#7d6a55", "#9aa3ad"].find(
    (candidate) => !used.has(candidate),
  ) ?? "#808080";
  draft.value = { ...draft.value, inks: [...draft.value.inks, { id: inkId, color }] };
  void focusLast("[data-ink-color]");
}

function removeInk(inkId: number): void {
  if (inkUsers.value.has(inkId) || draft.value.inks.length <= 1) return;
  draft.value = { ...draft.value, inks: draft.value.inks.filter((ink) => ink.id !== inkId) };
  void nextTick(() => body.value?.querySelector<HTMLElement>("[data-add-ink]")?.focus());
}

function addTile(): void {
  const tileId = nextTileId(draft.value.tiles);
  const first = draft.value.inks[0];
  if (tileId === null || first === undefined) return;
  // Start from the next ink in turn, so successive new tiles are told apart at a glance.
  const ink = draft.value.inks[draft.value.tiles.length % draft.value.inks.length] ?? first;
  draft.value = { ...draft.value, tiles: [...draft.value.tiles, { id: tileId, kind: "solid", ink: ink.id }] };
  void focusLast("[data-tile-kind]");
}

function removeTile(tileId: string): void {
  if (tileUseText(uses.get(tileId)) !== null || draft.value.tiles.length <= 1) return;
  draft.value = { ...draft.value, tiles: draft.value.tiles.filter((tile) => tile.id !== tileId) };
  void nextTick(() => body.value?.querySelector<HTMLElement>("[data-add-tile]")?.focus());
}

function replaceTile(tileId: string, next: Tile): void {
  draft.value = { ...draft.value, tiles: draft.value.tiles.map((tile) => (tile.id === tileId ? next : tile)) };
  refused.value = false;
}

/** Changing the kind keeps the inks: a solid's ink becomes the top half, and a split keeps its top. */
function setKind(tile: Tile, kind: TileKind): void {
  if (kind === tile.kind) return;
  if (kind === "solid") {
    replaceTile(tile.id, { id: tile.id, kind, ink: tile.kind === "solid" ? tile.ink : tile.top });
    return;
  }
  const top = tile.kind === "solid" ? tile.ink : tile.top;
  const bottom =
    tile.kind === "solid"
      ? (draft.value.inks.find((ink) => ink.id !== top)?.id ?? top)
      : tile.bottom;
  replaceTile(tile.id, { id: tile.id, kind, top, bottom });
}

function setInk(tile: Tile, part: "ink" | "top" | "bottom", event: Event): void {
  const value = Number((event.target as HTMLSelectElement).value);
  replaceTile(tile.id, { ...tile, [part]: value } as Tile);
}

/** Swaps the two halves of a split tile, keeping its ID and every value that uses it. */
function swapInks(tile: Tile): void {
  if (tile.kind === "solid") return;
  replaceTile(tile.id, { ...tile, top: tile.bottom, bottom: tile.top });
}

let answered = false;
function finish(then: () => void): void {
  if (answered) return;
  answered = true;
  dialog.value?.close();
  then();
}

function save(): void {
  if (problems.value.length > 0) {
    refused.value = true;
    return;
  }
  finish(() => emit("save", draft.value));
}

function cancel(): void {
  finish(() => emit("cancel"));
}

onMounted(() => dialog.value?.showModal());
</script>

<template>
  <dialog
    ref="dialog"
    class="confirm tile-dialog tile-palette"
    :aria-labelledby="`${id}-title`"
    :aria-describedby="`${id}-help`"
    data-testid="tile-palette"
    @cancel.prevent="cancel"
    @close="cancel"
  >
    <h2 :id="`${id}-title`" class="confirm__title tile-dialog__title"><AppIcon name="ink" /> Tile palette</h2>
    <p :id="`${id}-help`" class="hint tile-dialog__help">
      Cells hold one tile or background. A tile is solid or split along a diagonal, with an ink on each half. Letters
      and ink numbers stay with their tiles, so changing a color or a split keeps every clue and answer.
    </p>
    <form ref="body" class="tile-palette__form" novalidate @submit.prevent="save">
      <fieldset class="tile-palette__group">
        <legend class="tile-palette__legend">Background</legend>
        <div class="tile-palette__row">
          <TileSwatch class="tile-palette__swatch" :runs="draft" :value="BACKGROUND" />
          <label class="tile-color">
            <span class="tile-color__name">Background color</span>
            <input
              type="color"
              class="tile-color__input"
              :value="pickerValue(draft.background)"
              data-testid="palette-background"
              @input="setBackground"
            />
          </label>
          <span class="tile-palette__note">Shown wherever a cell is background; it may be dark in either theme.</span>
        </div>
      </fieldset>

      <fieldset class="tile-palette__group">
        <legend class="tile-palette__legend">Inks <span>{{ draft.inks.length }} of {{ MAX_INKS }}</span></legend>
        <ul class="tile-palette__list">
          <li v-for="ink in draft.inks" :key="ink.id" class="tile-palette__row" :data-testid="`palette-ink-${ink.id}`">
            <label class="tile-color">
              <span class="tile-color__name">Ink {{ ink.id }}</span>
              <input
                type="color"
                class="tile-color__input"
                :value="pickerValue(ink.color)"
                data-ink-color
                :data-testid="`palette-ink-${ink.id}-color`"
                @input="setInkColor(ink.id, $event)"
              />
            </label>
            <span class="tile-palette__note">{{ inkUseText(ink) ?? "Not used by any tile" }}</span>
            <button
              type="button"
              class="icon-button icon-button--small"
              :aria-label="`Remove ink ${ink.id}`"
              :aria-disabled="inkUsers.has(ink.id) || draft.inks.length <= 1"
              :title="inkUsers.has(ink.id) ? `${inkUseText(ink)}. Change those tiles first.` : `Remove ink ${ink.id}`"
              :data-testid="`remove-ink-${ink.id}`"
              @click="removeInk(ink.id)"
            >
              <AppIcon name="erase" />
            </button>
          </li>
        </ul>
        <button
          type="button"
          class="button button--quiet"
          data-add-ink
          data-testid="add-ink"
          :disabled="draft.inks.length >= MAX_INKS"
          @click="addInk"
        >
          <AppIcon name="ink" /> Add ink
        </button>
      </fieldset>

      <fieldset class="tile-palette__group">
        <legend class="tile-palette__legend">Tiles <span>{{ draft.tiles.length }} of {{ MAX_TILES }}</span></legend>
        <ul class="tile-palette__list">
          <li
            v-for="tile in draft.tiles"
            :key="tile.id"
            class="tile-def"
            role="group"
            :aria-label="`Tile ${tile.id}, ${describeTile(tile)}`"
            :data-testid="`palette-tile-${tile.id}`"
          >
            <span class="tile-def__id">
              <TileSwatch class="tile-def__swatch" :runs="draft" :value="tile.id" />
              <strong>{{ tile.id }}</strong>
            </span>
            <div class="segmented tile-def__kinds" role="group" :aria-label="`Tile ${tile.id} kind`">
              <button
                v-for="kind in TILE_KINDS"
                :key="kind.value"
                type="button"
                :aria-pressed="tile.kind === kind.value"
                :disabled="kind.value !== 'solid' && draft.inks.length < 2"
                :title="kind.value !== 'solid' && draft.inks.length < 2 ? 'Add a second ink to split tiles' : kind.label"
                data-tile-kind
                :data-testid="`tile-${tile.id}-kind-${kind.value}`"
                @click="setKind(tile, kind.value)"
              >
                {{ kind.label }}
              </button>
            </div>
            <div class="tile-def__inks">
              <label v-if="tile.kind === 'solid'" class="tile-select">
                <span>Ink</span>
                <select :value="tile.ink" :data-testid="`tile-${tile.id}-ink`" @change="setInk(tile, 'ink', $event)">
                  <option v-for="option in inkOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
                </select>
              </label>
              <template v-else>
                <label class="tile-select">
                  <span>{{ tile.kind === "rising" ? "Upper left" : "Upper right" }}</span>
                  <select :value="tile.top" :data-testid="`tile-${tile.id}-top`" @change="setInk(tile, 'top', $event)">
                    <option v-for="option in inkOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
                  </select>
                </label>
                <button
                  type="button"
                  class="icon-button icon-button--small tile-def__swap"
                  :aria-label="`Swap the inks of tile ${tile.id}`"
                  title="Swap the two inks"
                  :data-testid="`tile-${tile.id}-swap`"
                  @click="swapInks(tile)"
                >
                  <AppIcon name="redo" />
                </button>
                <label class="tile-select">
                  <span>{{ tile.kind === "rising" ? "Lower right" : "Lower left" }}</span>
                  <select :value="tile.bottom" :data-testid="`tile-${tile.id}-bottom`" @change="setInk(tile, 'bottom', $event)">
                    <option v-for="option in inkOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
                  </select>
                </label>
              </template>
            </div>
            <span class="tile-def__use">
              <template v-if="tile.kind !== 'solid' && tile.top === tile.bottom">
                <AppIcon name="alert" /> Choose two different inks.
              </template>
              <template v-else>{{ tileUseText(uses.get(tile.id)) ?? "Not used in clues" }}</template>
            </span>
            <button
              type="button"
              class="icon-button icon-button--small tile-def__remove"
              :aria-label="`Remove tile ${tile.id}`"
              :aria-disabled="tileUseText(uses.get(tile.id)) !== null || draft.tiles.length <= 1"
              :title="
                tileUseText(uses.get(tile.id)) !== null
                  ? `${tileUseText(uses.get(tile.id))}. Remove it from those first.`
                  : `Remove tile ${tile.id}`
              "
              :data-testid="`remove-tile-${tile.id}`"
              @click="removeTile(tile.id)"
            >
              <AppIcon name="erase" />
            </button>
          </li>
        </ul>
        <button
          type="button"
          class="button button--quiet"
          data-add-tile
          data-testid="add-tile"
          :disabled="draft.tiles.length >= MAX_TILES"
          @click="addTile"
        >
          <AppIcon name="spark" /> Add tile
        </button>
      </fieldset>

      <p v-for="group in lookalikes" :key="group.join()" class="hint" data-testid="palette-lookalike">
        <AppIcon name="info" /> Tiles {{ group.slice(0, -1).join(", ") }} and {{ group.at(-1) }} look the same. Players
        tell them apart by letter.
      </p>
      <p v-if="removedMarked.length > 0" class="hint hint--warn" data-testid="palette-marks-warning">
        <AppIcon name="alert" /> Play marks using {{ removedMarked.length === 1 ? "tile" : "tiles" }}
        {{ removedMarked.join(", ") }} will be cleared. Undo brings them back.
      </p>
      <p v-if="refused && problems.length > 0" class="verdict verdict--bad tile-dialog__status" role="alert">
        <AppIcon name="alert" />
        <span>{{ problems.join(" ") }}</span>
      </p>
      <div class="confirm__actions">
        <button type="button" class="button button--quiet" @click="cancel">Cancel</button>
        <button type="submit" class="button button--primary" data-testid="save-palette" :aria-disabled="problems.length > 0">
          <AppIcon name="check" /> Save palette
        </button>
      </div>
    </form>
  </dialog>
</template>
