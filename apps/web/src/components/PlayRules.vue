<script setup lang="ts">
import { computed, useId } from "vue";
import type { Puzzle } from "../engine";
import { describeRules, regionShapeOf } from "../model/puzzle";
import ShapeRule from "./ShapeRule.vue";

const props = defineProps<{ puzzle: Puzzle }>();
const id = useId();

const rules = computed(() => describeRules(props.puzzle));
const shape = computed(() => regionShapeOf(props.puzzle));
</script>

<template>
  <section class="panel-section" :aria-labelledby="`${id}-rules`">
    <h2 :id="`${id}-rules`" class="panel-section__title">Rules</h2>
    <ol class="rules-list">
      <li v-for="rule in rules" :key="rule">{{ rule }}</li>
    </ol>
    <ShapeRule v-if="shape !== null" :shape="shape" large />
    <p class="hint">Fixed clues cannot be changed. The key below the board shows how each one looks.</p>
  </section>
</template>
