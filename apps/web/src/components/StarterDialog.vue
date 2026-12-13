<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from "vue";
import { isDigitPuzzle, type DigitPuzzle, type PuzzleDocument } from "../engine";
import { useWorkspace } from "../composables/useWorkspace";
import { addDigits, EXAMPLES, STARTERS, type Layout, type Starter } from "../model/starters";
import BoardSizeFields from "./BoardSizeFields.vue";
import { validSize, type BoardSize } from "./boardSize";

const props = defineProps<{ copy: DigitPuzzle | null }>();
const emit = defineEmits<{ start: [puzzle: PuzzleDocument, layout: Layout]; cancel: [] }>();
const workspace = useWorkspace();
const dialog = ref<HTMLDialogElement | null>(null);
const sections = [
  { title: "Starting rules", choices: STARTERS },
  { title: "Worked examples", choices: EXAMPLES },
];
const selected = shallowRef<Starter>(STARTERS[0]!);
const custom = ref<BoardSize | null>(null);
const includeDigits = ref(false);
const flexible = computed(() => STARTERS.includes(selected.value) && selected.value.layout !== "digits");
const initial = computed(() => selected.value.create());
const size = computed<BoardSize>({
  get: () => custom.value ?? { width: initial.value.width, height: initial.value.height },
  set: (value) => { custom.value = value; },
});
const puzzle = computed(() => {
  if (props.copy) return props.copy;
  if (!flexible.value) return initial.value;
  if (!validSize(size.value)) return null;
  return selected.value.create(size.value.width, size.value.height);
});
const withDigits = computed(() => {
  const p = puzzle.value;
  return p && !isDigitPuzzle(p) && selected.value.id === "picture" ? addDigits(p).puzzle : undefined;
});
const design = computed(() => includeDigits.value && withDigits.value ? withDigits.value : puzzle.value);
const destination = computed(() => workspace.titles[design.value && isDigitPuzzle(design.value) ? "digits" : "grid"]);
onMounted(() => dialog.value?.showModal());

function finish(start: boolean): void {
  const next = design.value;
  if (start && !next) return;
  dialog.value?.close();
  if (start && next) emit("start", next, props.copy ? "runs" : selected.value.layout);
  else emit("cancel");
}
</script>

<template>
  <dialog
    ref="dialog"
    class="confirm starter"
    data-testid="starter-dialog"
    aria-labelledby="starter-title"
    aria-describedby="starter-draft"
    @cancel.prevent="finish(false)"
    @keydown.stop
  >
    <h2 id="starter-title" class="confirm__title">{{ copy ? "Add digits to a copy" : "New puzzle" }}</h2>
    <p v-if="copy">
      The copy keeps the run clues and adds digits 1 to {{ copy.width }} with
      {{ copy.rules.boxes?.width }} × {{ copy.rules.boxes?.height }} boxes. The two answers start
      out independent. Edit the runs to link shading to digits. Your original draft and play marks stay in place.
    </p>
    <div v-else class="starter__options">
      <BoardSizeFields v-if="flexible" v-model="size" />
      <p v-else class="hint">{{ selected.name }} uses a {{ initial.width }} × {{ initial.height }} board.</p>
      <div v-for="section in sections" :key="section.title">
        <h3>{{ section.title }}</h3>
        <div class="starter__choices">
          <label v-for="item in section.choices" :key="item.id">
            <input v-model="selected" type="radio" name="starter" :value="item" :data-testid="`starter-${item.id}`"
              @change="includeDigits = false" />
            <span><strong>{{ item.name }}</strong><small>{{ item.detail }}</small></span>
          </label>
        </div>
        <label v-if="section.choices === STARTERS && withDigits" class="starter__digits">
          <input v-model="includeDigits" type="checkbox" data-testid="starter-add-digits" />
          Add digits 1 to {{ withDigits.width }} and {{ withDigits.rules.boxes?.width }} × {{ withDigits.rules.boxes?.height }} boxes
        </label>
      </div>
    </div>
    <p id="starter-draft" class="hint" role="status">
      <template v-if="design">
        <strong>{{ design.width }} × {{ design.height }}</strong> · Replaces “{{ destination }}”.
        Undo in Design restores it until you reload. Save a file to keep it.
      </template>
      <template v-else>Enter a valid board size to continue.</template>
    </p>
    <div class="confirm__actions">
      <button type="button" class="button button--quiet" @click="finish(false)">Cancel</button>
      <button type="button" class="button button--primary" data-testid="start-puzzle" :disabled="!design" @click="finish(true)">
        {{ copy ? "Create copy" : "Start designing" }}
      </button>
    </div>
  </dialog>
</template>

<style scoped>
.starter {
  inline-size: min(660px, calc(100vw - 24px));
  overflow-wrap: anywhere;
}

.starter h3 {
  font-size: 0.94rem;
  margin-block: 1em 0.45em;
}

.starter__choices {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
  gap: 6px;
}

.starter__choices label {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px;
  border: 1px solid var(--hairline);
  border-radius: var(--radius-small);
  cursor: pointer;
}

.starter__choices label:has(:checked) {
  border-color: var(--blue);
  background: var(--paper-sunk);
}

.starter__digits {
  display: flex;
  gap: 8px;
  align-items: center;
  min-block-size: 44px;
  font-weight: 600;
  cursor: pointer;
}

.starter__options input {
  margin: 0;
  accent-color: var(--blue);
}

.starter__choices small {
  display: block;
  color: var(--muted);
}

#starter-draft {
  display: block;
  margin-block: 16px;
}

/* Keep the destination and actions visible when the list is taller than a phone. */
@media (min-height: 580px) {
  .starter[open] {
    display: flex;
    flex-direction: column;
    max-block-size: calc(100dvh - 32px);
  }

  .starter__options {
    overflow-y: auto;
    padding: 3px;
    scroll-padding-block: 12px;
  }

  .starter .confirm__actions {
    margin-block-start: 0;
  }
}

@media (max-width: 520px) {
  .starter {
    padding: 14px;
  }

  .starter h3 {
    margin-block: 0.65em 0.35em;
  }

  .starter__choices label {
    padding-block: 6px;
  }

  #starter-draft {
    margin-block: 10px;
  }
}
</style>
