<script setup lang="ts">
import { computed } from "vue";
import type { Block, Choice, Path } from "@logic-grids/engine";
import { isRoom, wordsIn, type Selected } from "./building";

/** A block of a rule, with those that lie in it. Its own words and its gap are buttons that select it. */
const props = defineProps<{ block: Block; selected: Selected | null }>();
const emit = defineEmits<{ select: [selected: Selected] }>();

const same = (path: Path, other?: Path) => path.join() === other?.join();
const isSelected = computed(() => same(props.block.path, props.selected?.path));
const isWord = (word: Choice) => isSelected.value && same(word.path, props.selected?.word);
const pick = (word?: Choice) => emit("select", { path: props.block.path, ...(word && { word: word.path }) });

type Bit = Extract<Block, { parts: unknown }>["parts"][number];
const kindOf = (bit: Bit) => (typeof bit === "string" ? "text" : "is" in bit ? "block" : "choices" in bit ? "word" : "name");
/** The keyboard gets to a block through its words. One without a word to exchange has its first text for that. */
const handle = computed(() => ("parts" in props.block && !wordsIn(props.block).length ? props.block.parts.findIndex((bit) => typeof bit === "string" && /\w/.test(bit)) : -1));
/** What a block says, for those who can't see what belongs to it. */
const wordsOf = (block: Block): string =>
  ("parts" in block ? block.parts.map((bit) => (typeof bit === "string" ? bit : "is" in bit ? isRoom(bit) ? "" : wordsOf(bit) : "name" in bit ? bit.name : "text" in bit ? bit.text : "…")).join("")
    : "gap" in block ? "…" : "number" in block ? String(block.number) : block.text);
</script>

<template>
  <span class="block" :class="[block.is, { gap: 'gap' in block, may: 'optional' in block, room: isRoom(block), selected: isSelected }]" @click.stop="pick()">
    <template v-if="'parts' in block">
      <template v-for="(bit, i) in block.parts" :key="i">
        <RuleBlock v-if="kindOf(bit) === 'block'" :block="(bit as Block)" :selected="selected" @select="emit('select', $event)" />
        <button
          v-else-if="kindOf(bit) === 'word'"
          type="button" class="word" :aria-pressed="isWord(bit as Choice)" :title="block.help"
          @click.stop="pick(bit as Choice)"
        >{{ "text" in (bit as Choice) ? (bit as { text: string }).text : "…" }}</button>
        <i v-else-if="kindOf(bit) === 'name'">{{ (bit as { name: string }).name }}</i>
        <button v-else-if="i === handle" type="button" :aria-label="wordsOf(block)" :aria-pressed="isSelected" :title="block.help">{{ bit }}</button>
        <span v-else :class="{ close: /^[,.]/.test(bit as string) }">{{ bit }}</span>
      </template>
    </template>
    <button v-else-if="'gap' in block" type="button" :aria-pressed="isSelected" :aria-label="isRoom(block) ? 'One more' : undefined">{{ isRoom(block) ? "+" : block.gap }}</button>
    <button v-else type="button" :aria-pressed="isSelected">{{ "number" in block ? block.number : block.text }}</button>
  </span>
</template>
