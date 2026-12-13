<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from "vue";
import type { Answer, Puzzle } from "../engine";
import { answerView, type AnswerDifference, type Attempt } from "../model/answers";
import {
  cellColumn,
  cellCount,
  cellName,
  cellRow,
  columnName,
  edgeName,
  holeSet,
  internalEdges,
  makeEdge,
  neighbor,
  type CellColor,
  type Direction,
  type EdgeRef,
  type EdgeState,
} from "../model/geometry";
import { colorClueMap, edgeClueMap } from "../model/puzzle";
import type { BoardMode, CellAction, EdgeAction } from "./types";


const props = withDefaults(
  defineProps<{
    puzzle: Puzzle;
    mode: BoardMode;
    label: string;
    attempt?: Attempt;
    solution?: Answer;
    difference?: AnswerDifference;
    coordinates?: boolean;
    describedBy?: string;
  }>(),
  { coordinates: true, attempt: undefined, solution: undefined, difference: undefined, describedBy: undefined },
);

const emit = defineEmits<{
  cell: [id: number, action: CellAction];
  edge: [edge: EdgeRef, action: EdgeAction];
}>();

const SIZE = 100;
const EDGE_REACH = 27;
const uid = useId();
const hatchId = `hatch-${uid}`;

const margin = computed(() => (props.coordinates ? 46 : 12));
const viewWidth = computed(() => props.puzzle.width * SIZE + margin.value * 2);
const viewHeight = computed(() => props.puzzle.height * SIZE + margin.value * 2);
const interactive = computed(() => props.mode !== "view");

function cellX(id: number): number {
  return margin.value + cellColumn(props.puzzle.width, id) * SIZE;
}
function cellY(id: number): number {
  return margin.value + cellRow(props.puzzle.width, id) * SIZE;
}

const holes = computed(() => holeSet(props.puzzle));
const givenColors = computed(() => colorClueMap(props.puzzle));
const givenEdges = computed(() => edgeClueMap(props.puzzle));
const solutionView = computed(() => (props.solution ? answerView(props.solution) : null));
const differentCells = computed(() => new Set(props.difference?.cells ?? []));
const differentEdges = computed(() => new Set(props.difference?.edges.map((edge) => edge.key) ?? []));

interface CellView {
  id: number;
  key: string;
  x: number;
  y: number;
  hole: boolean;
  color: CellColor | null;
  given: boolean;
  differs: boolean;
  label: string;
}

interface EdgeView {
  edge: EdgeRef;
  key: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  state: EdgeState | null;
  given: boolean;
  differs: boolean;
  hit: string;
  label: string;
}

const cells = computed<CellView[]>(() => {
  const width = props.puzzle.width;
  const result: CellView[] = [];
  for (let id = 0; id < cellCount(props.puzzle); id += 1) {
    const hole = holes.value.has(id);
    const given = givenColors.value.get(id) ?? null;
    let color: CellColor | null = given;
    if (!hole && color === null) {
      if (props.mode === "play") color = props.attempt?.colors.get(id) ?? null;
      if (props.mode === "view") color = solutionView.value?.colors.get(id) ?? null;
    }
    const name = cellName(width, id);
    let label: string;
    if (hole) label = props.mode === "design" ? `Cell ${name}: cut out` : `Cell ${name}: hole`;
    else if (props.mode === "design") label = `Cell ${name}: ${given === null ? "no clue" : `${given} clue`}`;
    else if (color === null) label = `Cell ${name}: uncolored`;
    else label = `Cell ${name}: ${color}${given !== null ? ", fixed" : ""}`;
    result.push({
      id,
      key: `c${id}`,
      x: cellX(id),
      y: cellY(id),
      hole,
      color,
      given: given !== null,
      differs: differentCells.value.has(id),
      label,
    });
  }
  return result;
});

