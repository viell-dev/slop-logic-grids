<script setup lang="ts">
// The reason for the last hint, or why none was given. A placed step leads with its digit and cell
// so a player can find it on the board, then gives the engine's explanation unchanged.
import { computed } from "vue";
import AppIcon from "../components/AppIcon.vue";
import { NO_HINT_VIEWS, TECHNIQUE_LABELS, type HintState } from "./hint";

const props = defineProps<{
  state: HintState;
  /** The coordinate name of a cell, such as D1. */
  cellName: (cell: number) => string;
}>();
const emit = defineEmits<{ show: [cell: number] }>();

const none = computed(() => (props.state.phase === "none" ? NO_HINT_VIEWS[props.state.reason] : null));
</script>

<template>
  <p v-if="state.phase === 'running'" class="verdict verdict--busy" data-hint="running">
    <span class="spinner" aria-hidden="true" />
    <span><strong>Finding a hint…</strong></span>
  </p>
  <div
    v-else-if="state.phase === 'placed'"
    class="verdict digit-hint"
    data-hint="placed"
    :data-cell="state.cell"
    :data-digit="state.digit"
    :data-technique="state.technique"
  >
    <span class="digit-hint__digit tabular" aria-hidden="true">{{ state.digit }}</span>
    <div class="digit-hint__body">
      <p class="digit-hint__title">
        <strong>{{ state.digit }} goes in {{ cellName(state.cell) }}.</strong>
      </p>
      <p class="digit-hint__technique">{{ TECHNIQUE_LABELS[state.technique] }}</p>
    </div>
    <a
      href="#digit-board-frame"
      class="digit-hint__show"
      @click.prevent="emit('show', state.cell)"
    >Show {{ cellName(state.cell) }}</a>
    <p class="digit-hint__why" data-testid="digit-hint-reason">{{ state.message }}</p>
  </div>
  <p
    v-else-if="state.phase === 'none' && none"
    class="verdict digit-hint--none"
    :class="`verdict--${none.tone}`"
    data-hint="none"
    :data-reason="state.reason"
  >
    <AppIcon :name="none.tone === 'good' ? 'check' : none.tone === 'neutral' ? 'info' : 'alert'" />
    <span><strong>{{ none.title }}</strong> <span class="digit-hint__why" data-testid="digit-hint-reason">{{ state.message }}</span> The board was not changed.</span>
  </p>
  <p v-else-if="state.phase === 'failed'" class="verdict verdict--error" data-hint="failed">
    <AppIcon name="alert" />
    <span><strong>Could not find a hint.</strong> {{ state.message }} The board was not changed.</span>
  </p>
</template>

<style scoped>
.digit-hint {
  --hint: var(--blue);

  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  row-gap: 8px;
  border-color: color-mix(in srgb, var(--hint) 45%, transparent);
  background: color-mix(in srgb, var(--hint) 9%, var(--paper-raised));
}

.digit-hint__digit {
  display: grid;
  flex: none;
  place-items: center;
  inline-size: 2.2em;
  block-size: 2.2em;
  border: 2px solid var(--hint);
  border-radius: var(--radius-small);
  background: var(--paper-raised);
  color: var(--hint);
  font-family: var(--font-ui);
  font-size: 1.15rem;
  font-weight: 700;
  line-height: 1;
}

.digit-hint__body {
  display: grid;
  min-inline-size: 0;
}

.digit-hint__why,
.digit-hint__body p {
  margin: 0;
}

.digit-hint__title {
  font-size: 1rem;
}

.digit-hint__technique {
  color: var(--muted);
  font-size: 0.85rem;
}

.digit-hint__show {
  display: grid;
  align-items: center;
  min-block-size: 44px;
  color: var(--ink);
  font-weight: 600;
  text-decoration: underline var(--blue);
  text-underline-offset: 3px;
}

/* Engine explanations may use line breaks between steps of a longer argument. */
.digit-hint__why {
  grid-column: 1 / -1;
  white-space: pre-line;
  overflow-wrap: anywhere;
}

@media (forced-colors: active) {
  .digit-hint__digit {
    border-color: CanvasText;
    color: CanvasText;
  }
}
</style>
