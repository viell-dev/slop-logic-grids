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
    <path v-else-if="name === 'close'" d="m6 6 12 12M18 6 6 18" />
  </svg>
</template>
