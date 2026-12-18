<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue";
import type { GridLook } from "../document/design";
import { DesignDocument } from "../document/document";
import { MOST_LINES, newDesign, type Size } from "../document/newDesign";
import type { Field } from "../geometry/fields";
import type { Point } from "../geometry/names";
import { boundsOfCells } from "../geometry/outline";
import { gridShapes } from "../sheet/gridShapes";
import { UNIT } from "../sheet/units";
import { CREAM } from "../tools/looks";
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

/**
 * The picture is a picker: dots of a larger grid, and the grid that a drag over them chooses. Squares count from the
 * upper left corner, triangles from the middle. Beyond the picture a drag goes on choosing at the same scale, and only
 * after it does the picture grow, or shrink, to fit.
 */
const LOOK: GridLook = { dots: false, lines: "solid", frame: "thin", paper: CREAM };
const HEIGHT = Math.sqrt(3) / 2;
const reach = ref<number | null>(null);
const fitted = computed(() => {
  const wanted = chosen.value;
  if (kind.value === "triangle") return Math.min(20, Math.max(4, wanted?.kind === "triangle" ? wanted.side + 1 : 0));
  return Math.min(30, Math.max(10, wanted?.kind === "square" ? Math.max(wanted.columns, wanted.rows) + 2 : 0));
});
/** The size of the picture's grid, in cells: columns and rows of squares, or the side of the triangles. */
const span = computed(() => reach.value ?? fitted.value);

const fieldOf = (shape: Size, look: GridLook) => new DesignDocument(newDesign(shape, look)).fields.list[0]!;
const middleOf = ({ lattice, cells }: Field): Point => {
  const { left, top, right, bottom } = boundsOfCells(lattice, cells)!;
  return [(left + right) / 2, (top + bottom) / 2];
};

const picture = computed(() => {
  const whole: Size = kind.value === "square" ? { kind: "square", columns: span.value, rows: span.value } : { kind: "triangle", side: span.value };
  const ghost = fieldOf(whole, { dots: true, lines: "none", frame: "none" });
  const { left, top, right, bottom } = boundsOfCells(ghost.lattice, ghost.cells)!;
  const wanted = chosen.value;
  // As much of the chosen grid as the picture has room for.
  const shown: Size | null = !wanted ? null : wanted.kind === "square"
    ? { kind: "square", columns: Math.min(span.value, wanted.columns), rows: Math.min(span.value, wanted.rows) }
    : { kind: "triangle", side: Math.min(span.value, wanted.side) };
  const own = shown && fieldOf(shown, LOOK);
  const [middle, ownMiddle] = [middleOf(ghost), own && shown?.kind === "triangle" ? middleOf(own) : null];
  const shift: Point = ownMiddle ? [middle[0] - ownMiddle[0], middle[1] - ownMiddle[1]] : [0, 0];
  const { paper, printed } = own ? gridShapes(own) : { paper: [], printed: [] };
  return {
    ghost: gridShapes(ghost).printed,
    chosen: [...paper, ...printed],
    shift: `translate(${shift[0] * UNIT} ${shift[1] * UNIT})`,
    box: [left - 0.3, top - 0.3, right - left + 0.6, bottom - top + 0.6].map((value) => value * UNIT).join(" "),
    middle,
  };
});

const svg = ref<SVGSVGElement>();
/** Where the pointer is on the picture, in cells. */
function cellsAt(event: PointerEvent): Point | null {
  const matrix = svg.value?.getScreenCTM()?.inverse();
  if (!matrix) return null;
  const { x, y } = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix);
  return [x / UNIT, y / UNIT];
}
function pick(event: PointerEvent): void {
  const at = cellsAt(event);
  if (!at) return;
  const count = (value: number, most: number) => Math.min(most, Math.max(1, Math.ceil(value - 1e-9)));
  if (kind.value === "square") {
    size.columns = count(at[0], MOST_LINES);
    size.rows = count(at[1], MOST_LINES);
    return;
  }
  // The side of the smallest six-sided grid round the middle that reaches the pointer.
  const [x, y] = [at[0] - picture.value.middle[0], at[1] - picture.value.middle[1]];
  size.side = count(Math.max(Math.abs(y), Math.abs(HEIGHT * x + y / 2), Math.abs(HEIGHT * x - y / 2)) / HEIGHT, MOST_SIDE);
}
function press(event: PointerEvent): void {
  if (event.button !== 0) return;
  reach.value = span.value;
  svg.value?.setPointerCapture(event.pointerId);
  pick(event);
}
function drag(event: PointerEvent): void {
  if (reach.value !== null) pick(event);
}
function release(): void {
  reach.value = null;
}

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
      <div class="picture" title="Drag over the dots to choose the size">
        <svg
          ref="svg"
          :viewBox="picture.box"
          aria-hidden="true"
          @pointerdown="press"
          @pointermove="drag"
          @pointerup="release"
          @pointercancel="release"
        >
          <Shapes :shapes="picture.ghost" />
          <g :transform="picture.shift"><Shapes :shapes="picture.chosen" /></g>
        </svg>
      </div>
      <footer>
        <button type="button" class="quiet" @click="leave">Cancel</button>
        <button type="submit" class="main" :disabled="!chosen">Create</button>
      </footer>
    </form>
  </dialog>
</template>