const edges = computed<EdgeView[]>(() =>
  internalEdges(props.puzzle).map((edge) => {
    const given = givenEdges.value.get(edge.key) ?? null;
    let state: EdgeState | null = given;
    if (state === null && props.mode === "play") state = props.attempt?.borders.has(edge.key) ? "border" : null;
    if (state === null && props.mode === "view") state = solutionView.value?.edges.get(edge.key) ?? null;
    let x1: number;
    let y1: number;
    let x2: number;
    let y2: number;
    let hit: string;
    if (edge.vertical) {
      x1 = x2 = cellX(edge.b);
      y1 = cellY(edge.a);
      y2 = y1 + SIZE;
      const mid = y1 + SIZE / 2;
      hit = `${x1},${y1} ${x1 + EDGE_REACH},${mid} ${x1},${y2} ${x1 - EDGE_REACH},${mid}`;
    } else {
      y1 = y2 = cellY(edge.b);
      x1 = cellX(edge.a);
      x2 = x1 + SIZE;
      const mid = x1 + SIZE / 2;
      hit = `${x1},${y1} ${mid},${y1 - EDGE_REACH} ${x2},${y1} ${mid},${y1 + EDGE_REACH}`;
    }
    const name = edgeName(props.puzzle.width, edge.a, edge.b);
    let label: string;
    if (props.mode === "design") label = `Side ${name}: ${given === null ? "no clue" : `fixed ${given}`}`;
    else if (given !== null) label = `Side ${name}: ${given}, fixed`;
    else label = `Side ${name}: ${state === "border" ? "border" : "open"}`;
    return {
      edge,
      key: `e${edge.key}`,
      x1,
      y1,
      x2,
      y2,
      state,
      given: given !== null,
      differs: differentEdges.value.has(edge.key),
      hit,
      label,
    };
  }),
);

/** The outer boundary of the active cells, including the rims of cut-out holes. */
const outline = computed(() => {
  const { width, height } = props.puzzle;
  const parts: string[] = [];
  const outside = (id: number | null) => id === null || holes.value.has(id);
  for (const cell of cells.value) {
    if (cell.hole) continue;
    const { x, y, id } = cell;
    if (outside(neighbor(width, height, id, "up"))) parts.push(`M${x} ${y}H${x + SIZE}`);
    if (outside(neighbor(width, height, id, "down"))) parts.push(`M${x} ${y + SIZE}H${x + SIZE}`);
    if (outside(neighbor(width, height, id, "left"))) parts.push(`M${x} ${y}V${y + SIZE}`);
    if (outside(neighbor(width, height, id, "right"))) parts.push(`M${x + SIZE} ${y}V${y + SIZE}`);
  }
  return parts.join("");
});

const columns = computed(() =>
  Array.from({ length: props.puzzle.width }, (_, column) => ({
    name: columnName(column),
    x: margin.value + column * SIZE + SIZE / 2,
  })),
);
const rows = computed(() =>
  Array.from({ length: props.puzzle.height }, (_, row) => ({ name: String(row + 1), y: margin.value + row * SIZE + SIZE / 2 })),
);

function glyphPath(color: CellColor, cx: number, cy: number): string {
  if (color === "blue") {
    const r = 15;
    return `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0Z`;
  }
  const d = 18;
  return `M${cx} ${cy - d}L${cx + d} ${cy}L${cx} ${cy + d}L${cx - d} ${cy}Z`;
}

// Roving focus: exactly one board element is in the tab order.
type Target = { kind: "cell"; id: number } | { kind: "edge"; a: number; b: number };
const current = ref<Target>({ kind: "cell", id: 0 });
const root = ref<SVGSVGElement | null>(null);
const focusVisible = ref(false);

function cellFocusable(id: number): boolean {
  return id >= 0 && id < cellCount(props.puzzle) && (props.mode === "design" || !holes.value.has(id));
}

function edgeExists(a: number, b: number): boolean {
  return edges.value.some((view) => view.edge.a === Math.min(a, b) && view.edge.b === Math.max(a, b));
}

function targetValid(target: Target): boolean {
  return target.kind === "cell" ? cellFocusable(target.id) : edgeExists(target.a, target.b);
}

function firstTarget(): Target {
  const first = cells.value.find((cell) => cellFocusable(cell.id));
  return { kind: "cell", id: first?.id ?? 0 };
}

watch(
  () => [props.puzzle, props.mode] as const,
  () => {
    if (!targetValid(current.value)) current.value = firstTarget();
  },
  { immediate: true },
);

function targetKey(target: Target): string {
  return target.kind === "cell" ? `c${target.id}` : `e${target.a}-${target.b}`;
}

const currentKey = computed(() => targetKey(current.value));

async function focusTarget(target: Target): Promise<void> {
  current.value = target;
  await nextTick();
  const element = root.value?.querySelector<SVGElement>(`[data-key="${targetKey(target)}"]`);
  element?.focus();
}

