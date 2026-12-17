<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue";
import { DesignDocument } from "../document/document";
import { MOST_LINES, newDesign, type Size } from "../document/newDesign";
import { boundsOfCells } from "../geometry/outline";
import { gridShapes } from "../sheet/gridShapes";
import { UNIT } from "../sheet/units";
import { Shapes } from "./Shapes";

const emit = defineEmits<{ create: [size: Size]; close: [] }>();
const dialog = ref<HTMLDialogElement>();
const kind = ref<Size["kind"]>("square");
const size = reactive({ columns: 9, rows: 9, side: 4 });
const MOST_SIDE = MOST_LINES / 2;

const chosen = computed((): Size | null => {
  const whole = (value: unknown, most: number) => Number.isInteger(value) && (value as number) >= 1 && (value as number) <= most;
  if (kind.value === "triangle") return whole(size.side, MOST_SIDE) ? { kind: "triangle", side: size.side } : null;
  const { columns, rows } = size;
  return whole(columns, MOST_LINES) && whole(rows, MOST_LINES) ? { kind: "square", columns, rows } : null;
});

/** A picture of the grid, or of its upper left part when its cells would be too small to see. */
const picture = computed(() => {
  const wanted = chosen.value;
  if (!wanted) return null;
  const shown: Size = wanted.kind === "square"
    ? { kind: "square", columns: Math.min(24, wanted.columns), rows: Math.min(24, wanted.rows) }
    : { kind: "triangle", side: Math.min(12, wanted.side) };
  const field = new DesignDocument(newDesign(shown, { dots: true, lines: "solid", frame: "none" })).fields.list[0]!;
  const { left, top, right, bottom } = boundsOfCells(field.lattice, field.cells)!;
  return {
    shapes: [...gridShapes(field).printed.values()].flat(),
    box: [left - 0.2, top - 0.2, right - left + 0.4, bottom - top + 0.4].map((value) => value * UNIT).join(" "),
  };
});

function create() {
  if (!chosen.value) return;
  emit("create", chosen.value);
  leave();
}
/** The browser tells a little late that a dialog has closed, and until then the keys would count for nothing. */
function leave() {
  dialog.value?.close();
  emit("close");
}
onMounted(() => dialog.value?.showModal());
</script>

<template>
  <dialog ref="dialog" aria-labelledby="new-title" @close="$emit('close')">
    <form @submit.prevent="create">
      <h2 id="new-title">New design</h2>
      <fieldset class="segments">
        <legend>Cells</legend>
        <label><input v-model="kind" type="radio" name="kind" value="square" /><span>Squares</span></label>
        <label><input v-model="kind" type="radio" name="kind" value="triangle" /><span>Triangles</span></label>
      </fieldset>
      <div v-if="kind === 'square'" class="fields">
        <label>Columns<input v-model.number="size.columns" type="number" min="1" :max="MOST_LINES" required /></label>
        <label>Rows<input v-model.number="size.rows" type="number" min="1" :max="MOST_LINES" required /></label>
      </div>
      <div v-else class="fields">
        <label>Cells along a side<input v-model.number="size.side" type="number" min="1" :max="MOST_SIDE" required /></label>
      </div>
      <div class="picture">
        <svg v-if="picture" :viewBox="picture.box" aria-hidden="true"><Shapes :shapes="picture.shapes" /></svg>
      </div>
      <footer>
        <button type="button" class="quiet" @click="leave">Cancel</button>
        <button type="submit" class="main" :disabled="!chosen">Create</button>
      </footer>
    </form>
  </dialog>
</template>
