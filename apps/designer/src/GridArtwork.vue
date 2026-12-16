<script setup lang="ts">
/**
 * The art drawn on the grid, from back to front: fills, lines, the selected region's tint, grid lines, regions,
 * diagonals and borders. It renders inside an SVG whose origin is the core rectangle's top-left corner on a whole
 * pixel. Marks are drawn wherever the sheet holds them, including beyond the grid's cells. Labels, hover marks and
 * the background belong to the canvas.
 */
import { computed, useId } from "vue";
import { autoInk, DARK_INK, LIGHT_INK } from "./contrast";
import { parseSheetEdge, parseSheetFace, type Border, type Drawing, type Layout } from "./document";
import { gridPath, regionPath } from "./grid";
import { spacing } from "./spacing";

const props = defineProps<{
  cols: number;
  rows: number;
  layout: Layout;
  drawing: Drawing;
  /** CSS pixels per cell. */
  scale: number;
  /** Index of the selected region in the drawing's list. */
  selectedRegion: number | null;
}>();

/** A region colour that asks for whichever ink is legible on each cell the outline crosses. */
const AUTO = "auto";
/** The selected region's tint when its own colour is automatic: a mid-tone that shows on pale and dark fills. */
const AUTO_TINT = "#2f6fed";
/** How see-through a line is, so the fills under it still read. */
const LINE_OPACITY = 0.65;
/** A rectangle that holds any drawing, for clip paths that keep everything except a few holes. */
const EVERYWHERE = "M-1e7 -1e7H1e7V1e7H-1e7Z";

/** Clip path names that stay unique when several drawings share a page. */
const id = useId().replace(/[^\w-]/g, "-");
const clips = { grid: `${id}-grid`, dark: `${id}-dark`, light: `${id}-light` };
const clipUrl = (name: string): string => `url(#${name})`;

/** A cell-unit length as whole pixels from the grid corner: where lines and fill edges are drawn. */
const px = (cells: number): number => Math.round(cells * props.scale);

/** A cell-unit thickness as whole pixels, so that it looks the same wherever it is drawn. */
const thickness = (cells: number, min = 1): number => Math.max(min, px(cells));

/** Where columns and rows sit once the layout's extra space is inserted. */
const axes = computed(() => spacing(props.layout));

/** The pixels that hold a cell's outline. A gap insets every side by half its size. */
function faceBox(cell: { x: number; y: number }) {
  const inset = props.layout.gap / 2;
  const { x, y } = axes.value;
  return {
    left: px(x.start(cell.x) + inset),
    top: px(y.start(cell.y) + inset),
    right: px(x.end(cell.x) - inset),
    bottom: px(y.end(cell.y) - inset),
  };
}

const gridLines = computed(() => gridPath(props.cols, props.rows, props.layout, props.scale));

/** The core rectangle's far corner in pixels, unrounded. */
const extent = computed(() => ({
  width: axes.value.x.end(props.cols - 1) * props.scale,
  height: axes.value.y.end(props.rows - 1) * props.scale,
}));

const fills = computed(() =>
  Object.entries(props.drawing.fills).flatMap(([key, color]) => {
    const cell = parseSheetFace(key, props.cols, props.rows, props.layout);
    if (!cell) return [];
    return [{ key, color, ...faceBox(cell) }];
  }),
);

/**
 * Lines grouped by colour. A group fades as one, so segments that meet at a bend or cross in the same colour do not
 * darken where their round ends overlap. The half pixel puts whole coordinates on the centres of the grid lines.
 */
const lineGroups = computed(() => {
  const { x, y } = axes.value;
  const at = (axis: typeof x, value: number): number => axis.at(value) * props.scale + 0.5;
  const groups = new Map<string, { index: number; cells: number; width: number; x1: number; y1: number; x2: number; y2: number }[]>();
  for (const [index, line] of (props.drawing.lines ?? []).entries()) {
    const group = groups.get(line.color) ?? [];
    groups.set(line.color, group);
    group.push({
      index,
      cells: line.width,
      width: Math.max(1, line.width * props.scale),
      x1: at(x, line.x1),
      y1: at(y, line.y1),
      x2: at(x, line.x2),
      y2: at(y, line.y2),
    });
  }
  return [...groups].map(([color, lines]) => ({ color, lines }));
});

/** Read on its own so that the contours are not traced again while a stroke replaces only the paint. */
const regionList = computed(() => props.drawing.regions);
const regions = computed(() =>
  regionList.value.flatMap((region, index) => {
    const cells = region.cells.filter((key) => parseSheetFace(key, props.cols, props.rows, props.layout));
    if (cells.length === 0) return [];
    const auto = region.color === AUTO;
    return [
      {
        index,
        color: region.color,
        auto,
        // An automatic outline starts in dark ink, the right one for the pale sheet and for pale fills.
        ink: auto ? DARK_INK : region.color,
        path: regionPath(cells, props.scale, props.layout.gap, props.layout),
      },
    ];
  }),
);
const selection = computed(() => regions.value.find((region) => region.index === props.selectedRegion));

