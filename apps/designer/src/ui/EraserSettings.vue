<script setup lang="ts">
import { KINDS, type Erases } from "../tools/eraser";

/** Which kinds of marks the Eraser takes. The others are left alone, also where they lie on top. */
defineProps<{ erases: Erases }>();
const emit = defineEmits<{ change: [erases: Partial<Erases>] }>();

const all = (on: boolean) => emit("change", Object.fromEntries(KINDS.map(({ kind }) => [kind, on])));
</script>

<template>
  <fieldset class="erases">
    <legend>Erases</legend>
    <label v-for="{ kind, name } in KINDS" :key="kind" class="check">
      <input type="checkbox" :checked="erases[kind]" @change="$emit('change', { [kind]: ($event.target as HTMLInputElement).checked })" />
      <span>{{ name }}</span>
    </label>
    <button type="button" @click="all(true)">All</button>
    <button type="button" @click="all(false)">None</button>
  </fieldset>
</template>
