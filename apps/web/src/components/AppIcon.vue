<script setup lang="ts">
import type { IconName } from "./types";

defineProps<{ name: IconName }>();
</script>

<template>
  <svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <circle v-if="name === 'blue'" cx="12" cy="12" r="7" class="icon__fill-blue" />
    <path v-else-if="name === 'yellow'" d="M12 3.5 20.5 12 12 20.5 3.5 12Z" class="icon__fill-yellow" />
    <g v-else-if="name === 'cut'">
      <rect x="4" y="4" width="16" height="16" rx="3" stroke-dasharray="3 2.5" />
      <path d="M8 16 16 8M10 16l6-6M8 14l6-6" />
    </g>
    <g v-else-if="name === 'erase'">
      <path d="m7 17 9.5-9.5a2 2 0 0 1 2.8 0l.2.2a2 2 0 0 1 0 2.8L13 17Z" />
      <path d="M7 17h13M7 17l-2.6-2.6a2 2 0 0 1 0-2.8L8.5 7.5" />
    </g>
    <g v-else-if="name === 'side'">
      <rect x="3.5" y="5" width="17" height="14" rx="2" />
      <path d="M12 3v18" class="icon__heavy" />
    </g>
    <g v-else-if="name === 'same'">
      <circle cx="12" cy="12" r="8.5" />
      <path d="M8.5 10h7M8.5 14h7" />
    </g>
    <g v-else-if="name === 'different'">
      <circle cx="12" cy="12" r="8.5" class="icon__solid" />
      <path d="M8.5 10h7M8.5 14h7M13.6 6.8l-3.2 10.4" class="icon__knockout" />
    </g>
    <g v-else-if="name === 'clear-side'">
      <path d="M8 3v18" stroke-dasharray="2.5 3.5" />
      <path d="m13.5 9 6 6m0-6-6 6" />
    </g>
    <g v-else-if="name === 'mode-colors'">
      <circle cx="8" cy="12" r="4.6" class="icon__fill-blue" />
      <path d="M16.5 7.3 21.2 12l-4.7 4.7L11.8 12Z" class="icon__fill-yellow" />
    </g>
    <g v-else-if="name === 'mode-borders'">
      <rect x="3.5" y="3.5" width="17" height="17" rx="2" />
      <path d="M3.5 12H12v8.5" class="icon__heavy" />
    </g>
    <g v-else-if="name === 'mode-both'">
      <rect x="3.5" y="3.5" width="17" height="17" rx="2" />
      <path d="M12 3.5v17" class="icon__heavy" />
      <circle cx="7.7" cy="12" r="2.4" class="icon__fill-blue" />
      <path d="m16.3 9.3 2.7 2.7-2.7 2.7-2.7-2.7Z" class="icon__fill-yellow" />
    </g>
    <path v-else-if="name === 'undo'" d="M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
    <path v-else-if="name === 'redo'" d="m15 14 5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
    <g v-else-if="name === 'open-file'">
      <path d="M4 19V6a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v2" />
      <path d="M4 19 7 11h15l-3 8Z" />
    </g>
    <g v-else-if="name === 'save-file'">
      <path d="M12 4v11M7.5 10.5 12 15l4.5-4.5" />
      <path d="M5 19h14" />
    </g>
    <g v-else-if="name === 'search'">
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4 4" />
    </g>
    <path v-else-if="name === 'check'" d="m5 12.5 4.5 4.5L19 7.5" />
    <g v-else-if="name === 'alert'">
      <path d="M12 4 21 19.5H3Z" />
      <path d="M12 10v4.5M12 17.2v.1" />
    </g>
    <g v-else-if="name === 'info'">
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 11v5.5M12 7.8v.1" />
    </g>
    <rect v-else-if="name === 'stop'" x="7" y="7" width="10" height="10" rx="2" />
    <g v-else-if="name === 'reset'">
      <path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 9" />
      <path d="M4.5 4.5V9H9" />
    </g>
    <g v-else-if="name === 'blank'">
      <rect x="4" y="4" width="16" height="16" rx="2" />
      <path d="M4 12h16M12 4v16" />
    </g>
    <path v-else-if="name === 'spark'" d="M12 3v5M12 16v5M3 12h5M16 12h5M6 6l3 3M15 15l3 3M18 6l-3 3M9 15l-3 3" />
    <g v-else-if="name === 'keyboard'">
      <rect x="3" y="6" width="18" height="12" rx="2" />
      <path d="M7 10h.01M11 10h.01M15 10h.01M8 14h8" />
    </g>
    <path v-else-if="name === 'shape'" d="M4.5 4.5h6v9h9v6h-15Z" />
    <path v-else-if="name === 'close'" d="m6 6 12 12M18 6 6 18" />
    <rect v-else-if="name === 'ink'" x="4.5" y="4.5" width="15" height="15" rx="2" class="icon__fill-ink" />
    <g v-else-if="name === 'background'">
      <rect x="4.5" y="4.5" width="15" height="15" rx="2" class="icon__fill-paper" />
      <path d="m9 9 6 6m0-6-6 6" class="icon__on-paper" />
    </g>
    <g v-else-if="name === 'runs'">
      <path d="M9.5 4.5h10v15h-10Z" />
      <path d="M12 8h5M12 12h2M12 16h5" class="icon__heavy" />
      <path d="M3.5 8h2M3.5 12h2M3.5 16h2" />
    </g>
    <g v-else-if="name === 'difference'">
      <path d="M12 3v18" stroke-dasharray="2.5 3" />
      <path d="M5 12h14M5 12l3-3M5 12l3 3M19 12l-3-3M19 12l-3 3" class="icon__heavy" />
    </g>
    <g v-else-if="name === 'count'">
      <path d="M4 19.5 9 9.5l5 6 6-11" />
      <path d="M7.5 3.5v5M5 6h5" class="icon__heavy" />
    </g>
    <g v-else-if="name === 'chain'">
      <path d="M3.5 19.5h6v-14h11" />
      <path d="M13.5 10.5h6M13.5 14.5h6" class="icon__heavy" />
    </g>
    <g v-else-if="name === 'area'">
      <path d="M4.5 4.5h9v6h6v9h-15Z" />
      <path d="M8.5 9.5h4l-2 2.6a2.2 2.2 0 1 1-2.3 3.1" class="icon__heavy" />
    </g>
  </svg>
</template>
