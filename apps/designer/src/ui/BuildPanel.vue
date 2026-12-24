<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import type { Block } from "@logic-grids/engine";
import { GROUPS, isRoom, type Building, type Option } from "./building";
import Icon from "./Icon.vue";
import RuleBlock from "./RuleBlock.vue";
import { inWords, stateWords, type Line } from "./ruling";

/** The panel that one rule is built in: its blocks on the left, and on the right what fits where the author is. */
const props = defineProps<{ building: Building; line: Line | undefined }>();
const emit = defineEmits<{ done: []; point: [option: Option | null] }>();
const { built, selected, block, isGap, search, only, found, closest, wantsNumber, trouble, select, pick, clear } = props.building;

const field = ref<HTMLInputElement>();
const list = ref<HTMLElement>();
/** Typing goes on right away, wherever the author has clicked. */
const type = () => field.value?.focus({ preventScroll: true });
watch(selected, () => void nextTick(type), { immediate: true });
/** For a rule that misses nothing, the keyboard begins at its blocks. */
const bench = ref<HTMLElement>();
watch(built, (now, before) => {
  if (now && !before && !selected.value) void nextTick(() => bench.value?.querySelector("button")?.focus());
});

/** The option that Enter takes. For a block that is there already, none is, until the author looks for something else. */
const active = ref(0);
watch([found, search], () => { active.value = isGap.value || search.value || only.value ? closest.value : -1; });
function move(by: 1 | -1) {
  active.value = Math.max(0, Math.min(found.value.length - 1, active.value + by));
  void nextTick(() => list.value?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" }));
}
const chosen = computed(() => found.value[active.value]);
watch(chosen, (option) => emit("point", option ?? null));

function onKey(event: KeyboardEvent) {
  const isBare = !search.value;
  if (event.key === "ArrowDown") move(1);
  else if (event.key === "ArrowUp") move(-1);
  else if (event.key === "Enter") {
    if (chosen.value) pick(chosen.value);
    else if (isBare && !isGap.value) emit("done");
  }
  else if (event.key === "Escape" && (search.value || only.value)) [search.value, only.value] = ["", null];
  else if (event.key === "Escape") emit("done");
  else if ((event.key === "Backspace" || event.key === "Delete") && isBare) clear();
  else return;
  event.preventDefault();
  // Enter ends the typing in any other field.
  event.stopPropagation();
}
function onBlockKey(event: KeyboardEvent) {
  if (event.key !== "Backspace" && event.key !== "Delete") return;
  event.preventDefault();
  clear();
}

/** The options with a heading before each group. */
const groups = computed(() => {
  const all = found.value.map((option, at) => ({ option, at }));
  return Object.entries(GROUPS).map(([group, title]) => ({ title, all: all.filter(({ option }) => option.group === group) })).filter((group) => group.all.length);
});
const isBlock = (bit: unknown): bit is Block => typeof bit === "object" && bit !== null && "is" in bit;
/** What the right side is about. */
const asks = computed(() => {
  const here = block.value;
  if (!here) return "Click a block or a gap.";
  if ("gap" in here) return `${isRoom(here) ? "One more" : "Here goes"}: ${here.gap}.`;
  return "help" in here && here.help ? here.help : "Something else instead of this:";
});
const nothing = computed(() => (search.value ? "Nothing like that fits here." : only.value ? "Nothing about that fits here." : wantsNumber.value ? "Type a number." : "Nothing else fits here."));
</script>

<template>
  <section class="build" aria-label="Build a rule">
    <div class="bench">
      <div ref="bench" class="blocks" role="group" aria-label="The rule" @keydown="onBlockKey">
        <template v-for="(bit, i) in built?.blocks" :key="i">
          <RuleBlock v-if="isBlock(bit)" :block="bit" :selected="selected" @select="select" /><span v-else class="close">{{ bit }}</span>
        </template>
      </div>
      <p v-if="trouble" class="trouble" role="alert">{{ trouble }}</p>
      <div class="says" aria-label="What it says" role="group">
        <button type="button" class="main" @click="emit('done')">Done</button>
        <p>{{ inWords(line?.parts ?? []) || "The whole rule stands here in words as soon as it has a part." }}</p>
        <small v-if="line" class="state" :class="line.state.is">{{ stateWords(line.state) }}</small>
        <small v-if="line?.familiar" class="state familiar">In this puzzle, this is the same as: {{ line.familiar }}</small>
      </div>
    </div>
    <div class="fits">
      <p>{{ asks }}</p>
      <div class="search">
        <input
          ref="field" v-model="search" type="search" role="combobox" autocomplete="off" spellcheck="false"
          aria-label="What goes there" aria-controls="what-fits" aria-expanded="true" :aria-activedescendant="chosen ? `fits-${active}` : undefined" :aria-describedby="chosen?.help ? 'fits-help' : undefined"
          :placeholder="wantsNumber ? 'Search, or type a number' : 'Search'" :disabled="!selected" @keydown="onKey"
        />
        <button type="button" class="quiet only-icon" :disabled="!block || ('gap' in block && (block.extra || block.path.length < 2))" aria-label="Take it out" title="Take it out (Delete)" @click="clear"><Icon name="delete" /></button>
      </div>
      <div v-if="selected" id="what-fits" ref="list" class="options" role="listbox" aria-label="What fits" @pointerdown.prevent @pointerleave="emit('point', null)">
        <p v-if="!found.length" class="why">{{ nothing }}</p>
        <div v-for="{ title, all } in groups" :key="title" role="group" :aria-label="title || undefined">
          <h3 v-if="title" class="eyebrow" aria-hidden="true">{{ title }}</h3>
          <div
            v-for="{ option, at } in all" :id="`fits-${at}`" :key="at" role="option" :aria-selected="at === active"
            @click="pick(option)" @pointerenter="active = at"
          >{{ option.text }}</div>
        </div>
      </div>
      <p id="fits-help" class="explains">{{ chosen?.help }}</p>
    </div>
  </section>
</template>

<style>
.build {
  display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); height: clamp(14rem, 44vh, 26rem); border-top: 1px solid var(--line); background: var(--shell);

  .bench { display: flex; flex-direction: column; gap: 0.5rem; min-height: 0; padding: 0.75rem 0.875rem; }
  .blocks { flex: 1; display: flex; flex-wrap: wrap; align-content: flex-start; align-items: center; gap: 0.25rem 0.3125rem; min-height: 0; padding: 0.125rem; overflow: auto; }
  .says { max-height: 7rem; padding: 0.375rem 0.375rem 0.375rem 0.625rem; border-left: 2px solid var(--edge); background: var(--deep); overflow-y: auto; }
  .says .main { position: sticky; top: 0; float: right; margin-left: 0.5rem; }
  .says .state { display: block; }

  .block {
    display: inline-flex; flex-wrap: wrap; align-items: center; gap: 0.1875rem 0.3125rem; max-width: 100%; padding: 0.125rem 0.375rem; border: 1px solid var(--edge); border-radius: 0.375rem; background: #2b313b; cursor: pointer;
  }
  .block:is(.number, .value) { border-color: #4b7bab; background: #22384f; border-radius: 1rem; }
  .block.truth { border-color: #4f8a62; background: #21402d; }
  .block.places { border-color: #8568ad; background: #372c4a; }
  .block.place { border-color: #a07b3b; background: #453617; }
  .block.gap { border-style: dashed; background: var(--deep); }
  .block.may:not(.selected) { opacity: 0.65; }
  .block.selected { outline: 2px solid var(--start); outline-offset: 1px; }
  .blocks .close { margin-left: -0.25rem; }
  .block button { padding: 0; border: 0; border-radius: 0.125rem; background: none; color: inherit; font: inherit; line-height: inherit; text-align: start; white-space: normal; }
  .block.gap > button { color: var(--quiet); font-style: italic; }
  .block.room > button { padding-inline: 0.125rem; font-style: normal; font-weight: 600; }
  .block .word { border-bottom: 1px dotted currentcolor; border-radius: 0; font-weight: 600; }
  .block .word[aria-pressed="true"] { border-bottom: 2px solid var(--start); color: var(--start); }
  .block i { color: #f3cd87; font-style: normal; }

  .fits { display: flex; flex-direction: column; gap: 0.5rem; min-height: 0; padding: 0.75rem 0.875rem 0; border-left: 1px solid var(--line); background: var(--panel); }
  .search { display: flex; gap: 0.375rem; }
  .search input { flex: 1; min-width: 0; padding: 0.25rem 0.5rem; border: 1px solid var(--edge); border-radius: 0.25rem; background: var(--deep); color: var(--text); font: inherit; }
  .search button { white-space: nowrap; }
  .options { flex: 1; min-height: 0; margin-inline: -0.5rem; padding-bottom: 0.5rem; overflow-y: auto; }
  .options > p, .options h3 { padding: 0.375rem 0.5rem 0.125rem; }
  .options [role="option"] { padding: 0.25rem 0.5rem; border-radius: 0.25rem; cursor: pointer; }
  .options [aria-selected="true"] { background: var(--raised); }
  /* It always has its room, so that the list above it stays where it is. */
  .explains { min-height: calc(2lh + 0.75rem); margin-inline: -0.875rem; padding: 0.375rem 0.875rem; border-top: 1px solid var(--line); color: var(--quiet); }
}
@media (max-width: 60rem) {
  .build {
    grid-template-columns: minmax(0, 1fr); overflow-y: auto;
    .fits { border-top: 1px solid var(--line); border-left: 0; }
    .options { flex: none; max-height: 12rem; }
  }
}
</style>
