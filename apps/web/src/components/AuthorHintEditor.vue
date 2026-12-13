<script setup lang="ts">
import { computed, nextTick, onMounted, ref, useId } from "vue";
import { authorHintProblem, MAX_AUTHOR_HINT_LENGTH, MAX_AUTHOR_HINTS } from "../engine";
import AppIcon from "./AppIcon.vue";
import AuthorHintReader from "./AuthorHintReader.vue";
import "./author-hints.css";
import { scalarLength } from "../model/geometry";
import { moveItem, plural } from "./authorHints";

/**
 * Writes, orders and previews the puzzle's author hints in a modal dialog that opens on mount. The
 * whole list is edited as a draft and emitted with `save` as one step, which may be empty to remove
 * every hint; Cancel and Escape discard the draft. `save` is emitted even when nothing changed.
 */
const props = defineProps<{ hints: readonly string[] }>();
const emit = defineEmits<{ save: [hints: string[]]; cancel: [] }>();

interface DraftHint {
  /** Keeps each page's field, and its focus and caret, with its text while pages move. */
  key: number;
  text: string;
}

const id = useId();
const dialog = ref<HTMLDialogElement | null>(null);
const list = ref<HTMLElement | null>(null);
const addButton = ref<HTMLButtonElement | null>(null);

let nextKey = 0;
const draft = ref<DraftHint[]>(props.hints.map((text) => ({ key: nextKey++, text })));
const view = ref<"write" | "preview">("write");
/** Set when the author tried to save hints that cannot be saved, which stresses their messages. */
const refused = ref(false);
/** Read out after a page is added, moved or removed, since the change may happen away from focus. */
const announcement = ref("");

const texts = computed(() => draft.value.map((hint) => hint.text));
const sentence = (text: string): string => (/[.!?]$/.test(text) ? text : `${text}.`);
const checks = computed(() =>
  draft.value.map((hint) => {
    const problem = authorHintProblem(hint.text);
    return { length: scalarLength(hint.text), problem: problem === null ? null : sentence(problem) };
  }),
);
/** A new, still empty page is not called out until the author tries to save it. */
const shownProblem = (index: number): string | null => {
  const problem = checks.value[index]?.problem ?? null;
  return problem !== null && (refused.value || draft.value[index]?.text !== "") ? problem : null;
};
const problems = computed(() =>
  checks.value.flatMap((check, index) => (check.problem === null ? [] : [{ index, problem: check.problem }])),
);
const full = computed(() => draft.value.length >= MAX_AUTHOR_HINTS);

function announce(text: string): void {
  // Clearing first lets the same message be read again when it repeats.
  announcement.value = "";
  void nextTick(() => {
    announcement.value = text;
  });
}

async function focusField(index: number, selector: string): Promise<void> {
  await nextTick();
  const item = list.value?.querySelectorAll<HTMLElement>("[data-hint-item]")[index];
  item?.querySelector<HTMLElement>(selector)?.focus();
}

function setText(index: number, event: Event): void {
  const hint = draft.value[index];
  if (hint === undefined) return;
  hint.text = (event.target as HTMLTextAreaElement).value;
}

function add(): void {
  if (full.value) return;
  draft.value = [...draft.value, { key: nextKey++, text: "" }];
  announce(`Hint ${draft.value.length} added.`);
  void focusField(draft.value.length - 1, "textarea");
}

function move(index: number, step: -1 | 1): void {
  const to = index + step;
  if (to < 0 || to >= draft.value.length) return;
  draft.value = moveItem(draft.value, index, to);
  announce(`Hint ${index + 1} moved to position ${to + 1} of ${draft.value.length}.`);
  // The pressed button travels with its page, so repeated presses keep moving the same text.
  void focusField(to, step < 0 ? "[data-move-up]" : "[data-move-down]");
}