function move(direction: Direction, toEdge: boolean): void {
  const { width, height } = props.puzzle;
  const target = current.value;
  if (target.kind === "cell") {
    if (toEdge) {
      const next = neighbor(width, height, target.id, direction);
      if (next !== null && edgeExists(target.id, next)) {
        const edge = makeEdge(width, target.id, next);
        void focusTarget({ kind: "edge", a: edge.a, b: edge.b });
      }
      return;
    }
    let next = neighbor(width, height, target.id, direction);
    while (next !== null && !cellFocusable(next)) next = neighbor(width, height, next, direction);
    if (next !== null) void focusTarget({ kind: "cell", id: next });
    return;
  }
  const edge = makeEdge(width, target.a, target.b);
  const across = edge.vertical ? (["left", "right"] as const) : (["up", "down"] as const);
  if (direction === across[0]) return void focusTarget({ kind: "cell", id: edge.a });
  if (direction === across[1]) return void focusTarget({ kind: "cell", id: edge.b });
  const a = neighbor(width, height, edge.a, direction);
  const b = neighbor(width, height, edge.b, direction);
  if (a !== null && b !== null && edgeExists(a, b)) void focusTarget({ kind: "edge", a, b });
}

const ARROWS: Record<string, Direction> = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" };

function onKeydown(event: KeyboardEvent): void {
  if (!interactive.value) return;
  const direction = ARROWS[event.key];
  if (direction !== undefined) {
    event.preventDefault();
    move(direction, event.shiftKey);
    return;
  }
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const key = event.key.toLowerCase();
  const target = current.value;
  if (target.kind === "cell") {
    const action: CellAction | null =
      key === " " || key === "enter"
        ? "primary"
        : key === "b"
          ? "blue"
          : key === "y"
            ? "yellow"
            : key === "delete" || key === "backspace"
              ? "clear"
              : key === "x" && props.mode === "design"
                ? "hole"
                : null;
    if (action === null) return;
    event.preventDefault();
    emit("cell", target.id, action);
  } else {
    const action: EdgeAction | null =
      key === " " || key === "enter"
        ? "primary"
        : key === "b"
          ? "border"
          : key === "o"
            ? "open"
            : key === "delete" || key === "backspace"
              ? "clear"
              : null;
    if (action === null) return;
    event.preventDefault();
    emit("edge", makeEdge(props.puzzle.width, target.a, target.b), action);
  }
}

function onFocus(target: Target, event: FocusEvent): void {
  current.value = target;
  const element = event.target as Element | null;
  focusVisible.value = element?.matches(":focus-visible") ?? false;
}

function onBlur(): void {
  focusVisible.value = false;
}

function clickCell(id: number): void {
  current.value = { kind: "cell", id };
  emit("cell", id, "primary");
}

function clickEdge(edge: EdgeRef): void {
  current.value = { kind: "edge", a: edge.a, b: edge.b };
  emit("edge", edge, "primary");
}

const focusRing = computed(() => {
  const target = current.value;
  if (target.kind === "cell") {
    const x = cellX(target.id);
    const y = cellY(target.id);
    return { x: x + 6, y: y + 6, width: SIZE - 12, height: SIZE - 12 };
  }
  const edge = makeEdge(props.puzzle.width, target.a, target.b);
  const x = cellX(edge.b);
  const y = cellY(edge.b);
  return edge.vertical
    ? { x: x - 15, y: y + 8, width: 30, height: SIZE - 16 }
    : { x: x + 8, y: y - 15, width: SIZE - 16, height: 30 };
});

defineExpose({
  focus: () => focusTarget(targetValid(current.value) ? current.value : firstTarget()),
});
</script>