/**
 * The boxes of the fills that need light ink, as one path, when an automatic region is there to use it. An outline
 * lies inside its cells' boxes and boxes never overlap, so clipping the light copy to them and the dark copy to
 * everything else paints each stretch of an outline exactly once.
 */
const darkCells = computed(() => {
  if (!regions.value.some((region) => region.auto)) return "";
  let path = "";
  for (const { color, left, top, right, bottom } of fills.value) {
    if (autoInk(color) === LIGHT_INK) path += `M${left} ${top}H${right}V${bottom}H${left}Z`;
  }
  return path;
});

const regionStyle = computed(() => ({
  width: thickness(0.02),
  dashes: `${thickness(0.1, 3)} ${thickness(0.07, 2)}`,
}));

const diagonals = computed(() =>
  Object.entries(props.drawing.diagonals).flatMap(([key, diagonal]) => {
    const cell = parseSheetFace(key, props.cols, props.rows, props.layout);
    if (!cell) return [];
    const { left, top, right, bottom } = faceBox(cell);
    const rising = diagonal.direction === "/";
    // Half a pixel in, the ends sit on the centres of the grid lines that meet at the corners.
    return [
      {
        key,
        direction: diagonal.direction,
        color: diagonal.color,
        cells: diagonal.width,
        width: Math.max(1, diagonal.width * props.scale),
        x1: left + 0.5,
        y1: (rising ? bottom : top) + 0.5,
        x2: right + 0.5,
        y2: (rising ? top : bottom) + 0.5,
      },
    ];
  }),
);

/** A border as drawn: a straight line between two points, or the path of a notched one. */
type DrawnBorder = {
  key: string;
  color: string;
  cells: number;
  width: number;
  notch: Border["notch"];
  path: string;
  hole: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
};

/**
 * Each border runs along its cell's side, centred on the boundary: in the middle of any space inserted there. A
 * notched border swaps its middle third for a chevron as deep as half that third, a right angle, pointing right or
 * down when positive and left or up when negative. `hole` is the stretch of grid line the chevron stands in for.
 */
const borders = computed(() => {
  const { x, y } = axes.value;
  return Object.entries(props.drawing.borders).flatMap(([key, border]): DrawnBorder[] => {
    const edge = parseSheetEdge(key, props.cols, props.rows, props.layout);
    if (!edge) return [];
    const width = thickness(border.width);
    // The half pixel centres an odd width on its grid line.
    const nudge = width % 2 === 1 ? 0.5 : 0;
    const horizontal = edge.y1 === edge.y2;
    const [along, across] = horizontal ? [x, y] : [y, x];
    const index = horizontal ? edge.x1 : edge.y1;
    const from = px(along.start(index));
    const to = px(along.end(index));
    const line = px(across.at(horizontal ? edge.y1 : edge.x1));
    /** A point given along the edge and across it, as SVG coordinates. */
    const point = (s: number, t: number): string => (horizontal ? `${s} ${t}` : `${t} ${s}`);
    const base = { key, color: border.color, cells: border.width, width };

    if (!border.notch) {
      const [x1, y1] = horizontal ? [from, line] : [line, from];
      const [x2, y2] = horizontal ? [to, line] : [line, to];
      return [{ ...base, notch: undefined, path: "", hole: "", x1: x1 + nudge, y1: y1 + nudge, x2: x2 + nudge, y2: y2 + nudge }];
    }

    const third = (to - from) / 3;
    const tip = line + (border.notch === "positive" ? third / 2 : -third / 2);
    const path =
      `M${point(from + nudge, line + nudge)}L${point(from + third + nudge, line + nudge)}` +
      `L${point((from + to) / 2 + nudge, tip + nudge)}` +
      `L${point(to - third + nudge, line + nudge)}L${point(to + nudge, line + nudge)}`;
    // A pixel either side of the grid line's own, so no trace of it is left at any display scaling.
    const hole =
      `M${point(from + third, line - 1)}L${point(to - third, line - 1)}` +
      `L${point(to - third, line + 2)}L${point(from + third, line + 2)}Z`;
    return [{ ...base, notch: border.notch, path, hole, x1: 0, y1: 0, x2: 0, y2: 0 }];
  });
});

/** Every stretch of grid line that a notch replaces, or nothing when the grid is drawn whole. */
const notchHoles = computed(() => borders.value.map((border) => border.hole).join(""));
</script>

