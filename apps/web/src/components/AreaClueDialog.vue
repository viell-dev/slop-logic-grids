<script setup lang="ts">
import { computed, nextTick, onMounted, ref, useId } from "vue";
import AppIcon from "./AppIcon.vue";
import "./board-areas.css";

const props = defineProps<{
  /** The cell's coordinate, such as `B2`. */
  cell: string;
  /** The size the cell already gives, or `null` for a new clue. */
  size: number | null;
  /** A size to offer for a new clue, such as the global region size. */
  suggested: number | null;
  /** How many active cells the board has, which no region can exceed. */
  active: number;
  min: number;
  max: number;
}>();
const emit = defineEmits<{ save: [size: number]; remove: []; cancel: [] }>();

const id = useId();
const dialog = ref<HTMLDialogElement | null>(null);
const input = ref<HTMLInputElement | null>(null);
const text = ref(String(props.size ?? props.suggested ?? ""));
/** Set when the author tried to save a value that cannot be read, which stresses the field. */
const refused = ref(false);

type Parsed = { ok: true; size: number } | { ok: false; message: string };

const parsed = computed<Parsed>(() => {
  const value = text.value.trim();
  if (value === "") return { ok: false, message: `Type a size from ${props.min} to ${props.max}.` };
  if (!/^\d+$/.test(value)) return { ok: false, message: "Type a whole number of cells." };
  const size = Number(value);
  if (size < props.min || size > props.max) return { ok: false, message: `Sizes go from ${props.min} to ${props.max}.` };
  return { ok: true, size };
});

/** A size the board cannot hold is still saved, so the warning explains why no answer will exist. */
const status = computed<{ tone: "ok" | "warn" | "bad"; text: string }>(() => {
  const value = parsed.value;
  if (!value.ok) return { tone: refused.value ? "bad" : "warn", text: value.message };
  if (value.size > props.active) {
    return { tone: "warn", text: `The board has only ${props.active} active cells, so no answer can satisfy this.` };
  }
  return {
    tone: "ok",
    text: `The region containing ${props.cell} has ${value.size === 1 ? "only this cell" : `${value.size} cells, ${props.cell} included`}.`,
  };
});

function step(delta: number): void {
  const value = parsed.value;
  const base = value.ok ? value.size : (props.size ?? props.suggested ?? props.min - delta);
  text.value = String(Math.min(props.max, Math.max(props.min, base + delta)));
  refused.value = false;
}

function onInput(event: Event): void {
  text.value = (event.target as HTMLInputElement).value;
  refused.value = false;
}

/** The arrow keys step the size, as in the other number controls. */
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
  // Closing first returns focus to the cell that opened the dialog.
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
  finish(() => emit("save", value.size));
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
    class="confirm area-editor"
    :aria-labelledby="`${id}-title`"
    :aria-describedby="`${id}-help`"
    data-testid="area-editor"
    @close="cancel"
  >
    <h2 :id="`${id}-title`" class="confirm__title"><AppIcon name="area" /> Area size at {{ cell }}</h2>
    <p :id="`${id}-help`" class="hint area-editor__help">
      The number counts every active cell in the region that contains {{ cell }}, including {{ cell }} itself. Holes
      count for nothing. Color clues on the cell stay as they are.
    </p>
    <form class="area-editor__form" novalidate @submit.prevent="save">
      <label :for="`${id}-size`" class="area-editor__label">Cells in the region</label>
      <div class="area-editor__field">
        <button
          type="button"
          class="stepper__button"
          aria-label="One cell fewer"
          :disabled="parsed.ok && parsed.size <= min"
          @click="step(-1)"
        >
          −
        </button>
        <input
          :id="`${id}-size`"
          ref="input"
          class="area-editor__input tabular"
          type="text"
          inputmode="numeric"
          enterkeyhint="done"
          autocomplete="off"
          spellcheck="false"
          :value="text"
          :aria-invalid="(refused && !parsed.ok) || undefined"
          :aria-describedby="`${id}-status`"
          data-testid="area-input"
          @input="onInput"
          @keydown="onKeydown"
        />
        <button
          type="button"
          class="stepper__button"
          aria-label="One cell more"
          :disabled="parsed.ok && parsed.size >= max"
          @click="step(1)"
        >
          +
        </button>
      </div>
      <p
        :id="`${id}-status`"
        class="area-editor__status"
        :data-state="status.tone"
        :role="status.tone === 'bad' ? 'alert' : undefined"
        data-testid="area-status"
      >
        <AppIcon v-if="status.tone !== 'ok'" name="alert" />
        {{ status.text }}
      </p>
      <div class="confirm__actions area-editor__actions">
        <button
          v-if="size !== null"
          type="button"
          class="button button--quiet area-editor__remove"
          data-testid="remove-area"
          @click="remove"
        >
          <AppIcon name="erase" /> Remove
        </button>
        <button type="button" class="button button--quiet" @click="cancel">Cancel</button>
        <button type="submit" class="button button--primary" data-testid="save-area" :aria-disabled="!parsed.ok">
          <AppIcon name="check" /> {{ size === null ? "Add" : "Save" }}
        </button>
      </div>
    </form>
  </dialog>
</template>
