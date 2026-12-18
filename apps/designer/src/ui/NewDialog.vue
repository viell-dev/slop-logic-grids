<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue";
import type { GridLook } from "../document/design";
import { DesignDocument } from "../document/document";
import { CLUES, sideWords } from "../document/clueBlocks";
import { UNIT_SIZE } from "../document/placing";
import { MOST_LINES, newDesign, type NewClues, type Size } from "../document/newDesign";
import type { ClueSide } from "../geometry/clues";
import type { Field } from "../geometry/fields";
import type { Point } from "../geometry/names";
import { boundsOf, boundsOfCells } from "../geometry/outline";
import { gridShapes } from "../sheet/gridShapes";
import { UNIT } from "../sheet/units";
import { clueGripsOf } from "../tools/clues";
import { CREAM } from "../tools/looks";
import { Shapes } from "./Shapes";

/** Without `beside` it asks for a new design, and with it for another grid, which first has cells as the one beside it. */
const props = defineProps<{ beside?: { kind: Size["kind"]; unit: number } }>();
const emit = defineEmits<{ create: [size: Size, clues: NewClues, unit: number]; close: [] }>();
const dialog = ref<HTMLDialogElement>();
const kind = ref<Size["kind"]>(props.beside?.kind ?? "square");
const unit = ref(props.beside?.unit ?? 1);
const size = reactive({ columns: 9, rows: 9, side: 4 });
const MOST_SIDE = MOST_LINES / 2;

const chosen = computed((): Size | null => {
  const whole = (value: unknown, most: number) => Number.isInteger(value) && (value as number) >= 1 && (value as number) <= most;
  if (kind.value === "triangle") return whole(size.side, MOST_SIDE) ? { kind: "triangle", side: size.side } : null;
  const { columns, rows } = size;
  return whole(columns, MOST_LINES) && whole(rows, MOST_LINES) ? { kind: "square", columns, rows } : null;
});

/**
 * The sides that begin with clue blocks, for each kind of grid, and how many slots a line has there. On triangles the
 * lines of two directions end at the same sides, so choosing one takes the other off the list. A small grid can tell which.
 */
const chosenSides = reactive<Record<Size["kind"], ClueSide[]>>({ square: [], triangle: [] });
const slots = ref(1);
const SMALL: Record<Size["kind"], Size> = { square: { kind: "square", columns: 2, rows: 2 }, triangle: { kind: "triangle", side: 2 } };
const ORDER = ["top", "left", "upper left", "upper right", "right", "bottom", "lower left", "lower right"];
const same = (a: ClueSide, b: ClueSide) => a.axis === b.axis && a.end === b.end;
const sides = computed(() => {
  const { lattice } = fieldOf(SMALL[kind.value], LOOK);
  const taken = chosenSides[kind.value];
  const free = clueGripsOf(fieldOf(SMALL[kind.value], LOOK, { sides: taken, slots: 1 }));
  return lattice.axes.flatMap((axis) => (["start", "end"] as const).map((end) => {
    const side = { axis, end };
    const name = sideWords(kind.value, side);
    return { side, name, chosen: taken.some((one) => same(one, side)), offered: free.some((grip) => same(grip, side)) };
  })).sort((a, b) => ORDER.indexOf(a.name.split(", ")[1]!) - ORDER.indexOf(b.name.split(", ")[1]!));
});
function toggle(side: ClueSide): void {
  const taken = chosenSides[kind.value];
  const at = taken.findIndex((one) => same(one, side));
  if (at < 0) taken.push(side);
  else taken.splice(at, 1);
}
const clues = computed((): NewClues => ({ sides: chosenSides[kind.value], slots: Math.min(20, Math.max(1, Math.round(Number(slots.value)) || 1)) }));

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

const fieldOf = (shape: Size, look: GridLook, clues?: NewClues) => new DesignDocument(newDesign(shape, look, clues)).fields.list[0]!;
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
  const own = shown && fieldOf(shown, LOOK, clues.value);
  // On the paper of the picture the slots show as trays.
  const trays = own?.blocks.flatMap((field) => gridShapes(field).paper) ?? [];
  const [middle, ownMiddle] = [middleOf(ghost), own && shown?.kind === "triangle" ? middleOf(own) : null];
  const shift: Point = ownMiddle ? [middle[0] - ownMiddle[0], middle[1] - ownMiddle[1]] : [0, 0];
  const { paper, printed } = own ? gridShapes(own) : { paper: [], printed: [] };
  return {
    ghost: gridShapes(ghost).printed,
    chosen: [...trays, ...paper, ...printed],
    shift: `translate(${shift[0] * UNIT} ${shift[1] * UNIT})`,
    box: boxAround([[left, top], [right, bottom], ...slotPoints(own, shift)]),
    middle,
  };
});

/** The corners of the slots in the picture, so that it makes room for them. */
const slotPoints = (own: Field | null, [x, y]: Point): Point[] =>
  (own?.blocks ?? []).flatMap((field) => {
    const { left, top, right, bottom } = boundsOfCells(field.lattice, field.cells)!;
    return [[left + x, top + y], [right + x, bottom + y]];
  });
function boxAround(points: readonly Point[]): string {
  const { left, top, right, bottom } = boundsOf(points)!;
  return [left - 0.3, top - 0.3, right - left + 0.6, bottom - top + 0.6].map((value) => value * UNIT).join(" ");
}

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
  emit("create", chosen.value, clues.value, unit.value);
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
      <h2 id="new-title">{{ beside ? "Add grid" : "New design" }}</h2>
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
      <div v-if="beside" class="fields">
        <label title="1 is the usual size">Size of a cell<input v-model.number="unit" type="number" :min="UNIT_SIZE.least" :max="UNIT_SIZE.most" :step="UNIT_SIZE.step" required /></label>
      </div>
      <fieldset class="clue-sides">
        <legend>Clue blocks</legend>
        <label v-for="{ side, name, chosen: on, offered } in sides" :key="name" class="check" :title="on || offered ? undefined : 'Another direction has its clues there'">
          <input type="checkbox" :checked="on" :disabled="!on && !offered" @change="toggle(side)" /><span>{{ name }}</span>
        </label>
        <label v-if="clues.sides.length" class="slots">Slots on a line<input v-model.number="slots" type="number" min="1" :max="Math.min(20, CLUES.slots)" required /></label>
      </fieldset>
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
        <button type="submit" class="main" :disabled="!chosen">{{ beside ? "Add" : "Create" }}</button>
      </footer>
    </form>
  </dialog>
</template>
