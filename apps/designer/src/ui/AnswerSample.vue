<script setup lang="ts">
import { computed } from "vue";
import type { Choice } from "../play/brushes";
import { thumbOf } from "./sample";
import { Shapes } from "./Shapes";
import { choiceWords } from "./words";

const props = defineProps<{ choice: Choice }>();
const thumb = computed(() => {
  const { choice } = props;
  return thumbOf("paint" in choice ? { tool: "fill", settings: choice }
    : { tool: "symbol", settings: { ...choice.look, turn: choice.turn ?? 0, aims: false, lands: "cell" } });
});
</script>

<template>
  <svg :viewBox="thumb.box" role="img" :aria-label="choiceWords(choice)"><Shapes :shapes="thumb.shapes" /></svg>
</template>

<style scoped>
svg { width: 1.75rem; height: 1.75rem; border-radius: 0.1875rem; background: var(--cream); }
</style>