function remove(index: number): void {
  draft.value = draft.value.filter((_, at) => at !== index);
  const left = draft.value.length;
  announce(`Hint ${index + 1} removed. ${left === 0 ? "No hints left." : `${plural(left, "hint")} left.`}`);
  if (left === 0) void nextTick(() => addButton.value?.focus());
  else void focusField(Math.min(index, left - 1), "textarea");
}

function removeAll(): void {
  draft.value = [];
  refused.value = false;
  announce("All hints removed. Save to leave the puzzle without hints, or cancel to keep them.");
  void nextTick(() => addButton.value?.focus());
}

let answered = false;

function finish(then: () => void): void {
  if (answered) return;
  answered = true;
  // Closing first returns focus to the control that opened the dialog.
  dialog.value?.close();
  then();
}

async function save(): Promise<void> {
  const first = problems.value[0];
  if (first !== undefined) {
    refused.value = true;
    view.value = "write";
    await focusField(first.index, "textarea");
    return;
  }
  finish(() => emit("save", [...texts.value]));
}

function cancel(): void {
  finish(() => emit("cancel"));
}

// A modal dialog keeps the rest of the page inert, so the puzzle cannot change while it is open.
onMounted(async () => {
  dialog.value?.showModal();
  await nextTick();
  if (draft.value.length > 0) await focusField(0, "textarea");
  else addButton.value?.focus();
});
</script>

