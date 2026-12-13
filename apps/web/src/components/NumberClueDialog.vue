<script setup lang="ts">
import { computed, nextTick, onMounted, ref, useId } from "vue";
import AppIcon from "./AppIcon.vue";
import "./board-areas.css";
import type { IconName } from "./types";

/** What the dialog says about a value it can save: a plain reading, or a warning that keeps it. */
export interface NumberReading {
  tone: "ok" | "warn";
  text: string;
}

/**
 * Adds, changes or removes one numeric clue, such as a cell's area size or a side's size difference.
 * A value in range is saved even when the board cannot satisfy it; `describe` explains why. Test IDs
 * follow `testId`: `<testId>-editor`, `<testId>-input`, `<testId>-status`, `save-<testId>` and
 * `remove-<testId>`.
 */
const props = defineProps<{
  title: string;
  icon: IconName;
  /** What the number means, read when the dialog opens. */
  help: string;
  fieldLabel: string;
  /** The value the clue already has, or `null` for a new clue. */
  value: number | null;
  /** A value to offer for a new clue. */
  suggested: number | null;
  min: number;
  max: number;
  /** What the number is, such as "size", in messages about an entry that cannot be saved. */
  noun: string;
  /** The unit named when the entry is not a whole number, such as "cells". */
  unit: string;
  fewerLabel: string;
  moreLabel: string;
  describe: (value: number) => NumberReading;
  testId: string;
}>();
const emit = defineEmits<{ save: [value: number]; remove: []; cancel: [] }>();

const id = useId();
const dialog = ref<HTMLDialogElement | null>(null);
const input = ref<HTMLInputElement | null>(null);
const text = ref(String(props.value ?? props.suggested ?? ""));
/** Set when the author tried to save a value that cannot be read, which stresses the field. */
const refused = ref(false);

type Parsed = { ok: true; value: number } | { ok: false; message: string };

const parsed = computed<Parsed>(() => {
  const value = text.value.trim();
  if (value === "") return { ok: false, message: `Type a ${props.noun} from ${props.min} to ${props.max}.` };
  if (!/^\d+$/.test(value)) return { ok: false, message: `Type a whole number of ${props.unit}.` };
  const number = Number(value);
  if (number < props.min || number > props.max) {
    const nouns = `${props.noun.charAt(0).toUpperCase()}${props.noun.slice(1)}s`;
    return { ok: false, message: `${nouns} go from ${props.min} to ${props.max}.` };
  }
  return { ok: true, value: number };
});

const status = computed<{ tone: "ok" | "warn" | "bad"; text: string }>(() => {
  const value = parsed.value;
  if (!value.ok) return { tone: refused.value ? "bad" : "warn", text: value.message };
  return props.describe(value.value);
});

function step(delta: number): void {
  const value = parsed.value;
  const base = value.ok ? value.value : (props.value ?? props.suggested ?? props.min - delta);
  text.value = String(Math.min(props.max, Math.max(props.min, base + delta)));
  refused.value = false;
}

function onInput(event: Event): void {
  text.value = (event.target as HTMLInputElement).value;
  refused.value = false;
}

/** The arrow keys step the value, as in the other number controls. */
function onKeydown(event: KeyboardEvent): void {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  const delta = event.key === "ArrowUp" ? 1 : event.key === "ArrowDown" ? -1 : 0;
  if (delta === 0) return;
  event.preventDefault();
  step(delta);
}

let answered = false;

function finish(then: () => void): void {
  if (answered) return;
  answered = true;
  // Closing first returns focus to the cell or side that opened the dialog.
  dialog.value?.close();
  then();
}

function save(): void {
  const value = parsed.value;
  if (!value.ok) {
    refused.value = true;
    input.value?.focus();
    input.value?.select();
    return;
  }
  finish(() => emit("save", value.value));
}

function remove(): void {
  finish(() => emit("remove"));
}

function cancel(): void {
  finish(() => emit("cancel"));
}

// A modal dialog keeps the rest of the page inert, so the puzzle cannot change while it is open.
onMounted(async () => {
  dialog.value?.showModal();
  await nextTick();
  input.value?.focus();
  input.value?.select();
});
</script>

<template>
  <dialog
    ref="dialog"
    class="confirm clue-editor"
    :aria-labelledby="`${id}-title`"
    :aria-describedby="`${id}-help`"
    :data-testid="`${testId}-editor`"
    @cancel.prevent="cancel"
    @close="cancel"
  >
    <h2 :id="`${id}-title`" class="confirm__title"><AppIcon :name="icon" /> {{ title }}</h2>
    <p :id="`${id}-help`" class="hint clue-editor__help">{{ help }}</p>
    <form class="clue-editor__form" novalidate @submit.prevent="save">
      <label :for="`${id}-value`" class="clue-editor__label">{{ fieldLabel }}</label>
      <div class="clue-editor__field">
        <button
          type="button"
          class="stepper__button"
          :aria-label="fewerLabel"
          :disabled="parsed.ok && parsed.value <= min"
          @click="step(-1)"
        >
          −
        </button>
        <input
          :id="`${id}-value`"
          ref="input"
          class="clue-editor__input tabular"
          type="text"
          inputmode="numeric"
          enterkeyhint="done"
          autocomplete="off"
          spellcheck="false"
          :value="text"
          :aria-invalid="(refused && !parsed.ok) || undefined"
          :aria-describedby="`${id}-status`"
          :data-testid="`${testId}-input`"
          @input="onInput"
          @keydown="onKeydown"
        />
        <button
          type="button"
          class="stepper__button"
          :aria-label="moreLabel"
          :disabled="parsed.ok && parsed.value >= max"
          @click="step(1)"
        >
          +
        </button>
      </div>
      <p
        :id="`${id}-status`"
        class="clue-editor__status"
        :data-state="status.tone"
        :role="status.tone === 'bad' ? 'alert' : undefined"
        :data-testid="`${testId}-status`"
      >
        <AppIcon v-if="status.tone !== 'ok'" name="alert" />
        {{ status.text }}
      </p>
      <div class="confirm__actions clue-editor__actions">
        <button
          v-if="value !== null"
          type="button"
          class="button button--quiet clue-editor__remove"
          :data-testid="`remove-${testId}`"
          @click="remove"
        >
          <AppIcon name="erase" /> Remove
        </button>
        <button type="button" class="button button--quiet" @click="cancel">Cancel</button>
        <button type="submit" class="button button--primary" :data-testid="`save-${testId}`" :aria-disabled="!parsed.ok">
          <AppIcon name="check" /> {{ value === null ? "Add" : "Save" }}
        </button>
      </div>
    </form>
  </dialog>
</template>
