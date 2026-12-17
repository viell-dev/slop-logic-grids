<script setup lang="ts">
import type { Ink } from "../document/design";
import { STANDARD } from "../document/inks";

/** The same line for every colour setting of every tool: the standard colours, then the design's own. */
defineProps<{ label: string; modelValue: Ink; own: readonly Ink[]; auto?: boolean }>();
defineEmits<{ "update:modelValue": [ink: Ink] }>();
</script>

<template>
  <fieldset class="colours">
    <legend>{{ label }}</legend>
    <div class="line">
      <button
        v-if="auto"
        type="button"
        class="auto"
        title="Black or white, whichever shows on what lies beneath"
        :aria-pressed="modelValue === 'auto'"
        @click="$emit('update:modelValue', 'auto')"
      ><span aria-hidden="true" />Auto</button>
      <button
        v-for="{ ink, name } in STANDARD"
        :key="ink"
        type="button"
        class="swatch"
        :style="{ background: ink }"
        :aria-label="name"
        :title="name"
        :aria-pressed="ink === modelValue"
        @click="$emit('update:modelValue', ink)"
      />
    </div>
    <div v-if="own.length" class="line">
      <span class="own">This design</span>
      <button
        v-for="ink in own"
        :key="ink"
        type="button"
        class="swatch"
        :style="{ background: ink }"
        :aria-label="ink"
        :title="ink"
        :aria-pressed="ink === modelValue"
        @click="$emit('update:modelValue', ink)"
      />
    </div>
  </fieldset>
</template>
