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
  type Relation,
} from "../model/geometry";
import {
  RELATION_TEXT,
  answerModeOf,
  asksBorders,
  asksColors,
  colorClueMap,
  edgeClueMap,
  relationClueMap,
} from "../model/puzzle";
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
/** How far a side's hit area reaches into its cells, and the larger reach when cells take no answer. */
const EDGE_REACH = 27;
const EDGE_REACH_BORDERS_ONLY = 42;
/** How far a side's own markers move along the line when a color relation takes the middle. */
const MARKER_SHIFT = 30;
const SIDE_KEYS: Readonly<Record<string, EdgeAction>> = {
  " ": "primary",
  enter: "primary",
  b: "border",
  o: "open",
  delete: "clear",
  backspace: "clear",
};
// Relation clues are only placed while designing; in play the letters have no meaning.
const DESIGN_SIDE_KEYS: Readonly<Record<string, EdgeAction>> = { ...SIDE_KEYS, s: "same", d: "different" };
const uid = useId();
const hatchId = `hatch-${uid}`;

const margin = computed(() => (props.coordinates ? 46 : 12));
const viewWidth = computed(() => props.puzzle.width * SIZE + margin.value * 2);
const viewHeight = computed(() => props.puzzle.height * SIZE + margin.value * 2);
const interactive = computed(() => props.mode !== "view");
const answerMode = computed(() => answerModeOf(props.puzzle));
const colorsOn = computed(() => asksColors(answerMode.value));
const bordersOn = computed(() => asksBorders(answerMode.value));
/** In play, sides only take input when players draw borders; otherwise they just carry clues. */
const sidesTakeInput = computed(() => props.mode === "design" || (props.mode === "play" && bordersOn.value));
const edgeReach = computed(() =>
  props.mode === "play" && !colorsOn.value ? EDGE_REACH_BORDERS_ONLY : EDGE_REACH,
);

function cellX(id: number): number {
  return margin.value + cellColumn(props.puzzle.width, id) * SIZE;
}
function cellY(id: number): number {
  return margin.value + cellRow(props.puzzle.width, id) * SIZE;
}

const holes = computed(() => holeSet(props.puzzle));
const givenColors = computed(() => colorClueMap(props.puzzle));
const givenEdges = computed(() => edgeClueMap(props.puzzle));
const relations = computed(() => relationClueMap(props.puzzle));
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

interface Point {
  x: number;
  y: number;
}

interface EdgeView {
  edge: EdgeRef;
  key: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** The middle of the side, where a relation clue sits. */
  mx: number;
  my: number;
  /**
   * Where a fixed border's rivets, a fixed open side's link, and a difference mark go: the middle,
   * or beside a relation clue when the side has one.
   */
  rivets: Point[];
  link: Point;
  diffMark: Point;
  state: EdgeState | null;
  given: boolean;
  relation: Relation | null;
  differs: boolean;
  hit: string;
  label: string;
  /** Whether the side is a keyboard target, and whether it also takes pointer input. */
  target: boolean;
  pointer: boolean;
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
    else if (!colorsOn.value) label = `Cell ${name}: no color needed`;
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
    const relation = relations.value.get(edge.key) ?? null;
    const reach = edgeReach.value;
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
      hit = `${x1},${y1} ${x1 + reach},${mid} ${x1},${y2} ${x1 - reach},${mid}`;
    } else {
      y1 = y2 = cellY(edge.b);
      x1 = cellX(edge.a);
      x2 = x1 + SIZE;
      const mid = x1 + SIZE / 2;
      hit = `${x1},${y1} ${mid},${y1 - reach} ${x2},${y1} ${mid},${y1 + reach}`;
    }
    const name = edgeName(props.puzzle.width, edge.a, edge.b);
    const clue = relation === null ? null : RELATION_TEXT[relation];
    let status: string;
    if (props.mode === "design") {
      status = [given === null ? null : `fixed ${given}`, clue].filter((part) => part !== null).join("; ") || "no clue";
    } else if (!bordersOn.value) {
      status = clue ?? "no clue";
    } else {
      const answer = given !== null ? `${given}, fixed` : state === "border" ? "border" : "open";
      status = clue === null ? answer : `${answer}; ${clue}`;
    }
    const target = interactive.value && (sidesTakeInput.value || relation !== null);
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    const along = (offset: number): Point =>
      edge.vertical ? { x: mx, y: my + offset } : { x: mx + offset, y: my };
    const shift = relation === null ? 0 : MARKER_SHIFT;
    return {
      edge,
      key: `e${edge.key}`,
      x1,
      y1,
      x2,
      y2,
      mx,
      my,
      rivets: shift === 0 ? [along(0)] : [along(-shift), along(shift)],
      link: along(-shift),
      diffMark: along(shift),
      state,
      given: given !== null,
      relation,
      differs: differentEdges.value.has(edge.key),
      hit,
      label: `Side ${name}: ${status}`,
      target,
      pointer: target && sidesTakeInput.value,
    };
  }),
);

