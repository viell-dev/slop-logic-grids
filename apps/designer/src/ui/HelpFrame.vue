<script setup lang="ts">
import { computed } from "vue";
import type { BorderLook, FillLook } from "../document/design";
import type { Point } from "../geometry/names";
import type { Picture } from "../help/play";
import type { Row } from "../help/rows";
import { strokeShape } from "../sheet/borderShapes";
import { layLine, lineShapes } from "../sheet/lineShapes";
import { symbolShapes } from "../sheet/symbolShapes";
import { KINDS, type Erases } from "../tools/eraser";
import { lineLook, type LineSettings } from "../tools/line";
import { symbolMark, type SymbolSettings } from "../tools/symbol";
import { paintShapes } from "../sheet/paintShapes";
import { UNIT } from "../sheet/units";
import { Shapes } from "./Shapes";

const props = defineProps<{
  picture: Picture;
  number: number;
  /** What every frame of the row shows, in sheet units, from the top left corner of the grid. */
  bounds: { left: number; top: number; width: number; height: number };
  look?: Row["look"] | undefined;
  pans?: boolean;
}>();

const MARGIN = 26;
const SIDE = 74;
/** The keys stand under the mouse, and the frame is high enough for all of them. */
const caps = computed(() => [...props.picture.keys, ...props.picture.typed].map((key) => ({ key, width: Math.max(62, 14 + 11 * [...key].length) })));
const box = computed(() => ({
  width: props.bounds.width * UNIT + 2 * MARGIN,
  height: Math.max(props.bounds.height * UNIT + 2 * MARGIN, 168, 91 + 34 * caps.value.length),
}));
const pixel = ([x, y]: Point): Point => [x * UNIT, y * UNIT];
const line = (points: readonly Point[]) => points.map(pixel).map(([x, y]) => `${x},${y}`).join(" ");

/** The arrow stops short of the pointer, so that both can be seen. */
const way = computed((): Point[] => {
  const [a, b] = props.picture.way;
  if (!a || !b) return [];
  const t = Math.max(0, 1 - (props.pans ? 0.32 : 0.15) / Math.hypot(b[0] - a[0], b[1] - a[1]));
  return [a, [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]];
});
const head = computed(() => {
  const [a, b] = way.value;
  if (!a || !b) return "";
  const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const side = (turn: number): Point => [b[0] - 0.25 * Math.cos(angle + turn), b[1] - 0.25 * Math.sin(angle + turn)];
  return line([side(0.5), b, side(-0.5)]);
});
const press = computed(() => pixel(props.picture.gone[0] ?? props.picture.pointer));
const pointer = computed(() => pixel(props.picture.pointer));
/** The sheet as the hand has left it: moved, and zoomed where the pointer is. */
const moved = computed(() => {
  const [x, y] = pointer.value;
  const [dx, dy] = pixel(props.picture.moved);
  return `translate(${dx + x} ${dy + y}) scale(${props.picture.zoom}) translate(${-x} ${-y})`;
});
const sample = computed(() => {
  // The pipette changes the look as the row goes on.
  const look = props.picture.look ?? props.look;
  // Text shows the keys that were typed instead, and the Eraser the names of the kinds that it takes.
  if (!look || "face" in look || "fill" in look) return [];
  if ("paint" in look) return paintShapes(look.paint, [[0, 0], [0.5, 0], [0.5, 0.5], [0, 0.5]], [0, 1, 2, 3, 4, 5, 6, 7]);
  if ("shape" in look) {
    const ink = look.ink === "auto" ? "#1a2030" : look.ink;
    return symbolShapes(symbolMark(look as SymbolSettings), { at: [0.25, 0.25], size: 0.42, ink, paper: "#ffffff" });
  }
  // A line at half the size of a cell, so that its ends fit.
  if ("ends" in look) {
    const laid = layLine({ look: lineLook(look as LineSettings) }, [[[0.16, 0.25], [0.42, 0.25]]], { unit: 0.5, inner: 0.25 });
    return lineShapes(laid, (look as LineSettings).dash, look.ink === "auto" ? "#1a2030" : look.ink);
  }
  return [strokeShape(look as BorderLook, [[0.02, 0.25], [0.5, 0.25]], 1, look.ink, true)];
});
/** The kinds that the Eraser takes, where some are switched off. */
const kinds = computed(() => (props.look && "fill" in props.look ? KINDS.filter(({ kind }) => (props.look as Erases)[kind]).map(({ name }) => name) : []));
/** A double click holds the left button, twice. */
const held = (button: string) => props.picture.button === button || (button === "left" && props.picture.button === "double");