<template>
  <svg
    ref="root"
    class="board"
    :class="[`board--${mode}`]"
    :viewBox="`0 0 ${viewWidth} ${viewHeight}`"
    :role="interactive ? 'group' : 'img'"
    :aria-label="label"
    :aria-describedby="describedBy"
    @keydown="onKeydown"
  >
    <defs>
      <pattern :id="hatchId" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width="14" height="14" class="board__hole-fill" />
        <line x1="0" y1="0" x2="0" y2="14" class="board__hole-hatch" />
      </pattern>
    </defs>

    <g v-if="coordinates" class="board__coords" aria-hidden="true">
      <text v-for="column in columns" :key="`col-${column.name}`" :x="column.x" :y="margin - 16" text-anchor="middle">
        {{ column.name }}
      </text>
      <text v-for="row in rows" :key="`row-${row.name}`" :x="margin - 18" :y="row.y" dominant-baseline="central" text-anchor="middle">
        {{ row.name }}
      </text>
    </g>

    <g aria-hidden="true">
      <template v-for="cell in cells" :key="`fill-${cell.key}`">
        <rect
          v-if="cell.hole"
          class="board__hole"
          :x="cell.x + 3"
          :y="cell.y + 3"
          :width="SIZE - 6"
          :height="SIZE - 6"
          rx="8"
          :fill="`url(#${hatchId})`"
        />
        <rect
          v-else
          class="board__cell"
          :class="cell.color ? `board__cell--${cell.color}` : 'board__cell--empty'"
          :x="cell.x"
          :y="cell.y"
          :width="SIZE"
          :height="SIZE"
        />
      </template>

      <template v-for="view in edges" :key="`line-${view.key}`">
        <line
          v-if="view.state !== 'border'"
          class="board__grid"
          :class="{ 'board__grid--free': mode === 'design' && view.state === null, 'board__grid--open': view.state === 'open' }"
          :x1="view.x1"
          :y1="view.y1"
          :x2="view.x2"
          :y2="view.y2"
        />
      </template>

      <path class="board__outline" :d="outline" />

      <template v-for="view in edges" :key="`state-${view.key}`">
        <g v-if="view.state === 'border'" :class="view.given ? 'board__border--given' : 'board__border--drawn'">
          <line
            class="board__border"
            :x1="view.edge.vertical ? view.x1 : view.x1 + 2"
            :y1="view.edge.vertical ? view.y1 + 2 : view.y1"
            :x2="view.edge.vertical ? view.x2 : view.x2 - 2"
            :y2="view.edge.vertical ? view.y2 - 2 : view.y2"
          />
          <circle v-if="view.given" class="board__rivet" :cx="(view.x1 + view.x2) / 2" :cy="(view.y1 + view.y2) / 2" r="4.5" />
        </g>
        <g
          v-else-if="view.state === 'open' && view.given"
          class="board__bridge"
          :transform="`translate(${(view.x1 + view.x2) / 2} ${(view.y1 + view.y2) / 2})${view.edge.vertical ? ' rotate(90)' : ''}`"
        >
          <rect x="-7" y="-16" width="14" height="19" rx="7" />
          <rect x="-7" y="-3" width="14" height="19" rx="7" />
        </g>
      </template>

      <template v-for="cell in cells" :key="`glyph-${cell.key}`">
        <g v-if="!cell.hole && cell.color" :class="[`board__glyph--${cell.color}`, cell.given ? 'is-given' : 'is-placed']">
          <path class="board__glyph" :d="glyphPath(cell.color, cell.x + SIZE / 2, cell.y + SIZE / 2)" />
          <path v-if="cell.given" class="board__pin" :d="`M${cell.x + 7} ${cell.y + 7}h22l-22 22Z`" />
        </g>
        <rect
          v-if="cell.differs"
          class="board__diff-cell"
          :x="cell.x + 9"
          :y="cell.y + 9"
          :width="SIZE - 18"
          :height="SIZE - 18"
          rx="10"
        />
      </template>

      <template v-for="view in edges" :key="`diffmark-${view.key}`">
        <path
          v-if="view.differs"
          class="board__diff-mark"
          :d="`M${(view.x1 + view.x2) / 2} ${(view.y1 + view.y2) / 2 - 14}l14 14l-14 14l-14 -14Z`"
        />
      </template>

      <g v-if="interactive && focusVisible" data-testid="focus-ring">
        <rect class="board__focus-halo" :x="focusRing.x" :y="focusRing.y" :width="focusRing.width" :height="focusRing.height" rx="12" />
        <rect class="board__focus" :x="focusRing.x" :y="focusRing.y" :width="focusRing.width" :height="focusRing.height" rx="12" />
      </g>
    </g>

    <g v-if="interactive" class="board__targets">
      <template v-for="cell in cells" :key="`hit-${cell.key}`">
        <rect
          v-if="cellFocusable(cell.id)"
          class="board__hit board__hit--cell"
          :data-key="cell.key"
          :x="cell.x"
          :y="cell.y"
          :width="SIZE"
          :height="SIZE"
          role="button"
          :aria-label="cell.label"
          :tabindex="currentKey === cell.key ? 0 : -1"
          @click="clickCell(cell.id)"
          @focus="onFocus({ kind: 'cell', id: cell.id }, $event)"
          @blur="onBlur"
        />
      </template>
      <polygon
        v-for="view in edges"
        :key="`hit-${view.key}`"
        class="board__hit board__hit--edge"
        :class="{ 'is-locked': mode === 'play' && view.given }"
        :data-key="view.key"
        :points="view.hit"
        role="button"
        :aria-label="view.label"
        :tabindex="currentKey === view.key ? 0 : -1"
        @click="clickEdge(view.edge)"
        @focus="onFocus({ kind: 'edge', a: view.edge.a, b: view.edge.b }, $event)"
        @blur="onBlur"
      />
    </g>
  </svg>
</template>
