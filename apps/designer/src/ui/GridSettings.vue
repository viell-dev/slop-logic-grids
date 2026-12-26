<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import { CLUES } from "../document/clueBlocks";
import type { ClueLook, GridLook, Ink } from "../document/design";
import { UNIT_SIZE, type Beside } from "../document/placing";
import { GAP, type GridPanel } from "../tools/grid";
import { PRESETS, presetOf } from "../tools/looks";
import ColourLine from "./ColourLine.vue";
import {
  addClues, changeClueLook, changeLook, closeClueGaps, makeRoom, mixCluePaper, mixPaper, openGap, placeGrid, removeClues, removeGrid, renameGrid, setClues, setGap, sizeCells,
  slotWords, usePreset,
  type ClueChange, type GridEdit, type GridMix,
} from "./gridEdits";
import Icon from "./Icon.vue";
import { vWritten } from "./written";

const props = defineProps<{
  grid: GridPanel;
  /** Every grid of the design, and where this one lies beside the one it is placed by. */
  grids: readonly { id: string; name: string }[];
  beside: (Beside & { name: string }) | null;
  /** The clue block that is set here, by its name in the design. Without one, or with one of another grid, the first. */
  chosen: string | null;
  own: readonly Ink[];
}>();
const emit = defineEmits<{ edit: [edit: GridEdit]; mix: [mix: GridMix]; settle: []; choose: [clues: string]; shape: [grid: string]; add: [] }>();
const look = (change: Partial<GridLook>) => emit("edit", changeLook(change));
const clueLook = (change: Partial<ClueLook>) => emit("edit", changeClueLook(change));

const LINES: readonly { lines: GridLook["lines"]; name: string }[] = [
  { lines: "none", name: "None" },
  { lines: "dotted", name: "Dotted" },
  { lines: "solid", name: "Solid" },
];
const FRAMES: readonly { frame: GridLook["frame"]; name: string; title: string }[] = [
  { frame: "none", name: "None", title: "No frame" },
  { frame: "thin", name: "Thin", title: "A thin line all round" },
  { frame: "heavy", name: "Heavy", title: "A heavy line all round" },
  { frame: "corners", name: "Corners", title: "Only the corners of the frame" },
];
const preset = computed(() => presetOf(props.grid.look, props.grid.clueLook));
const heavier = (event: Event) => Math.max(0, Math.min(99, Math.round(Number((event.target as HTMLInputElement).value)) || 0));

/** Where a new gap goes: between which lines of which direction, after the one counted from 1. */
const lines = computed(() => props.grid.lines.filter((one) => one.count > 1));
const axis = ref(lines.value[0]?.axis ?? "");
const after = ref(1);
const line = computed(() => lines.value.find((one) => one.axis === axis.value) ?? lines.value[0]);
// Another grid, or one with fewer lines, can leave the choice out of range.
watch(line, (now) => {
  if (now && now.axis !== axis.value) axis.value = now.axis;
});

const sized = (event: Event) => Number((event.target as HTMLInputElement).value);
function open(): void {
  if (!line.value) return;
  const { axis, low, count } = line.value;
  emit("edit", openGap(axis, low + Math.min(Math.max(1, Math.round(after.value) || 1), count - 1)));
}

/** Asks for an edit that can take less than was typed, and then shows in the field what there is. */
function settle(edit: GridEdit, event: Event, now: () => number | string): void {
  emit("edit", edit);
  const field = event.target as HTMLInputElement;
  void nextTick(() => { field.value = String(now()); });
}
const typed = (event: Event) => (event.target as HTMLInputElement).value;

const clues = computed(() => props.grid.clues.find(({ id }) => id === props.chosen) ?? props.grid.clues[0]);
/** Sets the clue block. A field that asked for more than it got shows what it has. */
function change(next: ClueChange, event?: Event): void {
  const { id } = clues.value!;
  const [name] = Object.keys(next) as [keyof ClueChange];
  if (event) settle(setClues(id, next), event, () => clues.value?.[name] ?? "");
  else emit("edit", setClues(id, next));
}
</script>

