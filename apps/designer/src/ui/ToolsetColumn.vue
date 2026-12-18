<script setup lang="ts">
import { computed } from "vue";
import type { ReadyMade, Toolset } from "../tools/readyMade";
import Icon from "./Icon.vue";
import { thumbOf } from "./sample";
import { Shapes } from "./Shapes";
import { paintWords } from "./words";

/**
 * The column beside the rail: a toolset and its ready-made tools, each as a picture and a name. The first ten have the
 * number keys, 1 to 9 and then 0. Folded, it gives its room to the sheet and the keys still work.
 */
const props = defineProps<{ toolsets: readonly Toolset[]; current: string; using: (ready: ReadyMade) => boolean; folded: boolean }>();
defineEmits<{ use: [ready: ReadyMade]; toolset: [name: string]; fold: [folded: boolean] }>();

const shown = computed(() => props.toolsets.find(({ name }) => name === props.current) ?? props.toolsets[0]!);
const entries = computed(() => shown.value.tools.map((ready, i) => {
  const key = i < 10 ? String((i + 1) % 10) : null;
  // The cells and clues of Picture clues are numbered, so their colours are said as well.
  const paint = ready.tool === "fill" ? ready.settings.paint : ready.tool === "text" ? ready.settings.backingPaint : undefined;
  const label = paint === undefined ? ready.name : `${ready.name}, ${paintWords(paint)}`;
  return { ready, key, label, title: key ? `${label} (${key})` : label, thumb: thumbOf(ready) };
}));
</script>

<template>
  <nav class="toolset" aria-label="Toolset">
    <button v-if="folded" type="button" class="only-icon" aria-label="Show the toolset" title="Show the toolset" @click="$emit('fold', false)">
      <Icon name="unfold" />
    </button>
    <template v-else>
      <header>
        <select aria-label="Toolset" :value="shown.name" @change="$emit('toolset', ($event.target as HTMLSelectElement).value)">
          <option v-for="{ name } in toolsets" :key="name" :value="name">{{ name }}</option>
        </select>
        <button type="button" class="only-icon" aria-label="Fold the toolset" title="Fold the toolset" @click="$emit('fold', true)">
          <Icon name="fold" />
        </button>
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
            <kbd v-if="key" aria-hidden="true">{{ key }}</kbd>
          </button>
        </li>
      </ul>
    </template>
  </nav>
</template>
