<script setup lang="ts">
// On-screen number pad for touch and pointer entry. The shell applies the digit to the selected
// cell and returns focus to the board. In Play a puzzle with shading shows a key above the digits,
// and with notes on a short row offers the note selection.
import { computed, useId } from "vue";
import type { DigitShading } from "../engine";
import { padShadingKey } from "./pad-shading";

const props = defineProps<{
  size: number;
  values: ReadonlyMap<number, number>;
  mode: "design" | "play";
  noteMode: boolean;
  disabled?: boolean;
  /**
   * Whether the shade tool is on, for a puzzle whose shading is an answer of its own; leave it out
   * for other puzzles, which have no shade tool.
   */
  shadeTool?: boolean;
  /** The puzzle's run clues and shading rule; null or left out for an ordinary digit puzzle. */
  shading?: DigitShading | null;
  /** Whether a tap adds a cell to the note selection, or toggles it out, rather than replacing it. */
  addCells?: boolean;
  /** How many cells the note selection holds. */
  noteCount?: number;
}>();

const emit = defineEmits<{
  digit: [digit: number];
  erase: [];
  toggleNotes: [];
  toggleShade: [];
  toggleAddCells: [];
  singleNote: [];
}>();

const id = useId();
// Design shows the rule in its own settings, so only Play explains it at the keys.
const shadingKey = computed(() => (props.mode === "play" ? padShadingKey(props.shading, props.size) : null));

const digits = computed(() => {
  const { size, mode, values } = props;
  // Count every placed digit, including conflicts. Notes are separate from board values.
  const counts = Array<number>(size + 1).fill(0);
  for (const digit of values.values()) counts[digit] = (counts[digit] ?? 0) + 1;
  return Array.from({ length: size }, (_, index) => {
    const digit = index + 1;
    const count = counts[digit] ?? 0;
    const progress = count > size ? `${count} placed, ${size} expected` : `${count} of ${size} placed`;
    const key = shadingKey.value;
    const shades = key?.kind === "digits" && key.digits.has(digit);
    const hint = mode === "play" ? (shades ? `${progress}; entering it shades its cell` : progress) : undefined;
    return { digit, full: mode === "play" && count >= size, shades, hint };
  });
});
const noting = computed(() => props.mode === "play" && props.noteMode);
</script>

<template>
  <div
    class="digit-pad"
    :class="{ 'is-noting': noting, 'digit-pad--wide': size > 4 }"
    :style="{ '--n': size }"
    role="group"
    :aria-label="noting ? 'Number pad, notes' : 'Number pad'"
    :aria-describedby="shadingKey ? `${id}-shading` : undefined"
    data-testid="digit-pad"
  >
    <p
      v-if="shadingKey"
      :id="`${id}-shading`"
      class="digit-pad__legend"
      :data-kind="shadingKey.kind"
      data-testid="digit-shading-key"
    >
      <span class="digit-pad__swatch" aria-hidden="true"></span>
      <span>{{ shadingKey.text }}</span>
    </p>
    <div class="digit-pad__digits">
      <button
        v-for="{ digit, full, shades, hint } in digits"
        :key="digit"
        type="button"
        class="digit-pad__key"
        :class="{ 'is-full': full, 'is-shading': shades }"
        :title="hint"
        :aria-description="hint"
        :aria-label="noting ? `Note ${digit}` : String(digit)"
        :aria-keyshortcuts="String(digit)"
        :disabled="disabled"
        :data-testid="`digit-key-${digit}`"
        @click="emit('digit', digit)"
      >
        <span class="digit-pad__glyph">{{ digit }}</span>
      </button>
    </div>
    <div class="digit-pad__actions">
      <button
        v-if="mode === 'play'"
        type="button"
        class="digit-pad__action"
        :aria-pressed="noteMode"
        aria-keyshortcuts="N"
        :disabled="disabled"
        data-testid="digit-notes"
        @click="emit('toggleNotes')"
      >
        <svg class="digit-pad__icon" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
          <path d="M4 16l1-4 8-8 3 3-8 8-4 1z" />
          <path d="M11.5 5.5l3 3" />
        </svg>
        Notes
        <span class="digit-pad__state" aria-hidden="true">{{ noteMode ? "on" : "off" }}</span>
      </button>
      <button
        v-if="mode === 'play' && shadeTool !== undefined"
        type="button"
        class="digit-pad__action"
        :aria-pressed="shadeTool"
        aria-keyshortcuts="S"
        :title="shadeTool ? 'Shade tool on: a tap or Space marks a cell shaded, then clear, then undecided' : 'Turn on to mark cells shaded or clear'"
        :disabled="disabled"
        data-testid="digit-shade-tool"
        @click="emit('toggleShade')"
      >
        <svg class="digit-pad__icon" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
          <rect x="3" y="3" width="14" height="14" rx="1.5" />
          <path d="M3 10 10 3M3 17 17 3M10 17l7-7" />
        </svg>
        Shade
        <span class="digit-pad__state" aria-hidden="true">{{ shadeTool ? "on" : "off" }}</span>
      </button>
      <button
        type="button"
        class="digit-pad__action"
        aria-keyshortcuts="Delete Backspace 0"
        :disabled="disabled"
        data-testid="digit-erase"
        @click="emit('erase')"
      >
        <svg class="digit-pad__icon" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
          <path d="M7 4h10v12H7l-5-6z" />
          <path d="M10 8l4 4M14 8l-4 4" />
        </svg>
        Erase
      </button>
    </div>
    <div v-if="noting" class="digit-pad__selection" role="group" aria-label="Note selection">
      <button
        type="button"
        class="digit-pad__action"
        :aria-pressed="Boolean(addCells)"
        title="Tap cells to add them to the selection, or tap again to take them out; they need not touch"
        :disabled="disabled"
        data-testid="digit-add-cells"
        @click="emit('toggleAddCells')"
      >
        Add cells
      </button>
      <output class="digit-pad__count" aria-live="polite" aria-atomic="true" data-testid="digit-note-count">{{ noteCount ?? 0 }} selected</output>
      <button
        type="button"
        class="digit-pad__action"
        aria-keyshortcuts="Escape"
        title="Select only the focused cell"
        :disabled="disabled"
        data-testid="digit-single-note"
        @click="emit('singleNote')"
      >
        Single cell
      </button>
    </div>
  </div>
</template>

<style scoped src="./board-pad.css"></style>