const ARROW = "M0 0v17l4-4 3 7 3.400-1.400-3-7h5.600z";
/** A pipette whose tip is at the point it takes from. */
const PIPETTE = "M0 0l2-6 9-9 4 4-9 9zM10-16l3-3a2.800 2.800 0 0 1 4 4l-3 3z";
const HAND = "M-5 1v-6a1.600 1.600 0 0 1 3 0v-2a1.600 1.600 0 0 1 3 0v2a1.600 1.600 0 0 1 3 0v2a1.600 1.600 0 0 1 3 0v6"
  + "a6 6 0 0 1-6 6h-1a6 6 0 0 1-5-3l-3-4a1.500 1.500 0 0 1 2.500-1.500z";
</script>

<template>
  <svg class="frame" :class="{ 'in-end': picture.drawing === 'end' }" :viewBox="`0 0 ${box.width + SIDE} ${box.height}`" aria-hidden="true">
    <svg :width="box.width" :height="box.height">
      <g :transform="`translate(${MARGIN - bounds.left * UNIT} ${(box.height - bounds.height * UNIT) / 2 - bounds.top * UNIT})`">
        <g :transform="moved"><Shapes :shapes="picture.shapes" /></g>
        <template v-if="picture.gone.length > 1">
          <polyline :points="line(picture.gone)" class="halo" />
          <polyline :points="line(picture.gone)" class="gone" />
        </template>
        <template v-if="way.length">
          <polyline :points="line(way)" class="halo" /><polyline :points="head" class="halo" />
          <polyline :points="line(way)" class="way" /><polyline :points="head" class="way" />
        </template>
        <circle v-if="picture.button && !held('wheel')" :cx="press[0]" :cy="press[1]" r="5" class="press" />
        <path v-if="picture.pipette" :transform="`translate(${pointer.join(' ')}) scale(1.9)`" :d="PIPETTE" class="pointer" />
        <path v-else :transform="`translate(${pointer.join(' ')}) scale(1.9)`" :d="pans ? HAND : ARROW" class="pointer" />
      </g>
    </svg>
    <g :transform="`translate(${box.width + 8} 20)`">
      <path d="M26 0a20 20 0 0 1 20 20v22a20 20 0 0 1-40 0V20A20 20 0 0 1 26 0z" class="mouse" />
      <path v-if="held('left')" d="M26 0v22H6v-2A20 20 0 0 1 26 0z" class="held" />
      <path v-if="held('right')" d="M26 0v22h20v-2A20 20 0 0 0 26 0z" class="held" />
      <text v-if="picture.button === 'double'" x="16" y="16" class="label twice">2×</text>
      <path d="M6 22h40M26 0v22" class="mouse" />
      <rect x="21" y="7" width="10" height="17" rx="5" :class="held('middle') || held('wheel') ? 'held' : 'wheel'" />
      <path v-if="held('wheel')" d="m20 1 6-6 6 6M20 30l6 6 6-6" class="turn" />
      <g v-for="({ key, width }, i) in caps" :key="i" :transform="`translate(26 ${86 + i * 34})`">
        <rect :x="-width / 2" y="-15" :width="width" height="28" rx="5" class="key" />
        <text y="5" class="label">{{ key }}</text>
      </g>
      <text v-for="(name, i) in kinds" :key="name" x="26" :y="90 + 20 * i" class="label">✓ {{ name }}</text>
      <g v-if="!caps.length && sample.length" transform="translate(12 78)"><Shapes :shapes="sample" /></g>
    </g>
    <circle cx="15" cy="15" r="13" class="number" /><text x="15" y="21" class="label number">{{ number }}</text>
    <g v-if="picture.drawing" class="drawing"><rect x="32" y="3" width="50" height="24" rx="5" /><text x="57" y="21" class="label">{{ picture.drawing === "end" ? "End" : "Start" }}</text></g>
    <text v-if="picture.leftOut" :x="box.width / 2" :y="box.height - 14" class="label">✓ Leave out of answer</text>
  </svg>
</template>
