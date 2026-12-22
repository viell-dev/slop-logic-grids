<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import { LONGEST_NAME, tidy } from "../tools/myTools";
import { MY_TOOLS, type ReadyMade, type Toolset } from "../tools/readyMade";
import { draws, type ToolId } from "../tools/toolbox";
import Icon from "./Icon.vue";
import { thumbOf } from "./sample";
import { Shapes } from "./Shapes";
import { mac } from "./shortcuts";
import { paintWords } from "./words";

/**
 * The column beside the rail: a toolset and its ready-made tools, each as a picture and a name. The first ten have the
 * number keys, 1 to 9 and then 0, which need Alt while keys are text. The button for it in the top bar folds it away, and
 * the keys still work. Below them the tool in use is kept in My tools, under a name that is typed there.
 */
const props = defineProps<{
  toolsets: readonly Toolset[];
  current: string;
  using: (ready: ReadyMade) => boolean;
  typing: boolean;
  /** The tool of My tools that was taken up last, while its rail tool is in use. */
  own: string | null;
  /** The rail tool in use, and a name to begin with for it as it is set. */
  tool: ToolId;
  nameFor: () => string;
}>();
const emit = defineEmits<{ use: [ready: ReadyMade]; toolset: [name: string]; keep: [name: string]; rename: [name: string]; remove: [] }>();

const shown = computed(() => props.toolsets.find(({ name }) => name === props.current) ?? props.toolsets[0]!);
const entries = computed(() => shown.value.tools.map((ready, i) => {
  const key = i < 10 && !(mac && props.typing) ? String((i + 1) % 10) : null;
  // The cells and clues of Picture clues are numbered, so their colours are said as well.
  const paint = ready.tool === "fill" ? ready.settings.paint : ready.tool === "text" ? ready.settings.backingPaint : undefined;
  const label = paint === undefined ? ready.name : `${ready.name}, ${paintWords(paint)}`;
  return { ready, key, label, title: key ? `${label} (${props.typing ? "Alt+" : ""}${key})` : label, thumb: thumbOf(ready) };
}));

const mine = computed(() => props.toolsets.find(({ name }) => name === MY_TOOLS)!.tools);
const ready = computed(() => mine.value.find(({ name }) => name === props.own));
/** Whether the tool of My tools that is in use is still as it was kept. */
const asKept = computed(() => ready.value !== undefined && props.using(ready.value));

/** What the name that is being typed is for. */
const naming = ref<"keep" | "rename" | null>(null);
const name = ref("");
const field = ref<HTMLInputElement>();
// The name was for the tool that was in use.
watch(() => [props.own, props.tool, props.current], () => { naming.value = null; });
function ask(what: "keep" | "rename"): void {
  naming.value = what;
  name.value = what === "keep" ? props.nameFor() : props.own!;
  void nextTick(() => {
    // Not every browser gives the keyboard to a field whose words are selected.
    field.value?.focus();
    field.value?.select();
  });
}
const replaces = computed(() => mine.value.some((one) => one.name === tidy(name.value) && !(naming.value === "rename" && one.name === props.own)));
function settle(): void {
  if (!tidy(name.value)) return;
  if (naming.value === "keep") emit("keep", name.value);
  else emit("rename", name.value);
  naming.value = null;
}
</script>

<template>
  <nav class="toolset" aria-label="Toolset">
    <header>
      <select aria-label="Toolset" :value="shown.name" @change="$emit('toolset', ($event.target as HTMLSelectElement).value)">
        <option v-for="{ name } in toolsets" :key="name" :value="name">{{ name }}</option>
      </select>
    </header>
    <ul>
      <li v-for="{ ready, key, label, title, thumb } in entries" :key="ready.name">
        <button
          type="button"
          :aria-label="label"
          :title="title"
          :aria-pressed="using(ready)"
          :aria-keyshortcuts="key ? `${key} Alt+${key}` : undefined"
          @click="$emit('use', ready)"
        >
          <svg class="thumb" :viewBox="thumb.box" aria-hidden="true"><Shapes :shapes="thumb.shapes" /></svg>
          <span>{{ ready.name }}</span>
          <kbd v-if="key" aria-hidden="true">{{ typing ? "Alt " : "" }}{{ key }}</kbd>
        </button>
      </li>
    </ul>
    <p v-if="shown.name === MY_TOOLS && !mine.length" class="none">No tools yet. Set a tool up as you need it and save it here. This browser keeps it.</p>
    <form v-if="naming" class="keeps" @submit.prevent="settle" @keydown.enter.stop @keydown.esc.stop="naming = null">
      <label><span>Name of the tool</span><input ref="field" v-model="name" type="text" :maxlength="LONGEST_NAME" autocomplete="off" spellcheck="false" /></label>
      <button type="submit" class="quiet" :disabled="!tidy(name)" :title="replaces ? 'Takes the place of the tool that has this name' : undefined">
        {{ replaces ? "Replace" : naming === "keep" ? "Save" : "Rename" }}
      </button>
      <button type="button" class="quiet" @click="naming = null">Cancel</button>
    </form>
    <div v-else class="keeps">
      <template v-if="ready && shown.name === MY_TOOLS">
        <template v-if="asKept">
          <button type="button" class="quiet" @click="ask('rename')">Rename</button>
          <button type="button" class="quiet" title="Takes the tool out of My tools. What is drawn stays" @click="$emit('remove')">Remove</button>
        </template>
        <button v-else type="button" class="quiet wide" :title="`Keeps these settings as ${ready.name}`" @click="$emit('keep', ready.name)">
          <Icon name="save" /><span>Update {{ ready.name }}</span>
        </button>
      </template>
      <button type="button" class="quiet wide" :disabled="!draws(tool)" title="Keeps the tool with these settings in My tools, in this browser" @click="ask('keep')">
        <Icon name="plus" /><span>Save current as tool</span>
      </button>
    </div>
  </nav>
</template>