<template>
  <dialog
    ref="dialog"
    class="confirm author-hints-editor"
    :aria-labelledby="`${id}-title`"
    :aria-describedby="`${id}-help`"
    data-testid="author-hints-editor"
    @cancel.prevent="cancel"
    @close="cancel"
  >
    <h2 :id="`${id}-title`" class="confirm__title author-hints-editor__title"><AppIcon name="info" /> Author hints</h2>
    <p :id="`${id}-help`" class="hint author-hints-editor__help">
      Players reveal one page at a time. Start with a nudge and save the details for later.
      Write up to {{ MAX_AUTHOR_HINTS }} hints of {{ MAX_AUTHOR_HINT_LENGTH }} characters each.
    </p>

    <div class="segmented segmented--two author-hints-editor__views" role="group" aria-label="Author hints view">
      <button
        type="button"
        :aria-pressed="view === 'write'"
        data-testid="author-hints-tab-write"
        @click="view = 'write'"
      >
        Write
      </button>
      <button
        type="button"
        :aria-pressed="view === 'preview'"
        data-testid="author-hints-tab-preview"
        @click="view = 'preview'"
      >
        Preview
      </button>
    </div>

    <form class="author-hints-editor__form" novalidate @submit.prevent="save">
      <div v-if="view === 'write'" class="author-hints-editor__write">
        <ol v-if="draft.length > 0" ref="list" class="author-hints-editor__list" :aria-label="plural(draft.length, 'hint')">
          <li
            v-for="(hint, index) in draft"
            :key="hint.key"
            class="author-hints-editor__item"
            :class="{ 'is-bad': refused && checks[index]?.problem }"
            data-hint-item
            data-testid="author-hint-item"
          >
            <div class="author-hints-editor__item-head">
              <label :for="`${id}-hint-${hint.key}`" class="author-hints-editor__label tabular">Hint {{ index + 1 }}</label>
              <span
                :id="`${id}-count-${hint.key}`"
                class="author-hints-editor__count tabular"
                :data-state="(checks[index]?.length ?? 0) > MAX_AUTHOR_HINT_LENGTH ? 'over' : undefined"
                data-testid="author-hint-count"
              >
                {{ checks[index]?.length ?? 0 }} / {{ MAX_AUTHOR_HINT_LENGTH }}
              </span>
              <div class="author-hints-editor__tools">
                <button
                  type="button"
                  class="icon-button icon-button--small"
                  :aria-label="`Move hint ${index + 1} earlier`"
                  :aria-disabled="index === 0"
                  data-move-up
                  data-testid="move-author-hint-up"
                  @click="move(index, -1)"
                >
                  <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5m-6 6 6-6 6 6" /></svg>
                </button>
                <button
                  type="button"
                  class="icon-button icon-button--small"
                  :aria-label="`Move hint ${index + 1} later`"
                  :aria-disabled="index === draft.length - 1"
                  data-move-down
                  data-testid="move-author-hint-down"
                  @click="move(index, 1)"
                >
                  <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14m-6-6 6 6 6-6" /></svg>
                </button>
                <button
                  type="button"
                  class="icon-button icon-button--small"
                  :aria-label="`Remove hint ${index + 1}`"
                  data-testid="remove-author-hint"
                  @click="remove(index)"
                >
                  <AppIcon name="erase" />
                </button>
              </div>
            </div>
            <textarea
              :id="`${id}-hint-${hint.key}`"
              class="author-hints-editor__input"
              rows="3"
              autocomplete="off"
              :value="hint.text"
              :aria-invalid="(refused && checks[index]?.problem !== null) || undefined"
              :aria-describedby="`${id}-count-${hint.key} ${id}-status-${hint.key}`"
              data-testid="author-hint-input"
              @input="setText(index, $event)"
            />
            <p
              :id="`${id}-status-${hint.key}`"
              class="author-hints-editor__status"
              :data-state="shownProblem(index) ? (refused ? 'bad' : 'warn') : undefined"
              data-testid="author-hint-status"
            >
              <template v-if="shownProblem(index)"><AppIcon name="alert" /> {{ shownProblem(index) }}</template>
            </p>
          </li>
        </ol>
        <p v-else class="hint author-hints-editor__empty" data-testid="author-hints-empty">
          No hints. Players will not see an Author hints section.
        </p>
        <div class="button-row author-hints-editor__list-actions">
          <button
            ref="addButton"
            type="button"
            class="button"
            :aria-disabled="full"
            :aria-describedby="full ? `${id}-full` : undefined"
            data-testid="add-author-hint"
            @click="add"
          >
            <span aria-hidden="true">+</span> Add hint
          </button>
          <button
            v-if="draft.length > 1"
            type="button"
            class="button button--quiet"
            data-testid="remove-all-author-hints"
            @click="removeAll"
          >
            <AppIcon name="erase" /> Remove all
          </button>
        </div>
        <p v-if="full" :id="`${id}-full`" class="hint" data-testid="author-hints-full">
          A puzzle holds at most {{ MAX_AUTHOR_HINTS }} hints.
        </p>
      </div>

      <div v-else class="author-hints-editor__preview" data-testid="author-hints-preview">
        <p class="hint">This is how players see the hints. Revealing pages here changes nothing in the puzzle.</p>
        <div v-if="draft.length > 0" class="author-hints-editor__player">
          <AuthorHintReader :hints="texts" />
        </div>
        <p v-else class="hint author-hints-editor__empty">No hints. Players will not see an Author hints section.</p>
      </div>

      <p
        v-if="refused && problems.length > 0"
        class="verdict verdict--bad author-hints-editor__problem"
        role="alert"
        data-testid="author-hints-problem"
      >
        <AppIcon name="alert" />
        <span>
          <strong>{{ problems.length === 1 ? "A hint cannot be saved yet." : `${problems.length} hints cannot be saved yet.` }}</strong>
          {{ problems.map((entry) => `Hint ${entry.index + 1}: ${entry.problem}`).join(" ") }}
        </span>
      </p>

      <p class="visually-hidden" aria-live="polite">{{ announcement }}</p>

      <div class="confirm__actions author-hints-editor__actions">
        <button type="button" class="button button--quiet" data-testid="cancel-author-hints" @click="cancel">Cancel</button>
        <button
          type="submit"
          class="button button--primary"
          :aria-disabled="refused && problems.length > 0"
          data-testid="save-author-hints"
        >
          <AppIcon name="check" /> Save hints
        </button>
      </div>
    </form>
  </dialog>
</template>