<template>
  <section class="grids" aria-label="Grids">
    <ul v-if="grids.length > 1">
      <li v-for="one in grids" :key="one.id">
        <button type="button" :aria-pressed="one.id === grid.id" @click="emit('shape', one.id)"><Icon name="grid" />{{ one.name }}</button>
      </li>
    </ul>
    <label>
      <span>Name</span>
      <input type="text" maxlength="60" v-written="grid.name" @change="settle(renameGrid(typed($event)), $event, () => grid.name)" />
    </label>
    <label title="1 is the usual size. The upper left corner of the grid stays where it is">
      <span>Size of a cell</span>
      <input type="number" :min="UNIT_SIZE.least" :max="UNIT_SIZE.most" :step="UNIT_SIZE.step" v-written="grid.unit" @change="settle(sizeCells(sized($event)), $event, () => grid.unit)" />
    </label>
    <template v-if="beside">
      <label :title="`In cells of ${beside.name}, between the upper left corners`">
        <span>Right of {{ beside.name }}</span>
        <input type="number" step="0.5" v-written="beside.right" @change="settle(placeGrid({ right: sized($event) }), $event, () => beside?.right ?? 0)" />
      </label>
      <label :title="`In rows of ${beside.name}, between the upper left corners`">
        <span>Below {{ beside.name }}</span>
        <input type="number" step="0.5" v-written="beside.down" @change="settle(placeGrid({ down: sized($event) }), $event, () => beside?.down ?? 0)" />
      </label>
    </template>
    <div class="buttons">
      <button type="button" class="quiet" title="Puts another grid beside the others, with cells of its own kind and size" @click="emit('add')"><Icon name="plus" />Add grid</button>
      <button v-if="grids.length > 1" type="button" class="quiet" title="Takes the grid away with its clues and everything drawn on it" @click="emit('edit', removeGrid())">
        <Icon name="close" /><span>Remove {{ grid.name }}</span>
      </button>
    </div>
  </section>
  <p class="size" aria-live="polite">{{ grid.size }}</p>
  <fieldset class="looks">
    <legend>Look</legend>
    <div class="presets">
      <button v-for="one in PRESETS" :key="one.id" type="button" :title="one.title" :aria-pressed="one.id === preset" @click="emit('edit', usePreset(one.id))">
        {{ one.name }}
      </button>
    </div>
  </fieldset>
  <label class="check" title="Dots where things snap">
    <input type="checkbox" :checked="grid.look.dots" @change="look({ dots: ($event.target as HTMLInputElement).checked })" />
    <span>Dots</span>
  </label>
  <fieldset class="segments three">
    <legend>Lines</legend>
    <label v-for="{ lines, name } in LINES" :key="lines">
      <input type="radio" name="grid-lines" :value="lines" :checked="lines === grid.look.lines" @change="look({ lines })" /><span>{{ name }}</span>
    </label>
  </fieldset>
  <label class="every" title="Every so many lines is heavier, counted from the first printed one. 0 makes none heavier">
    <span>Heavier every</span>
    <input
      type="number"
      min="0"
      max="99"
      step="1"
      :value="grid.look.heavyEvery ?? 0"
      :disabled="grid.look.lines === 'none'"
      @change="look({ heavyEvery: heavier($event) })"
    />
    <span>lines</span>
  </label>
  <fieldset class="segments four">
    <legend>Frame</legend>
    <label v-for="{ frame, name, title } in FRAMES" :key="frame" :title="title">
      <input type="radio" name="grid-frame" :value="frame" :checked="frame === grid.look.frame" @change="look({ frame })" /><span>{{ name }}</span>
    </label>
  </fieldset>
  <ColourLine :model-value="grid.look.paper" label="Paper" none :own="own" @update:model-value="emit('mix', mixPaper($event))" @settle="emit('settle')" />
  <fieldset class="gaps">
    <legend>Gaps</legend>
    <ul v-if="grid.gaps.length">
      <li v-for="gap in grid.gaps" :key="`${gap.axis} ${gap.before}`">
        <label>
          <span>{{ gap.words }}</span>
          <input
            type="number"
            :aria-label="`Gap between ${gap.words.toLowerCase()}, in cells`"
            min="0"
            :max="Math.max(GAP.most, gap.size)"
            :step="GAP.step"
            :value="gap.size"
            @change="emit('edit', setGap(gap.axis, gap.before, sized($event)))"
          />
        </label>
        <button type="button" class="quiet" :aria-label="`Close the gap between ${gap.words.toLowerCase()}`" title="Close the gap" @click="emit('edit', setGap(gap.axis, gap.before, 0))">
          <Icon name="close" />
        </button>
      </li>
    </ul>
    <p v-else class="none">Drag a grip between two lines, or open one here.</p>
    <div v-if="line" class="open">
      <select v-model="axis" aria-label="Lines of the new gap">
        <option v-for="one in lines" :key="one.axis" :value="one.axis">{{ one.name }}</option>
      </select>
      <label>
        <span>after</span>
        <input v-model.number="after" type="number" aria-label="After line" min="1" :max="line.count - 1" step="1" />
      </label>
      <button type="button" class="quiet" @click="open">Open</button>
    </div>
  </fieldset>
  <section class="clues" aria-labelledby="clues-title">
    <h3 id="clues-title" class="eyebrow">Clue blocks</h3>
    <ul v-if="clues">
      <li v-for="one in grid.clues" :key="one.id">
        <button type="button" :aria-pressed="one.id === clues.id" @click="emit('choose', one.id)">
          <span>{{ one.name }}</span><small>{{ slotWords(one.depth) }}</small>
        </button>
        <p v-if="one.leftOut" class="left-out">{{ one.leftOut }}</p>
      </li>
    </ul>
    <p v-else class="none">Pull the + clues tab on a side of the grid, or add a block here.</p>
    <template v-if="clues">
      <div class="steps">
        <span id="slots-label">Slots on a line</span>
        <button type="button" aria-label="One slot less" :disabled="clues.depth <= 1" @click="change({ depth: clues.depth - 1 })"><Icon name="minus" /></button>
        <output aria-labelledby="slots-label">{{ clues.depth }}</output>
        <button type="button" aria-label="One slot more" :disabled="clues.depth >= CLUES.slots" @click="change({ depth: clues.depth + 1 })"><Icon name="plus" /></button>
      </div>
      <label title="In cells, along the line. Longer slots have room for words">
        <span>Length of a slot</span>
        <input type="number" :min="CLUES.slot.least" :max="CLUES.slot.most" :step="CLUES.slot.step" v-written="clues.slot" @change="change({ slot: sized($event) }, $event)" />
      </label>
      <label title="In cells, between the grid and its clues">
        <span>Gap to the grid</span>
        <input type="number" min="0" :max="CLUES.gap.most" :step="CLUES.gap.step" v-written="clues.gap" @change="change({ gap: sized($event) }, $event)" />
      </label>
      <label class="check" title="When a clue that you type finds no slot left, the others move out for it, and when you delete one they close up. Off, every slot stays where it is">
        <input type="checkbox" :checked="clues.shifts" @change="emit('edit', makeRoom(clues.id, ($event.target as HTMLInputElement).checked))" />
        <span>Clues make room</span>
      </label>
      <button type="button" class="quiet" title="Moves the clues of every line up against the grid" @click="emit('edit', closeClueGaps(clues.id))">Close the gaps</button>
      <button type="button" class="quiet remove" title="Takes the block away with everything in it" @click="emit('edit', removeClues(clues.id))"><Icon name="close" />Remove {{ clues.name }}</button>
    </template>
    <template v-if="grid.clueLook">
      <fieldset class="segments three" title="Between the clues of every clue block of this grid, and heavier where the lines of the grid are">
        <legend>Lines between clues</legend>
        <label v-for="{ lines, name } in LINES" :key="lines">
          <input type="radio" name="clue-lines" :value="lines" :checked="lines === grid.clueLook.lines" @change="clueLook({ lines })" /><span>{{ name }}</span>
        </label>
      </fieldset>
      <fieldset class="segments four" title="Round every clue block of this grid">
        <legend>Frame round clues</legend>
        <label v-for="{ frame, name, title } in FRAMES" :key="frame" :title="title">
          <input type="radio" name="clue-frame" :value="frame" :checked="frame === grid.clueLook.frame" @change="clueLook({ frame })" /><span>{{ name }}</span>
        </label>
      </fieldset>
      <ColourLine
        :model-value="grid.clueLook.paper"
        label="Paper under clues"
        none
        :own="own"
        @update:model-value="emit('mix', mixCluePaper($event))"
        @settle="emit('settle')"
      />
    </template>
    <div v-if="grid.free.length" class="add">
      <button v-for="side in grid.free" :key="side.name" type="button" :aria-label="`Add clues: ${side.name}`" @click="emit('edit', addClues({ axis: side.axis, end: side.end }))">
        <Icon name="plus" />{{ side.name }}
      </button>
    </div>
  </section>
</template>
