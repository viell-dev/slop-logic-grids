<script setup lang="ts">
export type IconName =
  | "select"
  | "text"
  | "fill"
  | "border"
  | "region"
  | "falling"
  | "rising"
  | "grid"
  | "hand"
  | "new"
  | "open"
  | "save"
  | "undo"
  | "redo"
  | "minus"
  | "plus"
  | "fit"
  | "home"
  | "copy"
  | "trash";

withDefaults(defineProps<{ name: IconName; size?: number }>(), { size: 18 });

/** 20×20 stroke drawings; every path inherits `currentColor`. */
const paths: Record<IconName, string[]> = {
  select: ["M5 3.5 15 9.6l-4.4 1.1-2.2 4.4L5 3.5Z"],
  text: ["M4.5 5V3.75h11V5", "M10 3.75v12.5", "M7.5 16.25h5"],
  fill: ["M3.5 3.5h13v13h-13z", "M3.5 10h13M10 3.5v13"],
  border: ["M3.5 3.5h13v13h-13z", "M10 3.5v13"],
  region: ["M3.5 3.5H10V10h6.5v6.5h-13z"],
  falling: ["M3.5 3.5h13v13h-13z", "M3.5 3.5l13 13"],
  rising: ["M3.5 3.5h13v13h-13z", "M3.5 16.5l13-13"],
  grid: ["M3.5 3.5H10V10h6.5v6.5h-13z", "M3.5 10H10v6.5", "M14 3.5v5M11.5 6h5"],
  hand: [
    "M7 10.5V5a1.25 1.25 0 0 1 2.5 0v4.5",
    "M9.5 9V3.75a1.25 1.25 0 0 1 2.5 0V9",
    "M12 9V5a1.25 1.25 0 0 1 2.5 0v6.5a5 5 0 0 1-5 5H9a4.5 4.5 0 0 1-3.6-1.8L3.6 12.3a1.2 1.2 0 0 1 1.8-1.6L7 12.25",
  ],
  new: ["M11.5 2.75H5.25v14.5h9.5V6z", "M11.5 2.75V6h3.25", "M10 9v5M7.5 11.5h5"],
  open: ["M2.75 5.25v10h14.5v-8.5H9.5L8 5.25z", "M2.75 8.5h14.5"],
  save: ["M10 3v9.5", "M6.25 8.75 10 12.5l3.75-3.75", "M3.75 13.5v3h12.5v-3"],
  undo: ["M7 4.25 3.75 7.5 7 10.75", "M3.75 7.5h7.75a4.25 4.25 0 0 1 0 8.5H8.5"],
  redo: ["M13 4.25 16.25 7.5 13 10.75", "M16.25 7.5H8.5a4.25 4.25 0 0 0 0 8.5h3"],
  minus: ["M5 10h10"],
  plus: ["M5 10h10M10 5v10"],
  fit: ["M3.5 7.5v-4h4M12.5 3.5h4v4M16.5 12.5v4h-4M7.5 16.5h-4v-4"],
  home: ["M3 9.75 10 3.5l7 6.25", "M5 8.25v8h10v-8", "M8.5 16.25v-4h3v4"],
  copy: ["M7.25 7.25h9v9h-9z", "M12.75 7.25v-3.5h-9v9h3.5"],
  trash: ["M3.75 5.5h12.5", "M8 5.5V3.75h4V5.5", "M5.25 5.5l.75 10.75h8l.75-10.75", "M8.5 8.5v5M11.5 8.5v5"],
};
</script>

<template>
  <svg
    class="icon"
    :width="size"
    :height="size"
    viewBox="0 0 20 20"
    fill="none"
    stroke="currentColor"
    stroke-width="1.5"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <!-- The region outline is dashed like a region on the paper, with a dash centred on every corner. -->
    <path
      v-for="(d, i) in paths[name]"
      :key="i"
      :d="d"
      :stroke-dasharray="name === 'region' ? '3 3.5' : undefined"
      :stroke-dashoffset="name === 'region' ? 1.5 : undefined"
    />
    <rect v-if="name === 'border'" x="8.5" y="3.5" width="3" height="13" fill="currentColor" stroke="none" />
    <path v-if="name === 'fill'" d="M3.5 3.5H10V10H3.5z" fill="currentColor" stroke="none" />
  </svg>
</template>