<template>
  <g>
    <g data-layer="fills" shape-rendering="crispEdges">
      <!-- One pixel past the far lines, so a fill reaches under the grid on every side at any zoom. -->
      <rect
        v-for="fill in fills"
        :key="fill.key"
        data-layer="fill"
        :data-key="fill.key"
        :data-color="fill.color"
        :x="fill.left"
        :y="fill.top"
        :width="fill.right - fill.left + 1"
        :height="fill.bottom - fill.top + 1"
        :fill="fill.color"
      />
    </g>

    <g data-layer="lines" fill="none" stroke-linecap="round">
      <g v-for="group in lineGroups" :key="group.color" :opacity="LINE_OPACITY">
        <line
          v-for="line in group.lines"
          :key="line.index"
          data-layer="line"
          :data-index="line.index"
          :data-color="group.color"
          :data-width="line.cells"
          :x1="line.x1"
          :y1="line.y1"
          :x2="line.x2"
          :y2="line.y2"
          :stroke="group.color"
          :stroke-width="line.width"
        />
      </g>
    </g>

    <path
      v-if="selection"
      class="region-selection"
      :class="{ auto: selection.auto }"
      data-testid="region-selection"
      :d="selection.path"
      :fill="selection.auto ? AUTO_TINT : selection.color"
      :stroke="selection.auto ? AUTO_TINT : selection.color"
      :stroke-width="thickness(0.12, 3)"
    />

    <!-- Hiding the grid line under a chevron shows whatever lies beneath it, so nothing has to match the fills. -->
    <clipPath v-if="notchHoles" :id="clips.grid">
      <path clip-rule="evenodd" :d="EVERYWHERE + notchHoles" />
    </clipPath>
    <path class="grid-lines" data-layer="grid" :d="gridLines" :clip-path="notchHoles ? clipUrl(clips.grid) : undefined" />
    <!-- The core rectangle's exact extent, unrounded and whatever the layout: tests and tools measure cells from it. -->
    <rect data-testid="grid" :data-cols="cols" :data-rows="rows" x="0" y="0" :width="extent.width" :height="extent.height" fill="none" />

    <!-- An automatic outline is drawn twice from one path, in light ink over dark fills only, so its dashes stay in step. -->
    <template v-if="darkCells">
      <clipPath :id="clips.dark"><path :d="darkCells" /></clipPath>
      <clipPath :id="clips.light"><path clip-rule="evenodd" :d="EVERYWHERE + darkCells" /></clipPath>
    </template>
    <g data-layer="regions" shape-rendering="crispEdges" fill="none" :stroke-width="regionStyle.width" :stroke-dasharray="regionStyle.dashes">
      <template v-for="region in regions" :key="region.index">
        <path
          data-layer="region"
          :data-index="region.index"
          :data-color="region.color"
          :data-selected="region.index === selectedRegion"
          :d="region.path"
          :stroke="region.ink"
          :clip-path="region.auto && darkCells ? clipUrl(clips.light) : undefined"
        />
        <path
          v-if="region.auto && darkCells"
          data-layer="region-contrast"
          :data-index="region.index"
          :d="region.path"
          :stroke="LIGHT_INK"
          :clip-path="clipUrl(clips.dark)"
        />
      </template>
    </g>

    <g data-layer="diagonals" stroke-linecap="round">
      <line
        v-for="diagonal in diagonals"
        :key="diagonal.key"
        data-layer="diagonal"
        :data-key="diagonal.key"
        :data-direction="diagonal.direction"
        :data-color="diagonal.color"
        :data-width="diagonal.cells"
        :x1="diagonal.x1"
        :y1="diagonal.y1"
        :x2="diagonal.x2"
        :y2="diagonal.y2"
        :stroke="diagonal.color"
        :stroke-width="diagonal.width"
      />
    </g>

    <!-- A notched border's straight ends stay on whole pixels; only the chevron's slopes need smoothing. -->
    <g data-layer="borders" shape-rendering="crispEdges" stroke-linecap="square" fill="none">
      <template v-for="border in borders" :key="border.key">
        <path
          v-if="border.notch"
          data-layer="border"
          :data-key="border.key"
          :data-color="border.color"
          :data-width="border.cells"
          :data-notch="border.notch"
          :d="border.path"
          :stroke="border.color"
          :stroke-width="border.width"
          stroke-linejoin="miter"
          shape-rendering="geometricPrecision"
        />
        <line
          v-else
          data-layer="border"
          :data-key="border.key"
          :data-color="border.color"
          :data-width="border.cells"
          :x1="border.x1"
          :y1="border.y1"
          :x2="border.x2"
          :y2="border.y2"
          :stroke="border.color"
          :stroke-width="border.width"
        />
      </template>
    </g>
  </g>
</template>

<style scoped>
.grid-lines {
  fill: none;
  stroke: #97a0ae;
  stroke-width: 1;
  shape-rendering: crispEdges;
  pointer-events: none;
}

.region-selection {
  /* Holes stay clear whichever way their contours wind. */
  fill-rule: evenodd;
  /* Fades the fill and its outline together, so they do not darken where they overlap. */
  opacity: 0.16;
  pointer-events: none;
}

/* Stronger, because an automatic region is the one expected to sit on dark fills. */
.region-selection.auto {
  opacity: 0.3;
}
</style>
