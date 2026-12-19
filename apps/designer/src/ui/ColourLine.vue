<script setup lang="ts">
import { computed, inject, ref, useId } from "vue";
import type { Ink } from "../document/design";
import { isOwn, STANDARD } from "../document/inks";
import ColourPicker from "./ColourPicker.vue";
import Icon from "./Icon.vue";
import { PIPETTE } from "./pipette";

/**
 * The same line for every colour setting of every tool: the standard colours, then the design's own. Auto or None comes
 * first where it applies. None is no colour at all. Own colour mixes one or takes its code, and the pipette takes one
 * from the sheet. While one is mixed every change is the line's colour, and it settles once the hand lets go.
 */
const props = defineProps<{ label: string; modelValue: Ink | undefined; own: readonly Ink[]; auto?: boolean; none?: boolean }>();
const emit = defineEmits<{ "update:modelValue": [ink: Ink | undefined]; settle: [] }>();

const line = useId();
const pipette = inject(PIPETTE, null);
const mixing = ref(false);
/** An own colour of this line that nothing in the design has been drawn with yet, so that it is not on the line. */
const unlisted = computed(() => {
  const ink = props.modelValue;
  return ink && isOwn(ink) && !props.own.includes(ink) ? ink : null;
});
function take(ink: Ink | undefined): void {
  emit("update:modelValue", ink);
  emit("settle");
}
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
        @click="take('auto')"
      ><span aria-hidden="true" />Auto</button>
      <button
        v-if="none"
        type="button"
        class="auto none"
        title="No colour"
        :aria-pressed="modelValue === undefined"
        @click="take(undefined)"
      ><span aria-hidden="true" />None</button>
      <button
        v-for="{ ink, name } in STANDARD"
        :key="ink"
        type="button"
        class="swatch"
        :style="{ background: ink }"
        :aria-label="name"
        :title="name"
        :aria-pressed="ink === modelValue"
        @click="take(ink)"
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
        @click="take(ink)"
      />
    </div>
    <div class="line">
      <button
        type="button"
        class="auto mix"
        title="Mix a colour, or type or paste its code"
        :aria-expanded="mixing"
        :aria-pressed="unlisted !== null"
        @click="mixing = !mixing"
      ><span aria-hidden="true" :style="unlisted ? { background: unlisted } : {}" />Own colour</button>
      <button
        v-if="pipette"
        type="button"
        class="auto"
        title="The next click takes a colour from the sheet. Esc puts the pipette away"
        :aria-pressed="pipette.line.value === line"
        @click="pipette.pick(line, take)"
      ><Icon name="pipette" />Pipette</button>
    </div>
    <ColourPicker v-if="mixing" :model-value="modelValue" :label="label" @update:model-value="emit('update:modelValue', $event)" @settle="emit('settle')" />
  </fieldset>
</template>
