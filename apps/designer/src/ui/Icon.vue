<script setup lang="ts">
import { computed } from "vue";

/** Icons on a 24 × 24 field, drawn as strokes. A second list is filled. */
const ICONS = {
  new: ["M6 3h8l4 4v14H6zM14 3v4h4M12 11v6M9 14h6"],
  open: ["M3 19V5h6l2 2h8v3M3 19l3-9h16l-3 9z"],
  save: ["M12 4v11M7 11l5 5 5-5M4 20h16"],
  export: ["M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 4M15.500 9h.01"],
  undo: ["M8 5 4 9l4 4M4 9h10a5 5 0 0 1 0 10h-4"],
  redo: ["m16 5 4 4-4 4M20 9H10a5 5 0 0 0 0 10h4"],
  minus: ["M5 12h14"],
  plus: ["M12 5v14M5 12h14"],
  fit: ["M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"],
  home: ["m3 12 9-8 9 8M6 10v10h12V10"],
  help: ["M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M9.5 9.5a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.1.9-1.1 1.8M12 16.7v.3"],
  close: ["m6 6 12 12M18 6 6 18"],
  select: ["M6 3v16l4.500-4 2.700 6 2.800-1.300-2.700-5.700H19z", "M6 3v16l4.500-4 2.700 6 2.800-1.300-2.700-5.700H19z"],
  alike: ["M4 10.500a6.500 6.500 0 1 0 13 0 6.500 6.500 0 1 0-13 0M15.500 15.500 21 21"],
  duplicate: ["M9 9h11v11H9z", "M4 4h11v3H7v8H4z"],
  forward: ["M4 4h11v11H4z", "M9 9h11v11H9z"],
  back: ["M9 9h11v11H9z", "M4 4h11v11H4z"],
  delete: ["M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10.500 11v5M13.500 11v5"],
  edit: ["M4 20v-4L15 5l4 4L8 20zM13 7l4 4"],
  text: ["M5 7V5h14v2M12 5v14M9 19h6"],
  symbol: ["M7.5 4a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7M16.5 4l3.5 6.5h-7zM4 14h7v7H4zM14 14l6 6M20 14l-6 6"],
  fill: ["M4 4h16v16H4z", "M4 4h8v8H4zM12 12h8v8h-8z"],
  border: ["M4 20h8v-8h8V4M4 4h.01M12 4h.01M4 12h.01M20 20h.01"],
  line: ["M9 15 14 10h6V4", "M3.5 17.5a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0"],
  area: ["M4 4h3M10 4h4v3M14 10v3h3M20 13v3M20 19v1h-3M14 20h-3M8 20H4v-3M4 14v-3M4 8V4", "M6 6h3v3H6z"],
  eraser: ["M8.500 19 4 14.500a1.500 1.500 0 0 1 0-2.100L12.400 4a1.500 1.500 0 0 1 2.100 0l5.500 5.500a1.500 1.500 0 0 1 0 2.100L12.600 19zM5 19h15M8.500 8l7.500 7.500", "M8.500 8 4 12.400a1.500 1.500 0 0 0 0 2.100L8.500 19h4.100L16 15.500z"],
  look: ["M4 4h13v5H4zM17 6.500h3V12h-9v3", "M9 15h4v6H9z"],
  bold: ["M8 5h5.500a3.500 3.500 0 0 1 0 7H8zM8 12h6.500a3.500 3.500 0 0 1 0 7H8zM9.500 5v14"],
  italics: ["M10 5h7M7 19h7M14 5l-4 14"],
  bullets: ["M10 6h10M10 12h10M10 18h10M5 6h.01M5 12h.01M5 18h.01"],
  numbers: ["M11 6h9M11 12h9M11 18h9M4 4.500 5.500 4v5M4 14.500c.5-1.500 3-1.200 2.700.4-.2 1-2.700 2.600-2.700 3.600h3"],
  toolset: ["M10 6h10M10 12h10M10 18h10", "M4 5h3v3H4zM4 11h3v3H4zM4 17h3v3H4z"],
  pipette: ["M13.5 7.5l3 3M15 9l-8.5 8.5-3 1 1-3L13 7", "M13.5 6.5l3-3a2.1 2.1 0 0 1 3 3l-3 3z"],
  grid: ["M4 4h16v16H4zM4 12h16M12 4v16", "M12 12h8v8h-8z"],
  squares: ["M4 4h16v16H4zM4 12h16M12 4v16"],
  triangles: ["M12 4 3 20h18zM7.5 12h9L12 20z"],
  start: ["M5 5h14v14H5z"],
  play: ["M7 4v16l13-8z", "M7 4v16l13-8z"],
  restart: ["M4 10a8 8 0 1 1 1 7M4 4v6h6"],
  check: ["m4 12 5 5L20 6"],
  warning: ["M12 4 2.500 20h19zM12 10v4.500M12 17.300v.01"],
  end: ["M5 5h14v14H5zM5 13l8-8M6 19 19 6M12 19l7-7"],
  hand: ["M8 12V6a1.5 1.5 0 0 1 3 0V5a1.5 1.5 0 0 1 3 0v1a1.5 1.5 0 0 1 3 0v2a1.5 1.5 0 0 1 3 0v6a7 7 0 0 1-7 7h-1a7 7 0 0 1-6-3.4L3.600 14a1.500 1.500 0 0 1 2.600-1.500L8 14.500M11 6v5M14 6v5M17 8v3"],
} satisfies Record<string, [stroke: string, fill?: string]>;

export type IconName = keyof typeof ICONS;
const props = defineProps<{ name: IconName }>();
const paths = computed((): [string, string?] => ICONS[props.name]);
</script>

<template>
  <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
    <path v-if="paths[1]" :d="paths[1]" fill="currentColor" />
    <path :d="paths[0]" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
</template>