type RelationView = EdgeView & { relation: Relation };
const relationViews = computed(() => edges.value.filter((view): view is RelationView => view.relation !== null));
const edgeTargets = computed(() => edges.value.filter((view) => view.target));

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

/** Upright = or ≠, drawn as strokes so it needs no font. */
function relationGlyph(relation: Relation, cx: number, cy: number): string {
  const bars = `M${cx - 6.5} ${cy - 3.5}h13M${cx - 6.5} ${cy + 3.5}h13`;
  return relation === "same" ? bars : `${bars}M${cx + 3} ${cy - 8.5}L${cx - 3} ${cy + 8.5}`;
}

// Roving focus: exactly one board element is in the tab order.
type Target = { kind: "cell"; id: number } | { kind: "edge"; a: number; b: number };
const current = ref<Target>({ kind: "cell", id: 0 });
const root = ref<SVGSVGElement | null>(null);
const focusVisible = ref(false);

function cellFocusable(id: number): boolean {
  return id >= 0 && id < cellCount(props.puzzle) && (props.mode === "design" || !holes.value.has(id));
}

/** Whether the side between two cells exists and can hold keyboard focus. */
function edgeExists(a: number, b: number): boolean {
  return edges.value.some((view) => view.target && view.edge.a === Math.min(a, b) && view.edge.b === Math.max(a, b));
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
    const action = (props.mode === "design" ? DESIGN_SIDE_KEYS : SIDE_KEYS)[key] ?? null;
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
          <template v-if="view.given">
            <circle v-for="(rivet, index) in view.rivets" :key="index" class="board__rivet" :cx="rivet.x" :cy="rivet.y" r="4.5" />
          </template>
        </g>
        <g
          v-else-if="view.state === 'open' && view.given"
          class="board__bridge"
          :transform="`translate(${view.link.x} ${view.link.y})${view.edge.vertical ? ' rotate(90)' : ''}`"
        >
          <rect x="-7" y="-16" width="14" height="19" rx="7" />
          <rect x="-7" y="-3" width="14" height="19" rx="7" />
        </g>
      </template>

      <g
        v-for="view in relationViews"
        :key="`relation-${view.key}`"
        class="board__relation"
        :class="`board__relation--${view.relation}`"
      >
        <circle :cx="view.mx" :cy="view.my" r="13" />
        <path :d="relationGlyph(view.relation, view.mx, view.my)" />
      </g>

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
          :d="`M${view.diffMark.x} ${view.diffMark.y - 14}l14 14l-14 14l-14 -14Z`"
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
        v-for="view in edgeTargets"
        :key="`hit-${view.key}`"
        class="board__hit board__hit--edge"
        :class="{ 'is-locked': mode === 'play' && (view.given || !bordersOn), 'is-passive': !view.pointer }"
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
