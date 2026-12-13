<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from "vue";
import AppIcon from "./AppIcon.vue";
import "./author-hints.css";
import {
  hidePages,
  NO_PROGRESS,
  remainingText,
  revealNext,
  sameHints,
  showPages,
  turnPage,
  type HintProgress,
} from "./authorHints";

/**
 * The author's written hints in Play, revealed one page at a time. A page's text enters the page only
 * once the player reveals it. Progress lasts while the component stays mounted, so marks, checks and
 * resizing keep it, and starts over when the hints' text or order changes. Mount it only when there
 * are hints, as a sibling of the other `panel-section`s in the Play panel.
 */
const props = defineProps<{ hints: readonly string[] }>();

const id = useId();
const progress = ref<HintProgress>(NO_PROGRESS);
const total = computed(() => props.hints.length);
const page = computed(() => progress.value.page);
const shown = computed(() => (page.value === null ? null : (props.hints[page.value] ?? null)));
const remaining = computed(() => remainingText(total.value, progress.value.revealed));
const unread = computed(() => total.value - progress.value.revealed);

// A new array with the same text, as a parent re-render may pass, keeps the player's place.
watch(
  () => [...props.hints],
  (now, before) => {
    if (!sameHints(now, before)) progress.value = NO_PROGRESS;
  },
);

const revealButton = ref<HTMLButtonElement | null>(null);
const showButton = ref<HTMLButtonElement | null>(null);
const pageRegion = ref<HTMLElement | null>(null);

/**
 * The second press of a double click or tap would reveal the page after the one just opened, and so
 * would a held Enter key's repeats. Both are ignored; a deliberate later press reveals as usual.
 */
async function reveal(event: MouseEvent): Promise<void> {
  if (event.detail > 1 || unread.value === 0) return;
  progress.value = revealNext(progress.value, total.value);
  await nextTick();
  // The button stays while more pages wait; after the last reveal it goes, so focus moves to the page.
  if (revealButton.value === null) pageRegion.value?.focus();
}

function ignoreRepeat(event: KeyboardEvent): void {
  if (event.repeat) event.preventDefault();
}

function turn(step: -1 | 1): void {
  progress.value = turnPage(progress.value, step);
}

async function hide(): Promise<void> {
  progress.value = hidePages(progress.value);
  await nextTick();
  (showButton.value ?? revealButton.value)?.focus();
}

async function show(): Promise<void> {
  progress.value = showPages(progress.value);
  await nextTick();
  pageRegion.value?.focus();
}
</script>

<template>
  <section class="panel-section author-hints" :aria-labelledby="`${id}-title`" data-testid="author-hints">
    <div class="panel-section__head">
      <h2 :id="`${id}-title`" class="panel-section__title">Author hints</h2>
      <span class="author-hints__count tabular" role="status" data-testid="author-hints-remaining">{{ remaining }}</span>
    </div>
    <p class="hint">
      <AppIcon name="info" />
      <span>Advice written by the puzzle's author, one page at a time. The solver does not check it.</span>
    </p>

    <!-- Mount the live region before the first reveal, with no hidden page text in the DOM. -->
    <div aria-live="polite" aria-atomic="true" :class="{ 'visually-hidden': page === null }">
      <div
        v-if="page !== null && shown !== null"
        :id="`${id}-page`"
        ref="pageRegion"
        class="author-hints__page"
        tabindex="-1"
        role="group"
        :aria-labelledby="`${id}-page-title`"
        data-testid="author-hint-page"
      >
        <p :id="`${id}-page-title`" class="author-hints__page-title tabular">Hint {{ page + 1 }} of {{ total }}</p>
        <p class="author-hint-text" data-testid="author-hint-text">{{ shown }}</p>
      </div>
    </div>

    <div class="author-hints__controls">
      <div v-if="page !== null" class="author-hints__pager" role="group" aria-label="Revealed hints">
        <button
          type="button"
          class="button button--quiet author-hints__turn"
          :aria-disabled="page <= 0"
          :aria-controls="`${id}-page`"
          data-testid="author-hint-earlier"
          @click="turn(-1)"
        >
          <span aria-hidden="true">‹</span> Earlier
        </button>
        <button
          type="button"
          class="button button--quiet author-hints__turn"
          :aria-disabled="page >= progress.revealed - 1"
          :aria-controls="`${id}-page`"
          data-testid="author-hint-later"
          @click="turn(1)"
        >
          Later <span aria-hidden="true">›</span>
        </button>
        <button type="button" class="button button--quiet" data-testid="hide-author-hints" @click="hide">
          Hide
        </button>
      </div>
      <button
        v-else-if="progress.revealed > 0"
        ref="showButton"
        type="button"
        class="button button--quiet"
        data-testid="show-author-hints"
        @click="show"
      >
        Show {{ progress.revealed === 1 ? "revealed hint" : `${progress.revealed} revealed hints` }}
      </button>
      <button
        v-if="unread > 0"
        ref="revealButton"
        type="button"
        class="button author-hints__reveal"
        data-testid="reveal-author-hint"
        @click="reveal"
        @keydown="ignoreRepeat"
      >
        <AppIcon name="spark" /> Reveal hint {{ progress.revealed + 1 }} of {{ total }}
      </button>
    </div>
  </section>
</template>
