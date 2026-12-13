<script setup lang="ts">
/**
 * The compact strip beside a large board: fit the whole board, zoom out and in, and a pan switch
 * that turns drags into moving around the board, so nothing gets marked by accident. It reads the
 * canvas state from one shared object, so only this strip redraws while the zoom changes.
 */
import type { CanvasState } from "./boardZoom";

defineProps<{ zoom: CanvasState }>();
const emit = defineEmits<{ fit: []; zoomIn: []; zoomOut: []; pan: []; overview: [] }>();
</script>

<template>
  <div class="board-zoom" role="group" aria-label="Board view" data-testid="board-zoom" :data-zoom="zoom.percent">
    <button
      type="button"
      class="board-zoom__button"
      aria-label="Fit board"
      title="Fit the whole board in view"
      :aria-pressed="zoom.atFit ? 'true' : 'false'"
      data-testid="zoom-fit"
      @click="emit('fit')"
    >
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15" />
        <rect x="8.5" y="8.5" width="7" height="7" rx="1" />
      </svg>
    </button>
    <button
      type="button"
      class="board-zoom__button"
      aria-label="Zoom out"
      title="Zoom out"
      :aria-disabled="zoom.atFit ? 'true' : undefined"
      data-testid="zoom-out"
      @click="!zoom.atFit && emit('zoomOut')"
    >
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M6 12h12" />
      </svg>
    </button>
    <output class="board-zoom__level" aria-live="polite" :aria-label="`Zoom ${zoom.percent}%`" data-testid="zoom-level">
      {{ zoom.percent }}%
    </output>
    <button
      type="button"
      class="board-zoom__button"
      aria-label="Zoom in"
      title="Zoom in"
      :aria-disabled="zoom.atMax ? 'true' : undefined"
      data-testid="zoom-in"
      @click="!zoom.atMax && emit('zoomIn')"
    >
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M6 12h12M12 6v12" />
      </svg>
    </button>
    <span class="board-zoom__rule" aria-hidden="true" />
    <button
      type="button" class="board-zoom__button" aria-label="Board overview" aria-haspopup="dialog"
      title="Board overview – jump to an area" data-testid="zoom-overview" @click="emit('overview')"
    >
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <rect x="3" y="3" width="18" height="18" rx="2" />
        <path d="M3 9h18M3 15h18M9 3v18M15 3v18" />
        <rect x="9" y="9" width="6" height="6" fill="currentColor" />
      </svg>
    </button>
    <button
      type="button"
      class="board-zoom__button board-zoom__button--pan"
      aria-label="Pan"
      title="Pan: drag to move around the board without marking it"
      :aria-pressed="zoom.panning ? 'true' : 'false'"
      data-testid="zoom-pan"
      @click="emit('pan')"
    >
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M12 3.5v17M3.5 12h17M9.5 6 12 3.5 14.5 6M9.5 18l2.5 2.5 2.5-2.5M6 9.5 3.5 12 6 14.5M18 9.5l2.5 2.5-2.5 2.5" />
      </svg>
    </button>
  </div>
</template>
